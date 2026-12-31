---
title: "Hoppscotch on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Hoppscotch on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Hoppscotch on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Hoppscotch_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–45 minutes, most of it waiting for the first
deploy, its image build and the Gateway certificate; each feature lab 5–40 minutes; every lab end
to end about 7 hours.

Hoppscotch is an open-source API development tool — a browser-based client for composing and
sending REST, GraphQL and WebSocket requests. The **Hoppscotch on GKE Autopilot** module deploys
**only the Hoppscotch web front end**: a thin custom image built by Cloud Build from
`Hoppscotch_Common/scripts/Dockerfile` — just `FROM hoppscotch/hoppscotch-frontend:<HOPPSCOTCH_VERSION>`
plus `EXPOSE 3000` — run as a Kubernetes **Deployment** on the shared GKE Autopilot cluster,
serving HTTP on port 3000 and published through a Gateway with a Google-managed certificate on a
`<a-b-c-d>.nip.io` hostname. There is **no Hoppscotch backend, no admin dashboard, no database,
no Redis, no secret, no bucket mount and no initialization job**. The all-in-one
`hoppscotch/hoppscotch` image is deliberately not used: it bundles the NestJS backend, which needs
a database.

What that means in practice:

- **Composing and sending requests works as deployed** — it all runs in your browser.
  Collections, environments and history are kept in the browser's own storage, so they belong to
  that browser, not to the deployment.
- **Backend features do not work**: sign-in, team workspaces, history sync and shortcodes. With no
  backend the browser console logs a backend connection error; that is expected.
- **The front end is pointed at itself.** The Hoppscotch configuration sets `VITE_BASE_URL`,
  `VITE_BACKEND_API_URL` (`…/v1`), `VITE_BACKEND_GQL_URL` (`…/graphql`) and `VITE_BACKEND_WS_URL`
  (`…/graphql`) from the foundation's `$(GKE_SERVICE_URL)` placeholder, which App_GKE replaces
  with the real public URL. Without them the app would fall back to Hoppscotch's own cloud
  (`api.hoppscotch.io`) and keep a reconnecting WebSocket open to it. On GKE the WebSocket value
  keeps the `https://` scheme instead of `wss://`, because the placeholder is not known when the
  scheme is rewritten; the Hoppscotch configuration documents this as harmless — there is no
  backend for it to reach, and the value only needs to be set.

It is a thin wrapper: the Hoppscotch-specific pieces (the build, port 3000, the `VITE_*` values,
the probes on `/`) come from the shared Hoppscotch application configuration, and everything else
— networking, storage, jobs, security and monitoring — comes from the App_GKE foundation.

> **Hoppscotch has no login in this deployment.** Anyone who can reach the URL can use it.
> Requests are sent from the visitor's own browser, not from the pod, so the service is not an
> open proxy — but put Google sign-in in front of it (Lab 20) if only your team should reach it.

This lab is about operating the **GKE module and the Google Cloud platform**, not about API
testing. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  that the front end talks to its own origin and not to Hoppscotch's cloud. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. The database, backup and custom SQL groups have
  nothing to act on because there is no database; their labs show the guards that refuse them.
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
| Task 1 | 1 | Deploy Hoppscotch with defaults, open it over HTTPS, prove it talks to its own origin, and find every resource it created | 30–45 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Lock the namespace down with a NetworkPolicy, tune grace period, affinity and rollout timeout, and keep the Gateway path working | 25 min | No | Service mesh and Multi-Cluster Services need platform features RAD-managed projects do not offer |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Keep the app available during node upgrades with a PodDisruptionBudget and spread replicas across zones | 20 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Move the shared NFS mount, prove files survive a restart, and see why NFS is also what provides Redis | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Point the app at a Redis host/port and see how setting a password changes what is injected | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand Hoppscotch's "no database" configuration and watch the plan-time guards refuse database features | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See why the foundation's backup has nothing to back up on Hoppscotch, and where its users' data actually is | 10 min | No | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the app database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Put the app behind the Gateway API load balancer with a zero-config `nip.io` HTTPS certificate (or your own domain) and control its static IP | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Hoppscotch from the RAD platform, open it over HTTPS, and locate every resource it
  provisions in the cluster and the project.
- Explain what this front-end-only deployment can and cannot do, and prove it talks to its own
  origin rather than to Hoppscotch's cloud.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact Registry, and shared
  service accounts this module depends on). You do not need to deploy this yourself first — the
  platform automatically detects whether it already exists in the target project and provisions
  it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Cloud
  Storage and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` on your workstation, and a modern browser with developer tools.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="hoppscotch"         # application_name (Group 3) — change if you chose another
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
export WL="deploy/$SERVICE"                # Hoppscotch runs as a Deployment by default
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Run the derived-name block again after Task 1, once the namespace exists. Two more variables come
from the running deployment and are set in Task 1: `HOST` (the public HTTPS hostname) and `URL`.
The app container is named after `application_name`. The commands in this guide read the pod
spec rather than running tools inside the Hoppscotch container, whose contents are the upstream
image's.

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

What the defaults give you: a **Deployment** with an HPA from one to three pods
(`min_instance_count = 1`, `max_instance_count = 3` — safe, because the front end holds no
state), each pod running only the Hoppscotch container at `500m` CPU / `512Mi` memory — no Cloud
SQL proxy, no GCS Fuse sidecar (there is no bucket mount), no NFS and no Redis; the
`RollingUpdate` strategy (nothing is mounted that would need `Recreate`); a PodDisruptionBudget;
a Gateway with a reserved global IP, a Google-managed certificate and a `<ip-with-dashes>.nip.io`
HTTPS hostname (`enable_custom_domain = true`); and one bucket, `gcs-<service>-backups`, which the
foundation always creates and nothing writes to here (`create_cloud_storage = false`).

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Hoppscotch (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the thin
   Hoppscotch image with Cloud Build, pushes it to the shared Artifact Registry, and creates the
   namespace, the Deployment and the Gateway. There is no database and no initialization job.
   *A first-deploy duration was not recorded in the reference run.*

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources are
   > registered. The platform's create pipeline runs a second, Kubernetes-aware apply
   > automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a Deployment `$SERVICE` with one Running pod, an HPA `1–3`, a PDB, no Jobs or
   CronJobs, and a Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Hoppscotch Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer` (*Verified on Homepage_GKE
   (2026-11-18 representative run)*), so nothing reaches the pods around Cloud Armor or IAP.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/` is the path of the liveness, readiness and startup probes and of the Gateway
   health check, which needs a literal `200`. It returns the page shell:

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "${URL}/"     # 200
   ```

   *The 2026-09-08 test recorded a 5192-byte shell, identical on both platforms; the size changes with the Hoppscotch version.*

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, then
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/`.

2. **Self-referencing URLs.** Read what the module injected, then check the page carries it (the
   image's web server writes every `VITE_*` variable into the HTML it serves):

   ```bash
   kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' \
     | grep -E "^VITE_"
   curl -s "${URL}/" | grep -c "$HOST"          # expect 1 or more
   ```

   Expect four `VITE_*` values on `https://<a-b-c-d>.nip.io` — `VITE_BACKEND_WS_URL` included,
   with `https://` rather than `wss://` (see Overview). No value should still read
   `$(GKE_SERVICE_URL)`.

3. Open `$URL` in a browser. **There is no setup wizard and no sign-in.** Send a request (the
   pre-filled one goes to Hoppscotch's public echo service, which is a sample, not a dependency),
   then open developer tools → **Network** and reload. You should see requests to your own host
   only — no `api.hoppscotch.io`. Calls to `/graphql` or `/v1/…` on your own host fail or return
   405, because there is no backend; the console shows a backend connection error. *All recorded
   in the 2026-09-08 browser test.*

   > **Service-worker caveat.** Hoppscotch is a Progressive Web App. A browser that visited an
   > older deployment at the same host can keep serving the cached old page until its service
   > worker updates; in the 2026-09-08 test this made a working fix look broken. Unregister the
   > worker (developer tools → **Application → Service workers**) or use a private window.

4. Close the tab and open the URL again: your history is still there. Open it in a different
   browser: it is not. That is browser storage — the deployment keeps none of it.

5. **See what the baseline provisioned:**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # hoppscotch only
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"  "}{.spec.template.spec.containers[0].imagePullPolicy}{"\n"}'
   kubectl get secretsync -n "$NS"                                                                       # none
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"     # backups only
   gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
   ```

   Expect the image in the shared registry (`…/shared-repo-…/hoppscotch:latest`) with
   `imagePullPolicy: Always`, which custom builds get so that a rebuilt tag is always pulled. The
   foundation also injects `DB_NAME`, `DB_PORT=0` and an empty `DB_HOST`; Hoppscotch ignores
   them. *No proxy, Jobs or SecretSync and the placeholder `DB_*` values are Verified on
   Homepage_GKE (2026-11-18 representative run).*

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `App_GKE Application - GKE Dashboard (…)`. Google sends a verification email to new notification addresses. *Verified on `App_GKE`, Group 2; not re-run on Hoppscotch.*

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

> **Objective:** Change what operators see about the application without disturbing any resource name, and pin the Hoppscotch version.

**You will:** set a display name and description · pin `application_version` and watch Cloud Build rebuild the thin image and the pods roll · confirm which name must never change.
**Time:** 15–20 min · **Cost:** none (one build) · **Prerequisites / external setup:** Lab 2's `support_users` makes the monitoring dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"hoppscotch"` | **No** | Internal identifier for the application. Used in Kubernetes deployment names, Artifact Registry, and Secret Manager. (e.g., 'hoppscotch') |
| `application_display_name` | `"Hoppscotch"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'Hoppscotch') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Hoppscotch API development platform on GKE') |
| `application_version` | `"latest"` | Yes | Hoppscotch image tag for deployment tracking. 'latest' resolves to a pinned known-good hoppscotch-web tag at build time. (e.g., 'latest', 'v1.11.86') |

**What each field does on this module.**

- `application_name` names everything (namespace, Deployment, image path, buckets). It is not
  update-safe: changing it on a running deployment creates a new Hoppscotch at a new address
  beside the old one. Leave it.
- `application_display_name` reaches the monitoring dashboard title; `application_description`
  is descriptive text.
- `application_version` becomes the `HOPPSCOTCH_VERSION` build argument, so it selects the
  `hoppscotch/hoppscotch-frontend` tag the Dockerfile builds `FROM`, and it is also the tag of the
  built image. The module turns `latest` into the fixed version 2026.11.1. An app-specific build argument is used because
  the foundation injects its own `APP_VERSION` and would overwrite one of that name.

#### Step 1 — Configure

```hcl
application_display_name = "Hoppscotch (lab)"
application_description  = "API client for the platform team (lab)"
application_version      = "<an exact tag>"   # one that exists for hoppscotch/hoppscotch-frontend on Docker Hub
```

#### Step 2 — Apply

**Update**. Cloud Build rebuilds the thin image under the new tag, the dashboard title is
updated, and the Deployment rolls (`RollingUpdate`: a new pod becomes Ready before the old one
stops). ~5–10 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Hoppscotch (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'                              # still $SERVICE — names did not move
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'     # …/hoppscotch:<your tag>
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                                            # 200
```

*Display name and the version bump are verified on `App_GKE`, Group 3; the custom-build path on `Odoo_GKE`; not re-run on Hoppscotch.*

#### Explore further

- Set a tag that does not exist: the build fails and the workload keeps the previous image. Read
  the failure under **Cloud Build → History**, then set a real tag.

#### Watch out for

- A version bump is a rebuild — it tests Cloud Build as much as the module.
- After an upgrade, browsers that cached the old app keep it until the service worker updates
  (Task 2).

#### Revert

```hcl
application_display_name = "Hoppscotch"
application_description  = "Hoppscotch API development platform on GKE Autopilot"
application_version      = "latest"     # or keep the pinned tag (recommended); either triggers a build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many Hoppscotch pods run and how big they are, and learn which runtime settings are applied only when the workload is created.

**You will:** raise the HPA floor and see a second pod serve the same app · lengthen the load-balancer timeout · change the size of the pod and see it replaced.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false for infrastructure-only provisioning. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA) to automatically adjust CPU and memory requests. Recommended for GKE Autopilot to reduce cost. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Hoppscotch ships as a thin CUSTOM build (FROM hoppscotch/hoppscotch) that pins the image tag via an app-specific HOPPSCOTCH_VERSION build ARG; keep 'custom'. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Must be at least 1 for GKE. |
| `max_instance_count` | `3` | Yes | Maximum number of pod replicas. Acts as a cost ceiling. |
| `container_image` | `""` | Yes | Container image URI. Leave blank to use the default Hoppscotch image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/hoppscotch:latest') |
| `container_port` | `3000` | Yes | TCP port that the Hoppscotch web app listens on inside the container. Defaults to 3000. |
| `container_resources` | see `variables.tf` | Yes | CPU and memory resource limits for the Hoppscotch container. Hoppscotch is lightweight; 500m CPU and 512Mi memory is sufficient for moderate traffic. |
| `timeout_seconds` | `60` | Yes | Maximum seconds the load balancer waits for a backend pod response. Valid range: 0–3600. (e.g., 60) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' or 'h2c'. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar. Hoppscotch does not use a database — leave false. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. Not used by Hoppscotch. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |

**How sizing reaches the pod on this module.** `container_resources.cpu_limit` and
`memory_limit` (defaults `500m` / `512Mi`) are passed to the Hoppscotch application
configuration, which hands them to the foundation as the container's resources; the request
fields in `container_resources` are not passed on. The server only serves static files and the
page shell, so the defaults are ample — the work happens in the browser. `container_port` is fixed
at 3000 by the application configuration; the form field is forwarded but not used.
`container_image_source` must stay `custom`: the Hoppscotch configuration always builds its own
image, and `container_image` has no effect. `enable_cloudsql_volume` is fixed off by the
application configuration (and turning it on is refused at plan time, Lab 16).

#### Step 1 — Configure

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout on the Gateway
container_resources = {
  cpu_limit    = "1000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
}
```

#### Step 2 — Apply

**Update**. The HPA is updated in place and scales the Deployment to 2 pods within a minute or two;
the pods are replaced with the new size. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods Running
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Expected: two pods; the resource columns show the sizes you set (`1` CPU / `1Gi`; Autopilot can
round a size up to one it allows): the pods are replaced with the new size. *Read from the code
(`App_GKE/container_sizes.tf`).* *`min_instance_count` reaching the HPA was
fixed and confirmed on this module on 2026-09-08; the HPA
and timeout are verified on `App_GKE`, Group 4.*

#### Explore further

- `enable_vertical_pod_autoscaling = true` with `min_instance_count = 2` fails the plan — the VPA
  replaces the HPA, which would silently ignore the floor.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a
  running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**, and Autopilot may round them up to its minimums.

#### Revert

```hcl
min_instance_count  = 1
max_instance_count  = 3
timeout_seconds     = 60
container_resources = { cpu_limit = "500m", memory_limit = "512Mi" }
```

The HPA scales back to one pod.

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the result from the pod spec.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Additional static environment variables injected into the Hoppscotch container. Use this to inject any extra Hoppscotch overrides. (e.g., &#123; PORT = "3000" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. (e.g., 30) |

Hoppscotch itself has **no secrets** — the baseline has no SecretSync at all. This lab adds the
first one.

> **Never put a secret in a `VITE_*` variable.** The image's web server copies every `VITE_*`
> variable into the page it serves to every visitor.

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
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/"     # placeholder replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Step 2 — Apply

**Update**. A SecretSync and the Kubernetes Secrets are created and the pods roll. ~5 minutes.

#### Step 3 — Verify

```bash
# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secretsync -n "$NS"
kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

A pod that is `Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from
starting. Hoppscotch ignores the `LAB_*` variables; they only demonstrate delivery. *Delivery
verified on `App_GKE`, Group 5; not re-run on
Hoppscotch.*

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The running process keeps the old value until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Change `secret_rotation_period` to `"604800s"` and read `gcloud secrets describe lab-gke-api-key --project="$PROJECT" --format="yaml(rotation)"` — it schedules notifications only.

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

> **Objective:** Isolate the Hoppscotch namespace with a NetworkPolicy and tune affinity, shutdown and rollout timing, while keeping the Gateway path working.

**You will:** enable network segmentation and prove the app still serves · switch session affinity · set the grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh on the cluster — neither is available in RAD-managed projects.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services by creating a ServiceExport. Requires the GKE Hub MCS feature. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Hoppscotch is stateless; use 'Deployment'. |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating the container. Valid range: 0–3600. |
| `enable_network_segmentation` | `false` | **No** | Creates Kubernetes NetworkPolicy resources to restrict inter-pod traffic. Recommended for hardened deployments. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. |
| `namespace_name` | `""` | **No** | Kubernetes namespace for the application resources. Leave empty to auto-generate. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. Hoppscotch is stateless; use 'None' for even load distribution. |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes Deployment rollout to complete. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true        # default-deny with explicit allow rules
termination_grace_period_seconds = 45
deployment_timeout               = 2400
session_affinity                 = "ClientIP"   # harmless here; the front end holds no session
```

#### Step 2 — Apply

**Update**. A NetworkPolicy is created, the Service is updated in place, and the pod template
change triggers a rolling update. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.type}{" "}{.spec.sessionAffinity}{"\n"}'      # ClusterIP ClientIP
kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 RollingUpdate

# The policy did not cut off the Gateway
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"     # 200
```

The NetworkPolicy allows the load balancer and health-check ranges, DNS, HTTPS to Google APIs,
the Cloud SQL private IP, the NFS server and the Redis host. The Hoppscotch server makes no
outbound calls of its own, so nothing it needs is blocked. *Verified on `Odoo_GKE`, Group 6; not re-run on Hoppscotch.*

#### Explore further

- Start a throwaway pod in another namespace and try to reach Hoppscotch directly — it should time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`
- The API requests you compose in Hoppscotch are sent by your **browser**, not by the pod, so the
  NetworkPolicy has no effect on which APIs Hoppscotch can reach.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy = "Recreate"` would add a short outage on every update; with nothing
  mounted, the inferred `RollingUpdate` is right.
- `service_type = "ClusterIP"` changes nothing visible while the Gateway is on (the Service is
  already `ClusterIP`).
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`, `session_affinity = "None"`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Convert the workload to a StatefulSet with a per-pod persistent disk, and see why Hoppscotch gains nothing from it.

**You will:** turn on the PVC · see the Deployment replaced by a StatefulSet · write a file to the disk from a throwaway pod and read it back after a pod replacement.
**Time:** 35 min · **Cost:** one persistent disk per replica (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Enables PVC templates in the StatefulSet. Hoppscotch is stateless — leave null. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each StatefulSet PVC. Only used when stateful_pvc_enabled is true. (e.g., '10Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Filesystem path for the per-pod PVC. Only used when stateful_pvc_enabled is true. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for StatefulSet PVCs. (e.g., 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service for the StatefulSet. Leave null to use module defaults. |
| `stateful_pod_management_policy` | `null` | Yes | Pod management policy for StatefulSet ('OrderedReady' or 'Parallel'). |
| `stateful_update_strategy` | `null` | Yes | Update strategy for StatefulSet ('RollingUpdate' or 'OnDelete'). |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave unset. |

Hoppscotch keeps nothing on disk — its users' data is in their browsers — so a PVC is the
mechanism only. The disk is mounted at `stateful_pvc_mount_path` (default `/data`), a path
Hoppscotch never writes to.

#### Step 1 — Configure

```hcl
stateful_pvc_enabled       = true
stateful_pvc_size          = "10Gi"
stateful_pvc_mount_path    = "/data"
stateful_pvc_storage_class = "rad-hdd-rwo"      # HDD: keeps the small SSD_TOTAL_GB quota free
stateful_headless_service  = true
```

#### Step 2 — Apply

The form warns: `stateful_pvc_enabled` is not update-safe. The Deployment `$SERVICE` is
**destroyed** and a StatefulSet `$SERVICE` is created, so expect a short outage. ~10 minutes. Then:

```bash
export WL="sts/$SERVICE"
```

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE; pvc data-$SERVICE-0 Bound rad-hdd-rwo
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.name}{" "}{.mountPath}{"\n"}{end}'   # the data volume at /data
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                                   # 200
```

*StatefulSet conversion and the write–restart–read on the PVC are verified on `App_GKE`, Group 7; not re-run on Hoppscotch.*

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet.
- Scaling to zero **keeps** PVCs.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a provider bug). Run **Update** again unchanged.

#### Revert

```hcl
stateful_pvc_enabled       = null
stateful_pvc_size          = "10Gi"
stateful_pvc_storage_class = "standard-rwo"
stateful_headless_service  = null
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`). **PVCs are not deleted with the StatefulSet** — remove them: `kubectl delete pvc data-$SERVICE-0 -n "$NS"`.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap what the namespace may use with a ResourceQuota, and know which limits you get on this module.

**You will:** switch the quota on with CPU and memory caps · read the limits it was created with · check a rollout still fits.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the namespace to limit total resource consumption. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed across all pods in the namespace. Leave empty for no quota. (e.g., '4', '4000m') |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed across all pods. Leave empty for no quota. (e.g., '8', '8000m') |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods. Leave empty for no quota. Must use binary unit suffix (e.g., '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods. Leave empty for no quota. Must use binary unit suffix (e.g., '8Gi', '16384Mi'). |

**What is on the form.** The switch and the CPU/memory caps are forwarded; each cap left empty is
simply not set. The object-count caps (`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`)
are hidden on this module and **not forwarded** by `Hoppscotch_GKE/main.tf`, so the foundation's
defaults apply: 20 pods, 10 Services, 5 PVCs.

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "2"       # >= 2x what the app requests, so a surge pod still fits
quota_cpu_limits      = "4"
quota_memory_requests = "2Gi"     # binary suffix: "2Gi", never "2"
quota_memory_limits   = "4Gi"
```

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Hard: requests.cpu 2, limits.cpu 4, requests.memory 2Gi, limits.memory 4Gi, pods 20, services 10, persistentvolumeclaims 5
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s   # the surge pod still fits
```

*The quota object is verified on `App_GKE`,
Group 8; the object-count values are foundation defaults read from the code, not measured on
Hoppscotch.*

#### Watch out for

- A quota sized for exactly one pod deadlocks rolling updates; keep at least twice the per-pod
  request. `kubectl get events -n "$NS" | grep -i quota` shows `exceeded quota` when it bites.
- A bare number for memory is read as bytes; the plan rejects it.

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

> **Objective:** Keep Hoppscotch serving through voluntary disruptions such as Autopilot node upgrades, and spread replicas across zones.

**You will:** run two replicas with a PDB that allows exactly one eviction · spread them across zones · see which PDB values block drains.
**Time:** 15 min · **Cost:** a second pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates a PodDisruptionBudget to limit simultaneous pod unavailability during voluntary disruptions. |
| `pdb_min_available` | `"1"` | Yes | Minimum pods that must remain available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds TopologySpreadConstraints to distribute pods evenly across zones. Recommended for production with min_instance_count > 1. |
| `topology_spread_strict` | `false` | Yes | When true, uses 'DoNotSchedule' if spread constraint cannot be satisfied. Only used when enable_topology_spread is true. |

Hoppscotch is a good fit: every replica serves the same static app, so a second pod is a true
spare. The baseline already has a PDB, but with one running pod it allows no voluntary eviction.

#### Step 1 — Configure

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # prefer, do not require, different zones
```

#### Step 2 — Apply

**Update**. The HPA scales to 2 and the pod template gains a topology spread constraint. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                                   # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.topologySpreadConstraints}{"\n"}'
```

*Verified on `App_GKE`, Group 9; not re-run on
Hoppscotch.*

#### Explore further

- Set `min_instance_count = 1` again and re-read the PDB: `ALLOWED DISRUPTIONS 0` — a single pod
  cannot be evicted voluntarily, so a node drain waits.
- Set `pdb_min_available = "3"` with `max_instance_count = 3`: the plan fails — a PDB requiring
  every replica would block node drains permanently.

#### Watch out for

- A PDB whose minimum equals the replica count blocks every drain and GKE upgrade. Keep a margin.
- `topology_spread_strict = true` can leave a pod `Pending` when a zone has no capacity.

#### Revert

```hcl
min_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a Hoppscotch pod is started, alive and ready, and add synthetic and metric-based monitoring.

**You will:** change probe timings and see them on the live pod and the Gateway health check · create an uptime check against the default `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness probe configuration. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe configuration. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Example: &#123; enabled = false, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe passed to Hoppscotch_Common. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe passed to Hoppscotch_Common. |

**Which probe fields are live on this module.** Hoppscotch's probes come from `startup_probe` and
`liveness_probe`, which the Hoppscotch application configuration hands to the foundation.
`liveness_probe` drives the liveness probe and the Gateway's `HealthCheckPolicy` mirrors it; the
readiness probe is fixed by the application configuration (HTTP `/`, every 10 s).
`startup_probe_config` and `health_check_config` are declared and forwarded but not read. The
defaults:

- `startup_probe` — HTTP `GET /`, 10 s initial delay, 5 s timeout, every 10 s, 6 failures allowed.
- `liveness_probe` — HTTP `GET /`, 15 s initial delay, 5 s timeout, every 30 s, 3 failures.

Hoppscotch has no dedicated health endpoint; `/` returns the page shell with a literal 200, which
is what the Gateway needs.

#### Step 1 — Configure

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"             # keep it: a literal 200, no auth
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

#### Step 2 — Apply

**Update**. The pod template changes (a rollout), an uptime check and an alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}'
# liveness: httpGet / :3000, initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

*Probe tuning, the Gateway health check mirroring the liveness probe, the uptime check and the
alert policy are verified on `App_GKE`, Group 10;
not re-run on Hoppscotch.*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the pod's probes do not change — that is the inert field, demonstrated.
- Break the liveness probe on purpose (`liveness_probe.path = "/nope"`) — but first check what that path returns (`curl -s -o /dev/null -w "%{http_code}\n" "$URL/nope"`). If the front end answers unknown paths with 200, the probe will not fail at all; that is worth knowing before you trust a probe path.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host — the default Gateway with `enable_custom_domain = true` qualifies.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error. Check spelling.
- `/` proves the page shell is served, not that the app works in a browser. For that, open it (Task 2).

#### Revert

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/",
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off Jobs in a controlled order, a scheduled CronJob, and a sibling service next to Hoppscotch.

**You will:** add an ordered chain of init jobs (Hoppscotch has none of its own) · add a CronJob that checks the Hoppscotch Service and run it on demand · add an `nginx` sibling.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs to run before the application. Hoppscotch requires no initialisation jobs. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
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
  name     = "lab-page"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["curl -fsS -o /dev/null -w 'page %{http_code}\\n' http://<SERVICE>/"]   # your $SERVICE; the Service listens on 80
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

#### Step 2 — Apply

**Update**. New Jobs, a CronJob, a Deployment + Service for `nginx`, and a rollout of Hoppscotch
(it gains `NGINX_URL`). The apply waits ~45 s for `lab-base`. ~8 minutes.

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE

kubectl create job lab-page-manual --from=cronjob/"$SERVICE"-lab-page -n "$NS"
kubectl wait --for=condition=complete job/lab-page-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-page-manual                                # page 200

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' | grep NGINX_URL
```

Hoppscotch does not read `NGINX_URL`, and because requests are sent from the browser, Hoppscotch
cannot call the in-cluster sibling either — it has no public address. *Job ordering, the CronJob
and the sibling are verified on `App_GKE`, Group
11; not re-run on Hoppscotch.*

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Hoppscotch has **no default initialization job**, so nothing needs restating.
- Jobs are re-created only when their definition changes; an unchanged apply leaves completed Jobs alone.
- Delete manual test Jobs you create (`kubectl delete job lab-page-manual -n "$NS"`).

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

`binauthz_evaluation_mode` is hidden on this module and not forwarded by `Hoppscotch_GKE/main.tf`,
so the foundation's default (`ALWAYS_ALLOW`: every image runs) applies.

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

*Verified on `App_GKE`, Group 12; not re-run on Hoppscotch.*

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster.

#### CI/CD walkthrough (read-only unless you have a repository)

Hoppscotch's own build is a one-line `FROM`, so a trigger is only useful if your repository carries your own Dockerfile for it. With a repository and token you would set:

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

> **Objective:** Mount the shared NFS share, prove files written to it survive a pod replacement, and see why Hoppscotch does not need it.

**You will:** turn NFS on at `/srv/shared` · write from a throwaway Job, restart the app, read back · see the rollout strategy change.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** a running Services_GCP NFS server.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS). Hoppscotch is stateless and does not require NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path for NFS mount inside the container. Only used when enable_nfs is true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for inline NFS GCE VM when no existing server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

Hoppscotch keeps nothing on disk, so this lab shows the mechanism only. Despite the form text, the
share is not a managed file service here: it is the shared NFS server that Services_GCP provides.

#### Step 1 — Configure

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"
nfs_volume_name = "lab-nfs-vol"
```

#### Step 2 — Apply

**Update** (warning: `enable_nfs` is not update-safe). With NFS mounted the inferred strategy
becomes `Recreate`, so the pod stops before the new one starts — a short outage. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'          # Recreate
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].volumeMounts[*]}{.name}{" "}{.mountPath}{"\n"}{end}'   # lab-nfs-vol /srv/shared
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' | grep NFS_SERVER_IP
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                              # 200
```

*NFS mounting and a write–restart–read on the share are verified on `App_GKE`, Group 13; not re-run on Hoppscotch.*

#### Watch out for

- An empty share is not proof NFS is unused when `enable_redis = true` without a `redis_host`:
  the NFS server is then also the Redis host (Lab 15).
- `job_active_deadline_seconds` is hidden on this module and not forwarded.

#### Revert

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

The strategy returns to `RollingUpdate`.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Turn Cloud Storage on, provision a bucket and mount it into the pod, and encrypt the buckets with a customer-managed key.

**You will:** enable `create_cloud_storage` · create a `lab` bucket and mount it at `/mnt/lab` · upload a file and see it from the pod spec and the bucket · enable CMEK.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `false` | **No** | Controls whether the module provisions GCS buckets. Hoppscotch is stateless and typically requires no persistent storage. |
| `storage_buckets` | `[]` | **No** | Cloud Storage bucket configurations. Only used when create_cloud_storage is true. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse volumes to mount inside the container. |
| `manage_storage_kms_iam` | `false` | **No** | Creates CMEK KMS keyring and grants GCS service account encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | Creates an Artifact Registry KMS key and enables CMEK encryption of container images. |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. Set to 0 to disable. |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which images are eligible for deletion from Artifact Registry. Set to 0 to disable.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

Hoppscotch's state lives in each user's browser, so the module sets `create_cloud_storage = false`
and its configuration declares no buckets and no mounts. `storage_buckets` is only acted on when
`create_cloud_storage = true`. Adding a mount brings the GCS Fuse sidecar into the pod.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "lab"           # -> gs://gcs-<SERVICE>-lab
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "lab"                   # matches name_suffix, so bucket_name is derived
  mount_path = "/mnt/lab"
  readonly   = true
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket
and possibly a KMS key are created, and the pods roll with the mount. ~8 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-lab" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].volumeMounts[*]}{.name}{" "}{.mountPath}{"\n"}{end}'   # lab /mnt/lab
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.initContainers[*]}{.name}{"\n"}{end}{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # now includes the gcsfuse sidecar
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                                   # 200
```

*Bucket, mount and CMEK verified on `App_GKE`,
Group 14; not re-run on Hoppscotch.*

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**.
- For a non-root app writing to a mount, set `mount_options` with an explicit `uid`/`gid`; Hoppscotch never writes, so a read-only mount is enough here.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []           # DELETES gs://gcs-<SERVICE>-lab and its objects
create_cloud_storage   = false
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** See exactly which Redis variables the module injects, and confirm Hoppscotch does not use them.

**You will:** enable Redis without a host · read `REDIS_HOST` and compare it with the NFS server · revert.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** a running Services_GCP NFS server (it co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis for Hoppscotch rate limiting and bot detection. Recommended for public-facing deployments. When true and no redis_host is provided, defaults to 127.0.0.1 (sidecar). |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Leave blank to default to 127.0.0.1 when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if Redis does not require authentication. Treated as sensitive. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**Hoppscotch's front end does not use Redis.** The form text about "rate limiting and bot
detection" does not apply to this module, and its claim that an empty `redis_host` means
`127.0.0.1 (sidecar)` is wrong: the foundation injects the **NFS server's IP**
(`App_GKE/main.tf`), and there is no Redis sidecar.

#### Step 1 — Configure

```hcl
enable_redis = true
redis_host   = ""          # empty -> the NFS server, which co-hosts Redis
enable_nfs   = true        # needed if no NFS server is otherwise discoverable
```

#### Step 2 — Apply

**Update**. The pods roll with the Redis variables. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' \
  | grep -E "^(REDIS_|NFS_SERVER_IP)"
# REDIS_HOST equals NFS_SERVER_IP; REDIS_PORT 6379
```

*Redis injection verified on `App_GKE`, Group 15;
not re-run on Hoppscotch.*

#### Watch out for

- `redis_port` and `redis_auth` describe the server; they do not change it.

#### Revert

```hcl
enable_redis = false
redis_host   = ""
enable_nfs   = false
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** Understand Hoppscotch's "no database" configuration and watch the plan-time guards refuse database features.

**You will:** confirm there is no database, proxy or password secret · submit a database feature and read the refusal · learn which fields in this group do nothing.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database type. Hoppscotch does not use a database — this must remain 'NONE'. |
| `application_database_name` | `"hoppscotchdb"` | Yes | Database name. Not applicable to Hoppscotch. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"hoppscotchuser"` | Yes | Database user. Not applicable to Hoppscotch. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not used by Hoppscotch. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables PostgreSQL extensions. Not applicable to Hoppscotch. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not applicable to Hoppscotch. |
| `enable_mysql_plugins` | `false` | Yes | Enables MySQL plugins. Not applicable to Hoppscotch. |
| `mysql_plugins` | `[]` | Yes | MySQL plugins to install. Not applicable to Hoppscotch. |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of secrets. Not applicable to Hoppscotch's session key. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a secret rotation before restarting pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** The Hoppscotch application configuration fixes the database type to `NONE`,
so the foundation creates no database, user, password secret, proxy sidecar or database job. The
Hoppscotch backend, which would need PostgreSQL, is not deployed. `application_database_name`,
`application_database_user`, `database_password_length`, the extension and plugin lists,
`rotation_propagation_delay_sec` and the `db_*_env_var_name` aliases have nothing to act on.

Unlike some no-database modules, this wrapper **forwards `database_type`** (default `NONE`), so
the foundation's guards work, and the module adds its own.

#### Step 1 — Configure (to be refused)

```hcl
enable_auto_password_rotation = true
```

#### Step 2 — Apply

**Update**. The plan fails: *"enable_auto_password_rotation = true requires database_type to be
set to a valid database engine (not "NONE")."* Nothing is changed. Try `enable_postgres_extensions
= true` for the PostgreSQL-variant message, or `database_type = "POSTGRES"` for the module's own:
*"Hoppscotch does not use a database. database_type must be 'NONE'. …"* *Read from the code
(`App_GKE/validation.tf`, `Hoppscotch_GKE/validation.tf`); not run.*

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl get jobs,cronjobs,secretsync -n "$NS"                                                            # none
```

*Verified on Homepage_GKE (2026-11-18 representative run): no proxy, Jobs, CronJobs or
SecretSync, and no database on the shared Cloud SQL instance, for a `NONE` app.*

#### Watch out for

- The injected `DB_NAME`, `DB_PORT=0` and empty `DB_HOST` (Task 2) are foundation defaults, not a
  database.
- Running the full Hoppscotch (sign-in, teams, sync) needs its backend and PostgreSQL. This module
  does not deploy them, and no setting here adds them.

#### Revert

```hcl
enable_auto_password_rotation = false
enable_postgres_extensions    = false
database_type                 = "NONE"
```

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** See why the foundation's database backup has nothing to back up on Hoppscotch, and where its users' data actually is.

**You will:** confirm there is no export CronJob · see that `backup_retention_days` has
nothing to act on · see an import refused. **Time:** 10 min · **Cost:** negligible ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for backup jobs. Hoppscotch is stateless; this applies only if backups are configured. |
| `backup_retention_days` | `7` | Yes | Days to retain backup files in the GCS backup bucket. |
| `enable_backup_import` | `false` | **No** | Triggers a one-time import job during deployment. Not applicable to Hoppscotch. |
| `backup_source` | `"gcs"` | Yes | Backup source type. Not applicable to Hoppscotch. |
| `backup_format` | `"sql"` | Yes | Backup file format. Not applicable to Hoppscotch. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`, a file name in the backups bucket. |

**What applies here.** The export CronJob, its schedule and the import all work on a Cloud SQL
database or, for a site without one, on a disk of its own, the shared disk or its buckets; with
none, no `db-export` or `files-export` CronJob is created and `backup_schedule` changes nothing. The
backups bucket `gcs-$SERVICE-backups` is still created, and `backup_retention_days` has nothing to
act on: it is not a bucket lifecycle rule but the age after which a backup job removes its own
archives, and this site has no backup job. `backup_source` and `backup_format` are read only by an
import, and `backup_uri` is never passed to the foundation.

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # no effect here: this site has no backup job
```

#### Step 2 — Apply

**Update**. This site has no backup job, so the value has nothing to act on; the workload is not
touched. ~2 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjobs -n "$NS"                                                        # none
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Then submit `enable_backup_import = true`: the plan fails with *"enable_backup_import =
true, but this site has no database, no disk of its own, no shared disk and no bucket of its
own: there is nothing to restore into."* *Read from the code (`App_GKE/validation.tf`); not
run.*

**Back up what users really have.** Each user's collections and environments live in their own
browser. In Hoppscotch, export them to JSON from the **Collections** and **Environments** panels.
*Hoppscotch product behaviour, not tested here.*

#### Revert

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** See that custom SQL scripts need a database, which Hoppscotch does not have.

**You will:** submit the feature and read the plan-time refusal.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket. Not applicable to Hoppscotch (no database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket for SQL scripts. Not applicable to Hoppscotch. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix for SQL scripts in the GCS bucket. Not applicable to Hoppscotch. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root database user. Not applicable to Hoppscotch. |

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Step 2 — Apply

**Update**. The plan fails: *"enable_custom_sql_scripts = true requires database_type to be set
to a valid database engine (not "NONE")."* Nothing is changed. *Read from the code
(`App_GKE/validation.tf`); not run.*

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Understand the Gateway API global load balancer Hoppscotch is published through by default — its `nip.io` certificate, health check and static IP — and move it to your own domain.

**You will:** read back the Gateway the baseline already created · see its health check mirror the liveness probe · add your own domain and see the self-referencing URLs follow it · learn what renaming the static IP does.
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

The baseline already has the Gateway on (`enable_custom_domain = true`, `application_domains = []`,
`reserve_static_ip = true`), so start with Step 3 to read it back. To add your own domain:

```hcl
enable_custom_domain = true
application_domains  = ["api-client.example.com"]   # your domain
reserve_static_ip    = true
```

#### Step 2 — Apply

**Update**. A Certificate Manager certificate for your domain is added to the Gateway's
certificate map; the Gateway IP does not change. After the apply, create an `A` record for the
domain pointing at the Gateway IP and browse the new host once DNS resolves.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' | grep -E "^(VITE_BASE_URL|DOMAIN)="
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"              # 200
```

Check which host `VITE_BASE_URL` carries after adding a domain: it follows the foundation's
service URL. A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it
reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. *The Gateway, `nip.io`
200 and ClusterIP Service for a no-database app are Verified on Homepage_GKE (2026-11-18
representative run); custom domains and static-IP renaming are verified on `App_GKE`, Group 19.*

#### Explore further

- **Turn the Gateway off** (`enable_custom_domain = false`): the Gateway, certificate and global IP are deleted, a regional `$SERVICE-lb-ip` is reserved, and the Service becomes an L4 `LoadBalancer` on plain HTTP. The `VITE_*` values follow to `http://<that-ip>`. Read the new address with `kubectl get svc "$SERVICE" -n "$NS"`, browse `http://<that-ip>/`, then turn it back on. *Code only on Hoppscotch.*
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags).

#### Watch out for

- Switching the Gateway on or off changes the public address. Update DNS records and bookmarks; users' browsers keep their data per host, so a new host starts with an empty workspace.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

If you renamed the static IP, reverting re-addresses the Gateway again — re-read `HOST` and `URL`
(Task 1, step 4). Remove any DNS record you created.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy to require Google identity authentication before accessing Hoppscotch. Recommended for internal deployments. |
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

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/` in a browser signed in as an authorised user: after sign-in you see Hoppscotch. A user not on the list sees an IAP access-denied page. IAP is the **only** sign-in this Hoppscotch gets. Because requests are sent by the browser, IAP controls who can load the app, not which APIs it can reach.

#### Explore further

- Hoppscotch's front end does not read the IAP identity assertion; the sign-in is purely a gate in front of it.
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

*IAP on the Gateway backend, the 302 to Google sign-in and the plan-time guards are verified on `App_GKE`, Group 20; not re-run on Hoppscotch. This module forwards `iap_support_email`, so IAP can be enabled from its form.*

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor on the Gateway the baseline already has · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

*Verified on `Odoo_GKE`, Group 21 — XSS/SQLi 403 after ~7 min; not re-run on Hoppscotch.* Hoppscotch's JS/CSS bundles are static files, so CDN caching suits them well.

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

The policy is detached and deleted. The Gateway stays, because `enable_custom_domain` is still `true`.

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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start makes the platform read secrets; or wait a few minutes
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

1. **Inspect the workload** — controller, pods, autoscaler and disruption budget:

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Scale** by changing `min_instance_count` / `max_instance_count` and clicking **Update** — the
   module owns the workload spec and the HPA, so a manual `kubectl scale` is overridden. The HPA
   never scales below 1 replica; to free cluster capacity on a lab project, delete the deployment
   when you are done (Task 6).

3. **Update Hoppscotch** by changing `application_version` (Lab 3); Cloud Build rebuilds the thin
   image and the pods roll one at a time (`RollingUpdate`).

4. **Restart pods** to pick up a rebuilt `latest` image or a rotated secret:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

   The pods use `imagePullPolicy: Always`, so a restart pulls the current digest of the tag.

5. **Nothing server-side to back up.** User data is in each browser; tell users to export their
   collections and environments (Lab 17).

6. **Jobs:** `kubectl get jobs,cronjobs -n "$NS"` — only the ones you added.

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # the front end's web server log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="hoppscotch"` for the app only, or `severity>=ERROR` for failures. Backend connection errors appear in the **browser** console, not in these logs.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, and review **Alerting → Policies** and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

3. **Load-balancer view** — **Network services → Load balancing** shows request rate, latency and backend health for the Gateway, and Cloud Armor decisions appear in the load balancer's request logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

## Task 5 — Troubleshoot & debug [Manual]

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

- **Browser traffic goes to `api.hoppscotch.io`:** a `VITE_*` value is missing or still reads
  `$(GKE_SERVICE_URL)`, or the browser runs a cached old copy. Check the env (Task 2, step 2) and
  unregister the service worker.
- **Sign-in, teams or sync do not work; console shows a backend error:** expected — this module
  deploys the front end only (Overview).
- **Collections disappeared:** they are stored per browser and per host. A different browser,
  device, private window, cleared site data or a new hostname (Lab 19) starts empty.
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour
  for the certificate. If it persists, check `/` at the pod returns a literal 200
  (`kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`). `gcloud compute backend-services
  get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **Pending pod:** `kubectl describe pod` shows `exceeded quota` (Lab 8), `Insufficient
  cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota).
- **Image build failed:** usually an `application_version` tag that does not exist for
  `hoppscotch/hoppscotch-frontend` (Lab 3). Review **Cloud Build → History**; the workload keeps
  its previous image.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* —
  `stateful_fs_group`, `service_annotations` /
  `service_labels`, `health_check_config` / `startup_probe_config`, `container_port`,
  `network_tags`, `backup_uri`, `cloud_armor_policy_name`, the registry retention settings, and
  misspelt object keys (dropped silently).
- **Plan fails on a database feature:** expected — the guards refuse them on a `NONE` app (Labs 16–18).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, any Secret Manager secrets you added, the GCS buckets,
Kubernetes Jobs, the Gateway and static IPs, the Cloud Armor policy, and monitoring objects. Resources owned by **Services_GCP**
(the VPC, GKE cluster, shared Cloud SQL, NFS server, registry) are managed separately and are
not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Job `lab-page-manual` | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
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

### Hoppscotch-specific notes for Tasks 3–6

- **Front end only.** No backend, admin dashboard, database or Redis is deployed; sign-in, teams,
  sync and shortcodes do not work, by design.
- **No login.** The app is public through the Gateway. Use IAP (Lab 20) if only your team should
  reach it.
- **User data is in the browser,** per browser and per hostname. Nothing server-side to back up.
- **Self-referencing URLs** come from the foundation's service URL; check the `VITE_*` values
  after any change to the Gateway, domain or static IP (Lab 19).
- **Upgrades** are a rebuild (Lab 3); browsers pick them up when the service worker updates.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. Rows describing databases or Cloud SQL (`application_database_*`, `sql_instance_*`, `enable_cloudsql_volume`) have no effect on Hoppscotch, which has no database; `quota_max_*`, `binauthz_evaluation_mode`, `job_active_deadline_seconds` and `extra_service_ports` are not forwarded by this module.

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
| `display_name` | `"Hoppscotch"` | Yes | Human-readable name for the Hoppscotch deployment. Not referenced — setting this variable has no effect on deployment in this application module. |
| `description` | see `variables.tf` | Yes | Brief description of the Hoppscotch deployment. |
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
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend & Cluster | Lock the namespace down with a NetworkPolicy, tune grace period, affinity and rollout timeout, and keep the Gateway path working |
| Lab 7 — StatefulSet / PVC | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | Keep the app available during node upgrades with a PodDisruptionBudget and spread replicas across zones |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Move the shared NFS mount, prove files survive a restart, and see why NFS is also what provides Redis |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Point the app at a Redis host/port and see how setting a password changes what is injected |
| Lab 16 — Database Backend | Understand Hoppscotch's "no database" configuration and watch the plan-time guards refuse database features |
| Lab 17 — Backup & Maintenance | See why the foundation's backup has nothing to back up on Hoppscotch, and where its users' data actually is |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the app database |
| Lab 19 — Access & Networking | Put the app behind the Gateway API load balancer with a zero-config `nip.io` HTTPS certificate (or your own domain) and control its static IP |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
