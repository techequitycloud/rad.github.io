---
title: "Element on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Element on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Element on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Element_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–50 minutes, most of it waiting for the image
build, the first deploy and the Gateway certificate; each feature lab 5–40 minutes; every lab end
to end about 6–7 hours.

Element is the open-source web client for **Matrix**, the federated, end-to-end-encrypted chat
protocol. It is a static single-page application: the browser downloads it and then talks
**directly** to a Matrix homeserver (such as Synapse), which is where accounts, rooms and messages
live. The **Element on GKE Autopilot** module runs the client only — not a homeserver. It builds a
thin wrapper image with Cloud Build (`FROM vectorim/element-web:<tag>`; `application_version =
"latest"` is mapped to the pinned `v1.12.38` through the `ELEMENT_VERSION` build argument) whose
entrypoint writes `/app/config.json` from the `HOMESERVER_URL` and `HOMESERVER_NAME` environment
variables and then starts nginx on port **80**. Left blank, those point at the public `matrix.org`
homeserver (`https://matrix-client.matrix.org`). The module runs it as a stateless **Deployment**
on the shared GKE Autopilot cluster, published through a Gateway with a Google-managed
certificate on a `<a-b-c-d>.nip.io` hostname. There is **no Cloud SQL database**
(`database_type = "NONE"`), no proxy sidecar, no init job, no generated secret, no Redis, no NFS
and no persistent disk. The Element-specific pieces (the wrapper Dockerfile and entrypoint, the
port, the `/` probes and the homeserver variables) come from the shared Element application
configuration; everything else — networking, jobs, security and monitoring — comes from the
App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not Matrix chat. It
is many labs in one: everyone deploys and verifies a baseline, then you pick the feature labs you
care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  reading the generated `config.json` and signing in through Element to the homeserver. Everyone
  does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Element has no database, so the database, backup
  and custom-SQL labs (16–18) show the guardrails that refuse those features instead.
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
| Task 1 | 1 | Deploy Element with defaults, read the `config.json` it generated, sign in through it to a Matrix homeserver, and find every resource it created | 30–50 min | Baseline | A Matrix account (matrix.org or your own homeserver) to sign in |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Re-point Element at a different Matrix homeserver without rebuilding the image, and see that the display name and description reach nothing on this module | 15 min | No | Your own homeserver URL (optional) |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Raise the HPA ceiling, see why `min_instance_count` stays at 1 on this module, choose VPA vs HPA, and learn which runtime settings take effect only at creation | 25 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isolate the Element namespace with a NetworkPolicy, tune shutdown and rollout timing, and confirm the Gateway path still serves | 20 min | No | Service mesh / MCS need platform features (optional) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the workload to a StatefulSet with a per-pod disk and prove a write–restart–read — and see why Element itself needs none | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why the baseline PodDisruptionBudget allows no eviction of Element's single pod, choose a setting that lets node drains through, and add zone spread | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share into the Element pod, prove a file on it survives a restart, and see why Element has nothing to put there | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, prove a write reaches the bucket, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Switch Redis on to see exactly which variables the module injects (Element reads none of them), and how a password changes them | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Confirm Element runs with no database, and watch the plan refuse a database engine and the database-only features | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See why the database backup has nothing to export on Element, see that the retention setting has nothing to act on, and watch the plan refuse an import | 10 min | No | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See the plan refuse custom SQL scripts on a module with no database | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway API load balancer Element is published through by default, its `nip.io` certificate and health check, and add your own domain | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy the Element web client from the RAD platform, read the homeserver configuration it
  generated, sign in through it, and locate every resource it provisions in the cluster and the
  project.
- Re-point Element at a different Matrix homeserver with a configuration change instead of an
  image rebuild.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket or policy back.
- Recognise the settings this module shows but does not use, and the guardrails that refuse
  database features on an app that has no database.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact Registry,
  and shared service accounts this module depends on). You do not need to deploy
  this yourself first — the platform automatically detects whether it already
  exists in the target project and provisions it before this module if not (see
  Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Secret
  Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- A **Matrix account** to sign in with — on the public `matrix.org` homeserver (the default) or on
  your own Synapse/Dendrite. The module deploys no homeserver.
- `curl` and `python3` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="element"            # application_name (Group 3) — also the container name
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # Element runs as a Deployment
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"

# incluster - run curl from a throwaway pod inside the namespace
incluster() { kubectl run "lab-curl-$RANDOM" -n "$NS" --rm -i --restart=Never --quiet \
  --image=curlimages/curl -- "$@"; }
```

Run the derived-name block again after Task 1, once the namespace exists. Two more variables come
from the running deployment and are set in Task 1: `HOST` (the public HTTPS hostname) and `URL`.
Some foundation commands below say `LB_IP`; Task 1 sets it to the Gateway address.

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

What the defaults give you: an Element pod (500m CPU / 512 MiB limits) as a **Deployment** with
one replica and an HPA that may scale it to three (`max_instance_count = 3`; the floor is fixed at
1 by the Element configuration — see Lab 4); a PodDisruptionBudget (because the ceiling is above
1); no database, no Cloud SQL proxy, no NFS, no Redis and no persistent disk; the homeserver left
blank, so the generated `config.json` points at `matrix.org`; a Gateway with a reserved global IP,
a Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`, `reserve_static_ip = true`); and one bucket,
`gcs-<service>-backups`, which the foundation always creates (`create_cloud_storage = false`, so no
other bucket).

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Element (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   wrapper image with Cloud Build (`FROM vectorim/element-web:v1.12.38`), creates the namespace and
   the backups bucket, then the Deployment, HPA, PodDisruptionBudget and Gateway. There is no setup
   job: the entrypoint writes `config.json` every time the container starts. A first deploy takes
   roughly **15–30 minutes** (the image build and, on a fresh project, Services_GCP dominate).

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a Deployment `$SERVICE` with one pod (`1/1` — no sidecar), an HPA `$SERVICE` with
   `MINPODS 1  MAXPODS 3`, a PodDisruptionBudget `$PREFIX-pdb`, no Jobs or CronJobs, and a Gateway
   `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Element Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/` is the path of the startup, liveness and readiness probes and of the Gateway
   health check, which needs a literal `200`. nginx answers it with Element's `index.html` as soon
   as it is listening:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"             # 200
   curl -s "${URL}/config.json"; echo                              # the generated configuration
   ```

   Expected `config.json` with the defaults: `"base_url": "https://matrix-client.matrix.org"` and
   `"server_name": "matrix.org"`, plus `"brand": "Element"`, `"disable_guests": false` and
   `"default_theme": "light"`. Those last three are fixed in the entrypoint
   (`Element_Common/scripts/element-entrypoint.sh`); only the two homeserver values come from the
   form.

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, then
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/`. (Read the Service's port
   > first with `kubectl get svc "$SERVICE" -n "$NS"`.)

2. **Check what Element was given:**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "HOMESERVER_URL=[$HOMESERVER_URL] HOMESERVER_NAME=[$HOMESERVER_NAME]"'
   # both empty in the baseline — the entrypoint then falls back to matrix.org
   kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /app/config.json
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}{.spec.template.spec.containers[0].imagePullPolicy}{"\n"}'
   # .../element:latest   Always
   ```

   The foundation also injects its generic `APP_NAME`, `APP_VERSION`, `DB_*` and
   `GKE_SERVICE_URL` variables; Element, a static page, reads none of them.

3. **Sign in.** Open `$URL` in a browser. Element shows its welcome page for the configured
   homeserver; choose **Sign in** and use your Matrix account. The sign-in, and every message after
   it, goes **from your browser to the homeserver** — the Element pod only serves static files and
   never sees your password or messages. There is no administrator account and nothing in Secret
   Manager. *Not exercised in the reused baseline; this is Element's own flow.*

4. **See what the baseline provisioned:**

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"   # gcs-$SERVICE-backups only
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"           # none from Element
   ```

   *The baseline deploy and its Group 4 check passing were recorded on 2026-08-12. The exact commands above were not part of that record.*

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
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"   # GKE Application - GKE Dashboard (…)
```

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `GKE Application - GKE Dashboard (…)` — on this module the title does not follow `application_display_name` (see Lab 3). Google sends a verification email to new notification addresses.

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

> **Objective:** Point Element at the Matrix homeserver of your choice without rebuilding the image, and learn which identity fields do nothing on this module and which must never change.

**You will:** re-point Element at another homeserver and read the regenerated `config.json` · see that the display name and description reach nothing on this module · see what `application_version` maps to.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** a Matrix homeserver URL (optional — any public homeserver works). Lab 2's `support_users` makes the dashboard exist.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"element"` | **No** | Internal identifier for the application. Used in Kubernetes deployment names, Artifact Registry, and Secret Manager. (e.g., 'element') |
| `application_display_name` | `"Element"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'Element') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Element Matrix web client on GKE') |
| `application_version` | `"latest"` | Yes | Element image tag for deployment tracking. 'latest' resolves to a pinned known-good element-web tag at build time. (e.g., 'latest', 'v1.12.38') |
| `homeserver_url` | `""` | Yes | Base URL of the Matrix homeserver Element connects to. Written into /app/config.json at container start. Leave blank to default to the public matrix.org homeserver. (e.g., 'https://matrix.example.org') |
| `homeserver_name` | `""` | Yes | Matrix server name (delegation identity) advertised by Element, typically the bare domain of your homeserver. Leave blank to default to 'matrix.org'. (e.g., 'example.org') |

#### What is live on this module

**The display name and description reach nothing here.** The foundation takes both from the
Element application configuration, not from these form fields
(`App_GKE/modules.tf:40-41`, `:179-180`), and that configuration sets neither — so the dashboard
title is the foundation's fallback `GKE Application` whatever you type, and the description is
empty. *Code only.*

**The homeserver fields are the live part of this group.** The Element wrapper passes
`homeserver_url` and `homeserver_name` to the pod as `HOMESERVER_URL` and `HOMESERVER_NAME`
(`Element_GKE/element.tf:47-50`). The image's entrypoint writes them into `/app/config.json` every
time the container starts, falling back to `https://matrix-client.matrix.org` and `matrix.org`
when they are empty (`Element_Common/scripts/element-entrypoint.sh:10-11`). A change is therefore
a pod restart, not an image rebuild.

#### Step 1 — Configure

```hcl
application_display_name = "Lab Element"                        # accepted; see above
homeserver_url           = "https://matrix.example.org"         # your homeserver's client API base URL
homeserver_name          = "example.org"                        # its server name (the part after ':' in user IDs)
```

If you have no homeserver of your own, use any public one you have an account on; Element only
needs the client-server API to be reachable from your **browser**.

#### Step 2 — Apply

**Update**. The Deployment's environment changes, so the pod is rolled (RollingUpdate: the new pod
becomes Ready before the old one stops). No Cloud Build runs. ~3–5 minutes.

#### Step 3 — Verify

*Code only for the homeserver change: the environment-variable roll-out is the foundation behaviour
verified on `App_GKE` (Group 5); the
`config.json` rewrite is read from the entrypoint and was not part of the reused baseline.*

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$HOMESERVER_URL $HOMESERVER_NAME"'   # your values
curl -s "${URL}/config.json"; echo                          # base_url / server_name now yours
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
# still "GKE Application - GKE Dashboard (…)" — the display name did not reach it
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Reload Element in the browser (a hard refresh, since the old `config.json` may be cached): the
sign-in page now names your homeserver.

#### Explore further

- Check the homeserver before blaming Element: `curl -s https://matrix.example.org/_matrix/client/versions`
  must return JSON listing `versions`. If it does not, Element shows a "cannot connect to
  homeserver" message even though the pod is healthy.
- **Version bump:** set `application_version` to an element-web release tag in the `vX.Y.Z` form
  (see the element-web releases page; `v1.12.38` is the pinned default). The wrapper passes it to
  the Dockerfile as `ELEMENT_VERSION`, so a tag that does not exist on Docker Hub fails the Cloud
  Build step and the pod keeps its previous image. Watch **Cloud Build → History**, then read the
  image with `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`.
  The custom-build and `imagePullPolicy: Always` behaviour is verified on `Odoo_GKE`; *a version bump was not run on Element.*

#### Watch out for

- `application_version = "latest"` does **not** follow Element's newest release: the configuration
  maps it to the pinned `v1.12.38`. Set an explicit tag to upgrade.
- `homeserver_name` must match what the homeserver itself reports as its server name; a mismatch
  shows up as user IDs Element cannot resolve, not as a deployment error.
- Every browser that already loaded Element keeps the old homeserver until it reloads the page.

#### Revert

```hcl
application_display_name = "Element"
application_description  = "Element — Matrix web client on GKE Autopilot"
application_version      = "latest"     # only if you bumped it; triggers another build
homeserver_url           = ""
homeserver_name          = ""
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many pods run and how big they are, choose between horizontal (HPA) and vertical (VPA) autoscaling, and learn which runtime settings are applied only when the workload is created.

**You will:** raise the HPA ceiling · see that a raised `min_instance_count` does not reach the HPA · lengthen the load-balancer timeout · change the size of the pod and see it replaced · turn on VPA.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false for infrastructure-only provisioning. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA) to automatically adjust CPU and memory requests. Recommended for GKE Autopilot to reduce cost. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Element ships as a thin CUSTOM build (FROM vectorim/element-web) so the entrypoint can inject the homeserver config.json at startup; keep 'custom'. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Must be at least 1 for GKE. |
| `max_instance_count` | `3` | Yes | Maximum number of pod replicas. Acts as a cost ceiling. |
| `container_image` | `""` | Yes | Container image URI. Leave blank to use the default Element image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/element:latest') |
| `container_port` | `80` | Yes | TCP port that Element (nginx) listens on inside the container. Defaults to 80. |
| `container_resources` | see `variables.tf` | Yes | CPU and memory resource limits for the Element container. Element is lightweight; 500m CPU and 512Mi memory is sufficient for moderate traffic. |
| `timeout_seconds` | `60` | Yes | Maximum seconds the load balancer waits for a backend pod response. Valid range: 0–3600. (e.g., 60) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' or 'h2c'. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar. Element does not use a database — leave false. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. Not used by Element. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |

**What is live on this module.** The Element configuration fixes the replica floor at **1**
(`min_instance_count = 1` in `Element_GKE/element.tf:36`), and the foundation takes the floor from
that configuration rather than from the form (`App_GKE/modules.tf:74`, `:213`). So
`min_instance_count` is accepted and ignored; only `max_instance_count` moves the HPA. For a static
page served by nginx one replica is normally enough — the ceiling is there for traffic spikes.
`container_port` is likewise taken from the configuration (80), not from the form. The resource
sizes, by contrast, *are* passed through the Element configuration, so `container_resources` sets
the pod size: its `cpu_limit` and `memory_limit` reach the pod, its requests do not.

#### Step 1 — Configure

```hcl
min_instance_count = 2          # accepted, but the Element configuration keeps the floor at 1
max_instance_count = 5          # HPA ceiling / cost cap — this one is live
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Step 2 — Apply

**Update**. The HPA is updated in place (new ceiling); the pod count stays at one unless load pushes it up. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module. The fixed floor is read from the code (*code only*); the 2026-08-12 baseline recorded Group 4 as passing on this module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 5  REPLICAS 1
kubectl get pods -n "$NS" -l app="$APP"                               # one pod, 1/1 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: the HPA shows `MINPODS 1` (not 2) and `MAXPODS 5`, and one pod runs. The limit columns show the sizes you set (Autopilot can round a size up to one it allows): the pod is replaced with the new size. The requests equal the limits, because the Element configuration passes on only the limits. *Read from the code (`App_GKE/container_sizes.tf`); the linked record is older.*

#### Explore further

- **VPA instead of HPA:** set `enable_vertical_pod_autoscaling = true` with `min_instance_count = 1`: it applies, `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`, and `kubectl get hpa -n "$NS"` shows **No resources found**. The foundation's plan guard against VPA with a floor above 1 checks the floor the Element configuration fixes at 1, so on this module it does not fire even if the form says 2. *Code only on Element.*
- **Prebuilt image:** `container_image_source = "prebuilt"` with an empty `container_image` fails the plan — try it to see the message. Note the Element configuration still declares a custom build, and the stock `vectorim/element-web` image has no entrypoint that reads `HOMESERVER_URL`, so a prebuilt image would ignore `homeserver_url`; keep `custom`.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `min_instance_count` on this form does nothing (see above). The PodDisruptionBudget follows `max_instance_count`, not the running count — see Lab 9.

#### Revert

```hcl
min_instance_count = 1
max_instance_count = 3
timeout_seconds    = 60
container_resources = { cpu_limit = "500m", memory_limit = "512Mi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

The HPA ceiling returns to 3.

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Additional static environment variables injected into the Element container. The Matrix homeserver is configured via homeserver_url / homeserver_name; use this for any extra Element overrides. (e.g., &#123; ELEMENT_DEFAULT_THEME = "dark" }) |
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/config.json"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/config.json / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/config.json
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

A pod that is `1/1 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. Element itself reads none of these variables — its only runtime inputs are `HOMESERVER_URL` and `HOMESERVER_NAME` (Lab 3) — so this lab demonstrates the delivery mechanism, not an Element feature.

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

> **Objective:** isolate the Element namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the Gateway path working.

**You will:** enable network segmentation; prove Element is still served through the Gateway but no longer reachable from other namespaces; tune grace period and rollout timeout; read the rollout strategy.
**Time:** 20 min · **Cost:** none · **Prerequisites / external setup:** Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh — both optional and not required for this lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services by creating a ServiceExport. Requires the GKE Hub MCS feature. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Element is stateless; use 'Deployment'. |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating the container. Valid range: 0–3600. |
| `enable_network_segmentation` | `false` | **No** | Creates Kubernetes NetworkPolicy resources to restrict inter-pod traffic. Recommended for hardened deployments. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. |
| `namespace_name` | `""` | **No** | Kubernetes namespace for the application resources. Leave empty to auto-generate. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. Element is stateless; use 'None' for even load distribution. |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes Deployment rollout to complete. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

**Note on `deployment_strategy`.** Its description says it is not referenced, but the wrapper
does pass it on (`Element_GKE/main.tf:112`) and the foundation uses it (`App_GKE/modules.tf:194`).
Left `null`, the strategy is inferred: `RollingUpdate` for Element, because it mounts no NFS.

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # how long Terraform waits for a rollout
session_affinity                 = "ClientIP"
```

#### Step 2 — Apply

Creates one NetworkPolicy; the pod template changes (grace period), so the Element pod is rolled
(RollingUpdate — the new pod is Ready before the old one stops). 5–10 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing ingress/,$p' | head -40

# Element is still served through the Gateway (the policy admits Google's LB and health-check ranges)
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                                   # 200
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'                  # RollingUpdate
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.sessionAffinity}{"\n"}'       # ClientIP
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges, and DNS. Element's pod makes no outbound connections of its own — the browser, not the
pod, talks to the homeserver — so the egress rules cannot break sign-in.

#### Explore further

- Start a throwaway pod in another namespace and try to reach Element directly — it should time
  out: `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`.
- `session_affinity = "ClientIP"` changes nothing visible for Element: every replica serves the
  same static files, so there is no session to pin.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy = "Recreate"` stops the old pod before the new one starts, which on
  Element is only a short outage with no benefit — there is no shared volume or database for two
  pods to contend over.
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`, `session_affinity = "None"`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Give each replica its own persistent block disk by switching the workload to a StatefulSet, and prove the data survives a pod replacement.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD PVC · add a headless Service · write a marker file, delete the pod, and read the marker back from the replacement · see why Element's own files never need the disk.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk per replica (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Enables PVC templates in the StatefulSet. Element is stateless — leave null. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each StatefulSet PVC. Only used when stateful_pvc_enabled is true. (e.g., '10Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Filesystem path for the per-pod PVC. Only used when stateful_pvc_enabled is true. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for StatefulSet PVCs. (e.g., 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service for the StatefulSet. Leave null to use module defaults. |
| `stateful_pod_management_policy` | `null` | Yes | Pod management policy for StatefulSet ('OrderedReady' or 'Parallel'). |
| `stateful_update_strategy` | `null` | Yes | Update strategy for StatefulSet ('RollingUpdate' or 'OnDelete'). |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave unset. |

**Element needs no disk.** Everything it serves is in the image, and `config.json` is rewritten
from the environment on every start; there is no user data in the pod (accounts and messages live
on the homeserver). This lab exercises the foundation's StatefulSet path on a pod you can afford
to experiment with, and you should revert it afterwards.

#### Step 1 — Configure

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # any path Element does not serve from (not /app)
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # optional here: the Element image runs as root
```

#### Step 2 — Apply

The form warns: `workload_type` and `stateful_pvc_enabled` are not update-safe. The Deployment `$SERVICE` is **destroyed** and a StatefulSet `$SERVICE` is created, so expect a short outage. ~10 minutes. Then:

```bash
export WL="sts/$SERVICE"
```

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata          # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"    # 200 — still serving
```

#### Explore further

- With NFS on (Lab 13), try `stateful_pvc_mount_path` equal to `nfs_mount_path`: the plan fails — *"A container cannot mount two volumes at one path."*
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- Raise `max_instance_count` and load the service: any extra pod `$SERVICE-1` starts only after `-0` is Ready (`OrderedReady`) and gets its **own** PVC `data-$SERVICE-1` — per-pod storage is not shared storage (use NFS, Lab 13, for that). (`min_instance_count` cannot do this here — Lab 4.)

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- Never mount the disk at `/app`: it would hide Element's files (and the entrypoint's `config.json`) behind an empty volume.
- Changing `stateful_pvc_storage_class` later affects only new PVCs; existing disks keep their class with no plan diff.
- The default class is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on lab projects; scaling to zero **keeps** PVCs.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a provider bug). The change has usually landed: run **Update** again unchanged; it completes.

#### Revert

```hcl
workload_type                  = null       # back to Deployment
stateful_pvc_enabled           = null
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = 0
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`). **PVCs are not deleted with the StatefulSet** — remove them to stop paying: `kubectl delete pvc -n "$NS" -l app="$APP"` (or `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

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

The object-count limits (`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`) are declared
on this module but hidden and not passed to the foundation, so only the four CPU and memory fields
apply.

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the pods + any jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Expected: `Used` shows the single Element pod (no sidecar) well under `Hard`.

#### Explore further

- Set `quota_memory_requests = "8"`: the plan fails on variable validation before anything changes.
- Squeeze the quota to just above current usage (e.g. `quota_cpu_requests` equal to the used value) and do a version bump or `kubectl rollout restart "$WL" -n "$NS"`. With a RollingUpdate strategy the surge pod is refused (`kubectl get events -n "$NS" | grep -i quota` shows `exceeded quota`); this is why the lab sizes the quota at about twice the steady state.

#### Watch out for

- The quota counts **every** pod in the namespace, including any Jobs and additional services you add (Lab 11) and the surge pod of a RollingUpdate. Size for the peak, not the steady state.
- A quota that fits exactly the running set deadlocks rolling updates.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** Keep the app serving through voluntary disruptions such as Autopilot node upgrades, and spread replicas across failure domains.

**You will:** read the baseline PDB and see it allows no evictions of Element's single pod · choose a PDB setting that lets drains through · add topology spread constraints · learn which PDB values block drains forever.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates a PodDisruptionBudget to limit simultaneous pod unavailability during voluntary disruptions. |
| `pdb_min_available` | `"1"` | Yes | Minimum pods that must remain available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds TopologySpreadConstraints to distribute pods evenly across zones. Recommended for production with min_instance_count > 1. |
| `topology_spread_strict` | `false` | Yes | When true, uses 'DoNotSchedule' if spread constraint cannot be satisfied. Only used when enable_topology_spread is true. |

**What the baseline already has.** Because `max_instance_count = 3` is above 1, the foundation
creates the PodDisruptionBudget `$PREFIX-pdb` with `minAvailable: 1` (`App_GKE/pdb.tf:41-56`). But
the Element configuration keeps the replica floor at **1** (Lab 4), so most of the time a single
pod runs — and a PDB of 1 over one pod allows **zero** voluntary disruptions. A node drain or
Autopilot upgrade then has to wait on it. The skip-at-one-replica rule in the foundation looks at
the ceiling, not at the pods actually running, so it does not catch this case. *Read from the code;
not measured on Element.*

#### Step 1 — Configure

Choose one of two honest settings for a single-pod Element:

```hcl
# Option A: let drains through (a short outage while the pod moves)
pdb_min_available      = "0"
enable_topology_spread = true      # adds spread constraints for when the HPA does add pods
topology_spread_strict = false     # safe with few replicas/zones

# Option B: no PDB at all
# enable_pod_disruption_budget = false
```

#### Step 2 — Apply

**Update**. The PDB is updated in place (or deleted, with option B), and the pod template gains
the spread constraints (a rollout). ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module. The baseline's zero-disruption PDB is read from the code (*code only*).

```bash
kubectl get pdb -n "$NS"                                     # before: MIN AVAILABLE 1  ALLOWED DISRUPTIONS 0
                                                             # option A: MIN AVAILABLE 0  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide              # one pod; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Explore further

- Set `pdb_min_available = "50%"`: with one pod, 50% rounds up to one, so `ALLOWED DISRUPTIONS`
  is again `0`.
- Set `pdb_min_available = "5"` with `max_instance_count = 5`: the plan fails — a PDB requiring
  every replica would block node drains permanently.
- `max_instance_count = 1` removes the PDB entirely (the foundation skips it at a ceiling of 1).

#### Watch out for

- A PDB whose minimum equals the running replica count blocks every drain and GKE upgrade. On this
  module that is the default, because the floor is fixed at one pod.
- Element is stateless, so a drain that moves its single pod costs a few seconds of `503` through
  the Gateway, nothing more. For real high availability you need a floor of 2, which this module's
  configuration does not allow without a code change.

#### Revert

```hcl
enable_pod_disruption_budget = true
pdb_min_available            = "1"
enable_topology_spread       = false
topology_spread_strict       = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a pod is started, alive and ready, and add synthetic and metric-based monitoring.

**You will:** change the probes through the fields this module actually reads and see them on the live pod and the Gateway health check · create an uptime check against the `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness probe configuration. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe configuration. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Example: &#123; enabled = false, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe passed to Element_Common. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe passed to Element_Common. |

**Which fields are live.** On this module the probes come from `startup_probe` and
`liveness_probe`: the wrapper hands them to the Element configuration
(`Element_GKE/element.tf:28-29`), and the foundation reads the probes from that configuration
(`App_GKE/modules.tf:78-79`). `liveness_probe` drives the liveness **and** readiness probes and the
Gateway's `HealthCheckPolicy`. `health_check_config` and `startup_probe_config` are forwarded but
never read, and the separate `readiness_probe` block inside the Element configuration
(`Element_Common/main.tf:85`) is not read either. Both live probes default to `GET /`, which nginx
answers `200` with Element's `index.html`.

#### Step 1 — Configure

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/config.json"   # exists only once the entrypoint has written it
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12               # up to ~100 s for a slow start
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"              # must return a literal 200 (Gateway health check)
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"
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

All seven fields of each probe object are required — the type is a plain object, not optional
fields — so restate every one.

#### Step 2 — Apply

**Update**. The pod template changes (a rollout), the HealthCheckPolicy is updated, and an uptime
check and an alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module. That `liveness_probe`, not `health_check_config`, drives the probes on this module
is read from the code (*code only*).

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: path /, initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            path /config.json, initialDelaySeconds 5, timeoutSeconds 4, periodSeconds 8, failureThreshold 12
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.

#### Explore further

- Change `health_check_config.path` to something else and apply: the pod spec and the
  HealthCheckPolicy do not change. That is the inert field.
- Point the startup probe at a path that does not exist and watch the rollout stall: the new pod
  never becomes Ready, the old one keeps serving (RollingUpdate), and `kubectl describe pod` shows
  the probe failures. Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host; the baseline's
  Gateway with its `nip.io` host qualifies.
- Keys not declared on the uptime/alert objects (for example `period` instead of
  `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check,
  which needs a literal 200 — `/` and `/config.json` both return 200 on Element.

#### Revert

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10,
  timeout_seconds = 5, period_seconds = 10, failure_threshold = 6
}
liveness_probe = {
  enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15,
  timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init Jobs (Element has none of its own) · add a CronJob and run it on demand · add an `nginx` sibling and confirm the app pod received its URL.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs to run before the application. Element requires no initialisation jobs. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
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
incluster curl -s -o /dev/null -w "%{http_code}\n" "http://$SERVICE-nginx:80/"     # 200
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Element's configuration has no init jobs, so only your own jobs run here. On modules that have them, your jobs run next to the built-in ones.
- Element itself never calls `NGINX_URL` — a static page has no server-side code to use it. The sibling demonstrates the wiring only.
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

`binauthz_evaluation_mode` is declared on this module but hidden and not passed to the
foundation, so the policy is always created in the foundation's default `ALWAYS_ALLOW` mode
(every image runs). To tighten it, change the project policy yourself (see *Explore further*).

#### Step 1 — Configure

```hcl
enable_binary_authorization = true    # the evaluation mode stays at the foundation's ALWAYS_ALLOW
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

- A stricter policy (`REQUIRE_ATTESTATION`) is set in `Services_GCP`, not here. It counts for the whole project and refuses every image that has not been signed by each attestor in the policy, rollbacks included.
- With CI/CD, the repository must contain a Dockerfile that builds Element the way this module does (the wrapper and its entrypoint), or the pipeline's image will not write `config.json` from `HOMESERVER_URL`.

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

> **Objective:** Mount the shared NFS share into the Element pod, prove a file on it survives a pod replacement, and see what turning NFS on changes about rollouts.

**You will:** turn NFS on at a side path · write, restart, read · see the rollout strategy switch to `Recreate`.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS). Element is stateless and does not require NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path for NFS mount inside the container. Only used when enable_nfs is true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for inline NFS GCE VM when no existing server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**Element has nothing to store.** It writes only `/app/config.json`, which is regenerated on
every start. NFS is off in the baseline and should stay off in production; this lab mounts it at
a side path purely to exercise the foundation's NFS wiring. `job_active_deadline_seconds`, which
the reference lab also sets, is hidden on this module and not passed on.

#### Step 1 — Configure

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # a side path — never /app
nfs_volume_name             = "lab-nfs-vol"
```

#### Step 2 — Apply

**Update** (warning: `enable_nfs` is not update-safe). The pod template gains the NFS volume and, because the strategy is inferred from NFS, the Deployment switches to `Recreate` — the old pod stops before the new one starts. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'       # Recreate
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Explore further

- The same NFS VM also serves Redis; Lab 15 shows what switching Redis on injects.
- After the revert, the inferred strategy returns to `RollingUpdate` — check `.spec.strategy.type`.

#### Watch out for

- Mount the share where the app **actually writes**. A mount at the wrong path gives you a healthy, empty share while the data stays on the pod's ephemeral disk — only a write–restart–read proves it.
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

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, prove a write reaches the bucket, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `false` | **No** | Controls whether the module provisions GCS buckets. Element is stateless and typically requires no persistent storage. |
| `storage_buckets` | `[]` | **No** | Cloud Storage bucket configurations. Only used when create_cloud_storage is true. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse volumes to mount inside the container. |
| `manage_storage_kms_iam` | `false` | **No** | Creates CMEK KMS keyring and grants GCS service account encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | Creates an Artifact Registry KMS key and enables CMEK encryption of container images. |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. Set to 0 to disable. |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which images are eligible for deletion from Artifact Registry. Set to 0 to disable.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

Element stores nothing, so `create_cloud_storage` is `false` in the baseline and the only bucket
is the foundation's `gcs-$SERVICE-backups`. This lab adds a bucket purely to exercise the GCS Fuse
wiring. A bucket could in principle hold custom Element assets, but this module serves only what
is baked into the image, so a mounted bucket is never served to browsers.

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
  # mount_options REPLACES the defaults, so restate them. The Element image runs as
  # root, so no uid/gid options are needed for this test.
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

- On an app that runs as a non-root user, the GKE Fuse driver does not default to a writable owner, so such apps need `uid=`, `gid=`, `file-mode=` and `dir-mode=` options matching the writing process. Element runs as root, so it does not show this.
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

> **Objective:** Switch Redis on and see exactly which variables the module injects, with and without a password — on an app that reads none of them.

**You will:** turn Redis on and read the injected variables · set `redis_auth` and see `REDIS_URL` disappear and `REDIS_AUTH` appear as a secret.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none. Element uses no Redis, so this lab inspects the injected configuration only.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis for Element rate limiting and bot detection. Recommended for public-facing deployments. When true and no redis_host is provided, defaults to 127.0.0.1 (sidecar). |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Leave blank to default to 127.0.0.1 when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if Redis does not require authentication. Treated as sensitive. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**About the descriptions on this form.** `enable_redis` says it enables "rate limiting and bot
detection" and that the host defaults to `127.0.0.1 (sidecar)`; neither is true here. Element is a
static web page with no server-side code, so nothing reads Redis, and with no `redis_host` the
foundation injects the **shared NFS server's** address as `REDIS_HOST`. If no NFS server is
discoverable and `enable_nfs` is false, the plan fails instead (`App_GKE/validation.tf:42`).

#### Step 1 — Configure

```hcl
enable_redis = true                       # host left empty -> the NFS server's IP
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Step 2 — Apply

**Update**. The explicit-secrets Secret is updated and the pod rolls. ~5 minutes. (Apply once without `redis_auth` first if you want to see `REDIS_URL`.)

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x          (the NFS server)
# REDIS_PORT  6379
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

In the baseline there was no `REDIS_*` variable at all. Without `redis_auth`, the same update shows `REDIS_URL=redis://<nfs-ip>:6379` instead of `REDIS_AUTH`. Element's behaviour is identical either way.

#### Explore further

- Set `enable_redis = false`: all `REDIS_*` variables disappear. This is the right setting for Element.
- Point `redis_host` at a Memorystore instance's private IP (`gcloud redis instances list --region="$REGION"`) for a managed Redis.

#### Watch out for

- An app that reads `REDIS_URL` must build it itself once `redis_auth` is set, because the module stops composing a URL rather than embed the password in it.
- Pointing `redis_host` at a non-existent address deploys fine and fails only inside the app. With network segmentation (Lab 6) on, the NetworkPolicy allows egress to the configured Redis host.

#### Revert

```hcl
enable_redis = false
redis_auth   = ""
```

---


### Lab 16 — Database Backend (Group 16)

> **Objective:** confirm Element runs with no database, and watch the plan refuse a database engine and the features that need one.

**You will:** confirm there is no Cloud SQL database, user, secret or proxy · try to set a database engine and read the module's own refusal · see the foundation refuse password rotation without a database.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database type. Element does not use a database — this must remain 'NONE'. |
| `application_database_name` | `"elementdb"` | Yes | Database name. Not applicable to Element. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"elementuser"` | Yes | Database user. Not applicable to Element. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not used by Element. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables PostgreSQL extensions. Not applicable to Element. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not applicable to Element. |
| `enable_mysql_plugins` | `false` | Yes | Enables MySQL plugins. Not applicable to Element. |
| `mysql_plugins` | `[]` | Yes | MySQL plugins to install. Not applicable to Element. |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of secrets. Not applicable to Element's session key. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a secret rotation before restarting pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** Element keeps no data of its own; the Element configuration sets
`database_type = "NONE"` and the wrapper passes `NONE` on to the foundation. The foundation
therefore creates no database, user, password secret, proxy sidecar or database job. Two layers of
plan-time checks keep it that way:

- the module's own check refuses any engine other than `NONE`
  (`Element_GKE/validation.tf`, check 3: *"Element does not use a database. database_type must be
  'NONE'…"*), even though the form's validation accepts the full list of engines;
- because `NONE` reaches the foundation, its guards refuse the database-only features:
  `enable_auto_password_rotation` (`App_GKE/validation.tf:159`), `enable_backup_import` (rule 6: a
  site with no database, disk or bucket has nothing to restore into, Lab 17),
  `enable_custom_sql_scripts` (`:128`, Lab 18) and `enable_cloudsql_volume` (`:66`).

`application_database_name`, `application_database_user`, the extension and plugin lists, the
password length and the five `db_*_env_var_name` aliases are passed on but read only when a
database exists, so on Element they do nothing.

#### Step 1 — Configure

Try each of these as a separate **Update**, and read the error; nothing is changed by either:

```hcl
database_type = "POSTGRES_15"            # refused by Element's own check
```

```hcl
enable_auto_password_rotation = true     # refused by the foundation: no database engine
```

#### Step 2 — Apply

Both updates fail at **plan** with the messages above. That is the expected result.

#### Step 3 — Verify

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module. The two plan refusals are read from the code (*code only*).

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # element only, no cloud-sql-proxy
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "DB_HOST=[$DB_HOST] DB_PORT=[$DB_PORT]"'                      # empty host, port 0
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"                        # no database password
```

#### Watch out for

- `database_type` is flagged update-safe on the form, but there is no safe value other than
  `NONE`; the module's check is what stops a wasted Cloud SQL database.
- Matrix data — accounts, rooms, messages, encryption keys — lives on the **homeserver** and its
  own database, not anywhere this module manages.

#### Revert

Nothing to revert: both updates were refused. Leave `database_type = "NONE"` and
`enable_auto_password_rotation = false`.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see why the foundation's database backup has nothing to export on Element, see that the retention setting has nothing to act on, and watch the plan refuse an import.

**You will:** confirm there is no export CronJob · see that `backup_retention_days` has
nothing to act on · try an import and read the refusal. **Time:** 10 min · **Cost:** none ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for backup jobs. Element is stateless; this applies only if backups are configured. |
| `backup_retention_days` | `7` | Yes | Days to retain backup files in the GCS backup bucket. |
| `enable_backup_import` | `false` | **No** | Triggers a one-time import job during deployment. Not applicable to Element. |
| `backup_source` | `"gcs"` | Yes | Backup source type. Not applicable to Element. |
| `backup_format` | `"sql"` | Yes | Backup file format. Not applicable to Element. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`, a file name in the backups bucket. |

**What applies here.** The export CronJob and the import Job work on a Cloud SQL database or, for a
site without one, on a disk of its own, the shared disk or its buckets. Element has none, so the
foundation creates no `db-export` or `files-export` CronJob, and `backup_schedule`, `backup_source`
and `backup_format` change nothing. The backups bucket `gcs-$SERVICE-backups` is still created, and
`backup_retention_days` has nothing to act on: it is not a bucket lifecycle rule but the age after
which a backup job removes its own archives, and this site has no backup job.
`enable_backup_import = true` is refused at plan because the site has nothing to restore into
(`App_GKE/validation.tf`, rule 6).
`backup_uri` is not passed to the foundation; the foundation takes a bare `backup_file` name. There is nothing in the Element pod worth backing up — the
image and the two homeserver settings rebuild it exactly.

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # no effect here: this site has no backup job
```

Then, as a separate update, try `enable_backup_import = true` and read the plan error.

#### Step 2 — Apply

**Update**. This site has no backup job, so the value has nothing to act on; the workload is not
touched. ~2 minutes. The import update fails at plan and changes nothing.

#### Step 3 — Verify

*Read from the foundation's code (`App_GKE/files_backup.tf`, `validation.tf`); not run on this module.* The import is refused with *"enable_backup_import = true, but this site has no database, no disk of its own, no shared disk and no bucket of its own: there is nothing to restore into."*

```bash
kubectl get cronjobs -n "$NS"                                                        # no …-db-export, no …-files-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
gcloud storage ls "gs://gcs-$SERVICE-backups/"                                       # nothing Element put there
```

#### Watch out for

- The backups bucket is deleted with the deployment; on this module it holds nothing unless you
  put something there.
- To protect a Matrix deployment, back up the **homeserver** (its database and media store), not
  the Element client.

#### Revert

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** see the plan refuse custom SQL scripts on a module with no database.

**You will:** turn the feature on and read why it is refused.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket. Not applicable to Element (no database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket for SQL scripts. Not applicable to Element. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix for SQL scripts in the GCS bucket. Not applicable to Element. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root database user. Not applicable to Element. |

Custom SQL scripts run against the app's Cloud SQL database. Element has none, and because the
wrapper passes `database_type = "NONE"` to the foundation, `enable_custom_sql_scripts = true` is
refused at plan: *"enable_custom_sql_scripts = true requires database_type to be set to a valid
database engine (not \"NONE\")."* (`App_GKE/validation.tf:128`).

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "any-bucket-name"
```

#### Step 2 — Apply

**Update** fails at plan with the message above; nothing changes.

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS"            # no …-custom-sql-scripts
```

*Code only: read from `App_GKE/validation.tf`.*

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
```

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Understand the Gateway API global load balancer Element is served through by default — its `nip.io` certificate, health check and static IP — and add your own domain.

**You will:** read back the Gateway, route, health check and `nip.io` certificate the baseline already has · see the health check mirror `liveness_probe` · add your own domain · learn what renaming the static IP does.
**Time:** 40 min with your own domain (certificate issuance is most of it), 10 min to read back the baseline · **Cost:** the global load balancer and static IP are already part of the baseline · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods for VPC firewall rule targeting. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress for custom domain routing. Required for custom SSL termination. |
| `application_domains` | `[]` | **No** | Custom domain names for the application Ingress. Only used when enable_custom_domain is true. (e.g., ['search.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisions a global static external IP for the load balancer. Recommended for stable DNS mapping. |
| `static_ip_name` | `""` | **No** | Name for the static IP address resource. Leave empty to auto-generate. |

**The baseline already uses this path.** `enable_custom_domain = true` and
`reserve_static_ip = true` are the defaults, so Task 1 already created the Gateway and its
`nip.io` certificate. Step 1 shows the values that keep it; the domain line is the optional change.

#### Step 1 — Configure

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

To use your own domain, set `application_domains = ["chat.example.com"]` and, after the apply, create an `A` record for it pointing at the Gateway IP. Element needs no change for a new domain: it builds no links from its own address, and the homeserver it talks to is set separately (Lab 3).

#### Step 2 — Apply

With the defaults unchanged there is nothing to apply — go straight to Verify. If you added a domain, **Update** (warning: `application_domains` is not update-safe): a certificate for your domain is added to the Gateway's certificate map. ~10 minutes, then up to an hour for the certificate once DNS points at the Gateway. The baseline objects are a global IP `$SERVICE-gateway-ip`, a Gateway `$PREFIX-gateway`, an HTTPRoute `$PREFIX-route`, a `HealthCheckPolicy`, a `GCPBackendPolicy`, and Certificate Manager objects `$SERVICE-cert-nipio` / `$SERVICE-cert-map`.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (not health_check_config, on this module)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"     # 200
curl -s "https://$HOST/config.json"; echo                       # the homeserver configuration
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- With the Gateway active, add `uptime_check_config = { enabled = true, path = "/" }` (Lab 10): the check probes `https://<a-b-c-d>.nip.io`.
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

Remove any DNS record you created. (If you had switched the Gateway off, switching it back on creates a new global IP and `nip.io` host — re-run Task 1, step 4.)

---


### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (it is, in the baseline); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy to require Google identity authentication before accessing Element. Recommended for internal deployments. |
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
enable_custom_domain    = true                       # Gateway with HTTPS (the baseline)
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

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you see Element's welcome page, and then sign in to Matrix as before. A user not on the list sees an IAP access-denied page.

#### Explore further

- IAP gates only the Element **files**. Once loaded, the browser talks to the homeserver directly, which IAP does not cover — so IAP limits who can load your Element build, not who can use the homeserver.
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

**You will:** enable Cloud Armor on the baseline's Gateway · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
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

**Update** (warning: `enable_cloud_armor` is not update-safe). The policy is created and attached to the existing Gateway backend. ~10 minutes.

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
- Element is static, so CDN suits it well — but a cached `config.json` keeps serving the old homeserver after you change it in Lab 3 until the cache expires or is invalidated.

#### Revert

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

The policy is detached and deleted; the Gateway stays (the baseline's `enable_custom_domain = true` keeps it).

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

kubectl rollout restart "$WL" -n "$NS"   # a pod start generates image-pull and API reads; or wait a few minutes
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

2. **Scale** by changing `max_instance_count` and clicking **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The floor is fixed at one replica by the Element configuration, so `min_instance_count` changes nothing (Lab 4); to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page (`latest` stays on `v1.12.38`; set an element-web tag); a new image builds and the pod is replaced with a RollingUpdate, so there is no gap.

   **Re-point the homeserver** by changing `homeserver_url` / `homeserver_name` (Lab 3). No build runs; the new pod writes a new `config.json`.

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # only the jobs you added (Lab 11); Element has none
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **There is no database to inspect.** Element keeps no state in the cluster; the homeserver
   holds accounts, rooms and messages. Check the homeserver the deployment points at instead:

   ```bash
   HS=$(curl -s "${URL}/config.json" | python3 -c "import json,sys; print(json.load(sys.stdin)['default_server_config']['m.homeserver']['base_url'])")
   curl -s "$HS/_matrix/client/versions" | head -c 200; echo     # JSON with "versions" = reachable
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # nginx access/error log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="element"` for the app only, or `severity>=ERROR` for failures.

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
- **Element loads but says it cannot connect to the homeserver, or sign-in fails:** the pod is
  fine — the problem is between the browser and the homeserver. Read `${URL}/config.json`, then
  `curl -s <base_url>/_matrix/client/versions`; it must return JSON. Fix `homeserver_url` (Lab 3) if
  it is wrong. Nothing in this module can make a homeserver reachable.
- **The login page shows the wrong homeserver:** confirm the pod's `HOMESERVER_URL` (Task 2,
  step 2) and the served `config.json`. If the pod is right but the browser is not, the browser (or
  a CDN, Lab 21) is serving a cached `config.json` — reload hard.
- **A Job you added failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits the foundation's deadline reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; raise the quota or use binary memory suffixes), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No Gateway address:** `kubectl describe gateway -n "$NS"`; a global address quota (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) may be exhausted — free unused addresses (`gcloud compute addresses list --filter="status=RESERVED"`). A Gateway you deleted keeps its `*-gateway-ip` reserved until you delete the address.
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, test the health path at the pod — the Gateway health check needs a literal `200`, while kubelet accepts redirects. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — on this module `min_instance_count`, `application_display_name`/`application_description`, `health_check_config`/`startup_probe_config` and `container_port` are not read; `stateful_fs_group`, `service_annotations`/`service_labels` are create-time only; `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name` and the registry retention settings do nothing; misspelt object keys are dropped silently.
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug. Run **Update** again unchanged; in testing the second run completed both times.
- **Image build or mirror failed:** review **Cloud Build → History**; the workload keeps its previous image.
- **403 / permission errors from the app:** the pod runs as the Kubernetes SA bound by Workload Identity to `gke-sa-<PREFIX>`; each secret the app reads must grant that SA `secretAccessor` (the module does this for secrets it knows about — check with `gcloud secrets get-iam-policy`).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, the backups bucket and any bucket you added, Kubernetes Jobs you added, the Gateway
and static IPs, the Cloud Armor policy, and monitoring objects. Element created no database and no
secrets. Resources owned by **Services_GCP**
(the VPC, GKE cluster, shared Cloud SQL, NFS server, registry) are managed separately and are
not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Job `lab-cron-manual` | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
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

### Element-specific notes for Tasks 3–6

- **The pod is the easy part.** Element's pod only serves static files; a healthy `200` on `/` and
  a correct `config.json` are all it can promise. Sign-in, rooms, federation and encryption are the
  homeserver's job — monitor and back up the homeserver, not this module.
- **Changing homeservers** affects every user of this Element build at their next page load; users
  stay signed in to the old homeserver until they sign out.
- **Upgrading Element.** `application_version = "latest"` is pinned to `v1.12.38`; set a tag to
  upgrade. A bad tag fails the build and the running pod keeps its previous image.
- **Tear-down** leaves nothing of Element's behind: no database, secrets or disks. The homeserver
  and its data are untouched.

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
| `display_name` | `"Element"` | Yes | Human-readable name for the Element deployment. Not referenced — setting this variable has no effect on deployment in this application module. |
| `description` | see `variables.tf` | Yes | Brief description of the Element deployment. |
| `network_name` | `""` | Yes | Name of the VPC network to use. Leave empty to auto-discover. Not referenced — setting this variable has no effect on deployment in this application module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR for the inline GKE subnet when a VPC exists but no GKE cluster is present. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pods` | `""` | Yes | Maximum pods allowed in the namespace. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_services` | `""` | Yes | Maximum Kubernetes Services allowed in the namespace. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pvcs` | `""` | Yes | Maximum PVCs allowed in the namespace. Not referenced — setting this variable has no effect on deployment in this application module. |
| `backup_file` | `"backup.sql"` | Yes | A bare **filename** in the backup bucket — the module builds the `gs://` URI itself. |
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
| Lab 3 — Application Identity | Re-point Element at a different Matrix homeserver without rebuilding the image, and see that the display name and description reach nothing on this module |
| Lab 4 — Runtime & Scaling | Raise the HPA ceiling, see why `min_instance_count` stays at 1 on this module, choose VPA vs HPA, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend & Cluster | Isolate the Element namespace with a NetworkPolicy, tune shutdown and rollout timing, and confirm the Gateway path still serves |
| Lab 7 — StatefulSet / PVC | Convert the workload to a StatefulSet with a per-pod disk and prove a write–restart–read — and see why Element itself needs none |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | See why the baseline PodDisruptionBudget allows no eviction of Element's single pod, choose a setting that lets node drains through, and add zone spread |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share into the Element pod, prove a file on it survives a restart, and see why Element has nothing to put there |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, prove a write reaches the bucket, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Switch Redis on to see exactly which variables the module injects (Element reads none of them), and how a password changes them |
| Lab 16 — Database Backend | Confirm Element runs with no database, and watch the plan refuse a database engine and the database-only features |
| Lab 17 — Backup & Maintenance | See why the database backup has nothing to export on Element, see that the retention setting has nothing to act on, and watch the plan refuse an import |
| Lab 18 — Custom SQL Scripts | See the plan refuse custom SQL scripts on a module with no database |
| Lab 19 — Access & Networking | Read back the Gateway API load balancer Element is published through by default, its `nip.io` certificate and health check, and add your own domain |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
