---
title: "Stirling-PDF on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Stirling-PDF on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# StirlingPDF on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/StirlingPDF_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–45 minutes, most of it waiting for the first
deploy, the Gateway and its certificate; each feature lab 5–40 minutes; every lab end to end about
6–7 hours.

Stirling-PDF is a self-hosted web PDF toolkit — merge, split, convert, OCR, compress, watermark,
sign, redact and many more operations — processed on your own infrastructure. The
**Stirling-PDF on GKE Autopilot** module runs the official `stirlingtools/stirling-pdf` image
**prebuilt** (mirrored into Artifact Registry; there is no Cloud Build and no Dockerfile) as a
**Deployment** on the shared GKE Autopilot cluster, listening on port **8080**. The application is
fully stateless: there is **no Cloud SQL database** (`database_type = "NONE"`, and the module's own
validation refuses any other value), no Cloud SQL proxy sidecar, no Redis, no NFS, no application
bucket, no Secret Manager secret and no initialization job. It is published through a Gateway with
a Google-managed certificate on a `<a-b-c-d>.nip.io` hostname. It is a thin wrapper: the
Stirling-PDF-specific pieces (the image name, the port, the `/api/v1/info/status` probes and two
environment variables — `SECURITY_ENABLELOGIN` from `enable_login` and `SYSTEM_DEFAULTLOCALE` from
`default_locale`) come from the shared Stirling-PDF application configuration, and everything else
— networking, the Gateway, jobs, security and monitoring — comes from the App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not Stirling-PDF's
PDF tools. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  running one PDF operation in the web UI. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Three groups (database, backup, custom SQL) have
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
| Task 1 | 1 | Deploy Stirling-PDF with defaults, run one PDF operation, and find every resource it created | 30–45 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see, change the UI locale, turn Stirling-PDF's own login on, and pin the image version | 15–20 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the pod and its HPA ceiling, see which runtime settings this module ignores, and learn which take effect only at creation | 25 min | Yes (more pods under load) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Pass Stirling-PDF settings as environment variables, inject a Secret Manager secret, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Lock the namespace down with a NetworkPolicy, prove Stirling-PDF still serves through the Gateway, and tune shutdown and rollout timing | 20 min | No | Service mesh / multi-cluster need platform features (optional) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the workload to a StatefulSet with a per-pod disk, prove persistence with a write–restart–read, and see why a stateless PDF tool does not need it | 30 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates and HPA scale-out still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Read the PodDisruptionBudget the baseline already has, see why it allows zero evictions while one pod runs, and add zone-spread constraints | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune the `/api/v1/info/status` probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share, prove files survive a restart, and see why Stirling-PDF never writes there | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it from the pod, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Read exactly which Redis variables the module would inject, and why Stirling-PDF ignores them | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand Stirling-PDF's "no database" configuration and the plan-time guards that keep it consistent | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See why the database backup has nothing to back up here, and what is worth protecting instead | 10 min | No | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See why custom SQL scripts are refused on Stirling-PDF, which has no SQL database | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway API load balancer Stirling-PDF is published through by default, its `nip.io` certificate and health check, and add your own domain | 30 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the open PDF toolkit with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Stirling-PDF from the RAD platform, run a PDF operation through its public HTTPS
  address, and locate every resource it provisions in the cluster and the project.
- Explain why the module provisions no database, storage or secret, and which settings on the
  form therefore do nothing.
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
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Secret
  Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` on your workstation, and one small PDF file to test with.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="stirlingpdf"        # application_name (Group 3) — change if you chose another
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
export WL="deploy/$SERVICE"                # Stirling-PDF runs as a Deployment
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

What the defaults give you: one Stirling-PDF pod (1 vCPU / 2 GiB limits — the JVM plus LibreOffice
need the 2 GiB floor) behind a HorizontalPodAutoscaler that can grow to three pods
(`max_instance_count = 3`; the floor is fixed at one by the module, see Lab 4); a **Deployment**
(no persistent disk); the official image mirrored into Artifact Registry
(`container_image_source = "prebuilt"`, `application_version = "latest"`); login **off**
(`enable_login = false`, so the toolkit is open to anyone who reaches it) and the UI locale
`en-US`; no database, no Cloud SQL proxy, no NFS and no Redis (`database_type = "NONE"`,
`enable_nfs = false`, `enable_redis = false`); a Gateway with a reserved global IP, a
Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); a PodDisruptionBudget; and the foundation's backups bucket
`gcs-<service>-backups`, which stays empty because there is nothing to back up.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Stirling-PDF (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then copies
   `stirlingtools/stirling-pdf` into the shared Artifact Registry repository, creates the
   namespace, the Deployment, the HPA, the PDB and the Gateway. There is no build, no database
   setup and no init job. A first deploy into a project that already has Services_GCP typically
   takes **15–25 minutes**, most of it the Gateway; the certificate can take longer (step 4).

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a Deployment `$SERVICE` with one pod `1/1` (no proxy sidecar), an HPA with `MINPODS 1`
   and `MAXPODS 3`, a PDB `${PREFIX}-pdb`, no Jobs or CronJobs, and a Gateway `${PREFIX}-gateway`.
   *One pod `1/1 Running` with zero restarts and the HPA present were recorded in the 2026-08-12
   baseline.*

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Stirling-PDF Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/api/v1/info/status` is the path of the startup, liveness and readiness probes and
   of the Gateway health check, which needs a literal `200`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/info/status"     # 200
   curl -s "${URL}/api/v1/info/status"; echo                                # Stirling-PDF's status JSON
   ```

   *A 200 from both the Service and the Gateway was recorded in the 2026-08-12 baseline; the response body was not recorded, so compare yours rather
   than expect a particular version string.*

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:8080`, then
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/api/v1/info/status`.
   > (If the Service port differs, read it with `kubectl get svc "$SERVICE" -n "$NS"`.)

2. **Check what Stirling-PDF was told:**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in SECURITY_ENABLELOGIN SYSTEM_DEFAULTLOCALE GKE_SERVICE_URL REDIS_HOST NFS_SERVER_IP; do echo "$v=$(printenv $v)"; done'
   ```

   Expected: `SECURITY_ENABLELOGIN=false`, `SYSTEM_DEFAULTLOCALE=en-US`, `GKE_SERVICE_URL` set to
   the public URL, and `REDIS_HOST` and `NFS_SERVER_IP` empty. The foundation also injects its
   standard `DB_*` variables with empty or placeholder values even though there is no database;
   Stirling-PDF does not read them. *That behaviour of the "no database" configuration on GKE was
   verified on Homepage_GKE (2026-11-18 representative run).*

3. **Use it.** Open `$URL` in a browser. With login off there is no account to create: the tool
   grid opens straight away. Pick **Merge**, add two small PDFs, and download the result. Because
   anyone who reaches the URL can do the same, put IAP (Lab 20) or Stirling-PDF's own login
   (Lab 3) in front before you process real documents. *That a PDF operation works on this image
   was verified on the Cloud Run variant; it
   was not recorded on GKE.*

   You can drive the same engine from the command line. The endpoint below is the one exercised
   in that Cloud Run test (rotation, a PDFBox operation); the form field names are Stirling-PDF's
   API, not something this module defines, so check `$URL/swagger-ui/index.html` if your version
   differs:

   ```bash
   curl -s -o rotated.pdf -w "%{http_code}\n" -F "fileInput=@sample.pdf" -F "angle=90" \
     "${URL}/api/v1/general/rotate-pdf"                                     # 200, a PDF
   ```

4. **See what the baseline provisioned:**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"  "}{.image}{"\n"}{end}'
   # one container; its image is the Artifact Registry copy of stirlingtools/stirling-pdf, tag latest
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'     # RollingUpdate (no NFS)
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Expect one container, the `RollingUpdate` strategy (the foundation chooses `Recreate` only when
   NFS is mounted), only the backups bucket, and no application secrets. *The prebuilt-image
   path (image copied into the shared repository, running digest equal to the upstream amd64
   manifest) was verified on Homepage_GKE (2026-11-18 representative run).*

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `App_GKE Application - GKE Dashboard (…)`. Google sends a verification email to new notification addresses. The bucket checked is the foundation's (empty) backups bucket, the only bucket this module has. *Verified on `App_GKE`, Group 2; not re-run on Stirling-PDF.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/api/v1/info/status" >/dev/null; done`) to see request and CPU panels move.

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

> **Objective:** Change what operators see about the application, set Stirling-PDF's UI locale and its own login, and pin the image version — without disturbing any resource name.

**You will:** set a display name and description and find where they surface · change `default_locale` and read it back in the pod · turn `enable_login` on and see what changes · pin `application_version` and trace the new image · understand why `application_name` is fixed.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"stirlingpdf"` | **No** | Internal identifier for the application. Used in Kubernetes deployment names, Artifact Registry, and Secret Manager. (e.g., 'stirlingpdf') |
| `application_display_name` | `"Stirling-PDF"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'Stirling-PDF') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Stirling-PDF toolkit on GKE') |
| `application_version` | `"latest"` | Yes | Stirling-PDF image tag for deployment tracking. (e.g., 'latest', '0.30.0') |
| `enable_login` | `false` | Yes | Enables Stirling-PDF's built-in authentication (SECURITY_ENABLELOGIN). Defaults to false for an open instance; enable for a private deployment. |
| `default_locale` | `"en-US"` | Yes | Default UI locale for Stirling-PDF (SYSTEM_DEFAULTLOCALE). (e.g., 'en-US', 'de-DE') |

**What the two Stirling-PDF fields do.** They are the only application settings the module
itself sets. `default_locale` becomes the environment variable `SYSTEM_DEFAULTLOCALE` and
`enable_login` becomes `SECURITY_ENABLELOGIN` (`"true"`/`"false"`); both go into the pod spec, so
changing either rolls the pod. `application_display_name` and `application_description` are
labels for operators only.

#### Step 1 — Configure

```hcl
application_display_name = "Stirling-PDF (lab)"     # shows up in the dashboard title
default_locale           = "de-DE"                  # SYSTEM_DEFAULTLOCALE
application_version      = "latest"                 # leave as-is for now; see Explore further
```

#### Step 2 — Apply

**Update**. The dashboard is updated in place and the Deployment rolls one new pod (RollingUpdate:
the new pod becomes Ready before the old one stops). The startup probe allows about five minutes
for the JVM and LibreOffice to come up. ~5–8 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Stirling-PDF (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv SYSTEM_DEFAULTLOCALE  # de-DE
```

Open `$URL` in a fresh browser session: the UI now opens in German. *The dashboard title and
environment delivery were verified on `App_GKE`,
Group 3; the locale rendering is Stirling-PDF product behaviour, not tested on this module.*

#### Explore further

- **Stirling-PDF's own login.** Set `enable_login = true` and **Update**, then confirm
  `kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv SECURITY_ENABLELOGIN` prints `true` and that
  `$URL` now shows a sign-in page. Three things to know before you rely on it, all *untested on
  this module*:
  - The module sets **no initial credentials**, so the first account is whatever Stirling-PDF
    creates by itself on first start with login on — read the Stirling-PDF documentation for
    your version and change that password immediately.
  - The module mounts **no storage**. Any user accounts Stirling-PDF stores live on the pod's
    ephemeral disk, so they are lost when the pod is replaced, and each pod the HPA adds has its
    own. For a durable login, IAP (Lab 20) is the platform-level alternative.
  - The probes and the Gateway health check call `/api/v1/info/status`. If your Stirling-PDF
    version puts that path behind the login, the pod never becomes Ready and the Gateway serves
    503 — check `curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/info/status"` straight
    after the change, and set `enable_login = false` if it is not 200.
- **Pin a version.** `application_version` is the image tag. Set it to a specific Stirling-PDF
  release tag that exists on Docker Hub (for example one from the project's releases page), apply,
  and read the image back:
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'`.
  The foundation copies that tag into Artifact Registry first; there is no Cloud Build. A tag that
  does not exist fails the copy and the workload keeps its previous image. *Prebuilt image path
  verified on Homepage_GKE (2026-11-18 representative run).*

#### Watch out for

- `application_name` is the base of every name — namespace, Service, Gateway and buckets. Changing
  it creates a second deployment beside the first. It is not update-safe for that reason.
- With the default `latest`, the image you run is whatever `latest` was when it was last copied;
  pin a tag for anything you need to reproduce.
- Leaving `enable_login = false` on a public URL means anyone can use your instance to process
  documents with your CPU. Pair it with IAP (Lab 20) or Cloud Armor (Lab 21).

#### Revert

```hcl
application_display_name = "Stirling-PDF"
default_locale           = "en-US"
enable_login             = false
application_version      = "latest"
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Size the Stirling-PDF pod and its autoscaling ceiling, recognise the runtime fields this module does not honour, and learn which settings take effect only when the workload is created.

**You will:** raise the HPA ceiling and lengthen the load-balancer timeout for big documents · see that `min_instance_count` does not move the HPA floor · change the size of the pod and see it replaced · see what switching to VPA removes.
**Time:** 25 min · **Cost:** each extra pod the HPA adds is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false for infrastructure-only provisioning. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA) to automatically adjust CPU and memory requests. Recommended for GKE Autopilot to reduce cost. |
| `container_image_source` | `"prebuilt"` | **No** | Determines how the container image is sourced. Use 'prebuilt' for the official StirlingPDF image, or 'custom' to build from source. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Must be at least 1 for GKE. |
| `max_instance_count` | `3` | Yes | Maximum number of pod replicas. Acts as a cost ceiling. |
| `container_image` | `""` | Yes | Container image URI. Leave blank to use the default StirlingPDF image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/stirlingpdf:latest') |
| `container_port` | `8080` | Yes | TCP port that StirlingPDF listens on inside the container. Defaults to 8080. |
| `container_resources` | see `variables.tf` | Yes | CPU and memory resource limits for the Stirling-PDF container. Stirling-PDF runs a JVM plus LibreOffice and needs a 2Gi memory floor; raise for heavy OCR/conversion workloads. |
| `timeout_seconds` | `60` | Yes | Maximum seconds the load balancer waits for a backend pod response. Valid range: 0–3600. (e.g., 60) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' or 'h2c'. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar. StirlingPDF does not use a database — leave false. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. Not used by StirlingPDF. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |

**What is live and what is not on this module** (traced through `stirlingpdf.tf` and the
foundation):

- `max_instance_count` → the HPA's `maxReplicas`. **Live.**
- `min_instance_count` → **not live.** The wrapper overwrites the application configuration with
  `min_instance_count = 1`, and the foundation reads the HPA floor from that configuration, so the
  HPA's `minReplicas` is always 1 whatever you enter. (The plan still checks min ≤ max.)
- `container_resources` → only `cpu_limit` and `memory_limit` reach the pod; the Stirling-PDF
  configuration hands the foundation `null` requests, so `cpu_request` and `mem_request` are
  dropped and Autopilot sets requests equal to the limits. A changed limit replaces the pod.
- `container_port` → **not live.** The foundation takes the port from the application
  configuration, which fixes it at 8080.
- `container_image`, `container_image_source`, `application_version` (Group 3) → live; see Lab 3.
- `enable_cloudsql_volume` must stay `false`: with `database_type = "NONE"` the plan refuses it.

#### Step 1 — Configure

```hcl
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 300        # LB backend timeout: large OCR/conversion jobs run long
min_instance_count = 2          # try it: the HPA floor will NOT change (see Verify)
```

#### Step 2 — Apply

**Update**. The HPA and the Gateway's backend policy are updated in place. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa "$SERVICE" -n "$NS"                     # MINPODS 1  MAXPODS 5
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.timeoutSec}{"\n"}'   # 300
kubectl get pods -n "$NS" -l app="$APP"                 # still one pod at idle
```

Expected: `MAXPODS 5` but `MINPODS 1` — the `min_instance_count = 2` you entered applied green
and changed nothing. *The floor is read from the code (`StirlingPDF_GKE/stirlingpdf.tf` and
`App_GKE/modules.tf`) — code only; the HPA and timeout plumbing were verified on `App_GKE`, Group 4; not re-run on Stirling-PDF.* 

#### Explore further

- **Resize the running pod.** Set `container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }`
  and apply, then read the pod back:
  `kubectl get pods -n "$NS" -l app="$APP" -o custom-columns="NAME:.metadata.name,CPU:.spec.containers[0].resources.limits.cpu,MEM:.spec.containers[0].resources.limits.memory"`.
  The pod is replaced and shows 2 CPU / 4Gi (Autopilot can round a size up to one it allows). Set it
  back to `{ cpu_limit = "1000m", memory_limit = "2Gi" }` afterwards. *Read from the code
  (`App_GKE/container_sizes.tf`).*
- **VPA instead of HPA.** `enable_vertical_pod_autoscaling = true` removes the HPA and adds a
  VPA (`kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`; `kubectl get hpa -n "$NS"` shows **No
  resources found**). The foundation normally refuses VPA with a floor above 1, but it checks the
  floor it actually uses — fixed at 1 here — so on this module the guard never fires and a
  `min_instance_count = 2` entered alongside VPA is simply ignored. *Code only.* With VPA there is
  no scale-out, so keep the HPA unless you have a reason.
- **Trigger scale-out.** Run several large OCR jobs at once from different browser tabs and watch
  `kubectl get hpa "$SERVICE" -n "$NS" -w`; the HPA adds pods when CPU crosses its target.
  Stirling-PDF keeps no session state, so any pod can serve any request. *Not measured on this
  module.*

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a
  running deployment: green apply, no diff, no change.
- Do not go below the 2Gi memory floor; LibreOffice conversions need it.
- Do not choose `container_image_source = "custom"` although the form offers it: the
  Stirling-PDF configuration ships no Dockerfile, and the build module's precondition refuses a
  build with no Dockerfile instructions. *Code only.*

#### Revert

```hcl
max_instance_count              = 3
timeout_seconds                 = 60
min_instance_count              = 1
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Additional static environment variables injected into the Stirling-PDF container. Login (SECURITY_ENABLELOGIN) and locale (SYSTEM_DEFAULTLOCALE) are set via enable_login / default_locale; use this for any extra Stirling-PDF overrides. (e.g., &#123; SYSTEM_MAXFILESIZE = "100" }) |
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/lab"  # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
  SYSTEM_MAXFILESIZE = "100"                # a Stirling-PDF setting (the variable's own example)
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
# -> 5 / https://<a-b-c-d>.nip.io/lab / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/lab
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

A pod that is `1/1 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. Stirling-PDF ignores the `LAB_*` variables; they only demonstrate delivery. `SYSTEM_MAXFILESIZE` is read by Stirling-PDF itself — what it limits, and in which unit, is Stirling-PDF behaviour that was *not tested here*. This module creates no Secret Manager secret of its own, so the Kubernetes Secret `$PREFIX-secrets` holds only what you add. *Verified on `App_GKE`, Group 5; not re-run on Stirling-PDF.*

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `secret_rotation_period` does not rotate anything — it only schedules notifications, and this module has no secret of its own for it to apply to.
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

> **Objective:** isolate the Stirling-PDF namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the Gateway path working.

**You will:** enable network segmentation · prove Stirling-PDF still serves through the Gateway and cannot be reached from another namespace · tune the grace period and rollout timeout.
**Time:** 20 min · **Cost:** none · **Prerequisites / external setup:** Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh — both optional and not required for this lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services by creating a ServiceExport. Requires the GKE Hub MCS feature. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. StirlingPDF is stateless; use 'Deployment'. |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating the container. Valid range: 0–3600. |
| `enable_network_segmentation` | `false` | **No** | Creates Kubernetes NetworkPolicy resources to restrict inter-pod traffic. Recommended for hardened deployments. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. |
| `namespace_name` | `""` | **No** | Kubernetes namespace for the application resources. Leave empty to auto-generate. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. StirlingPDF is stateless; use 'None' for even load distribution. |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes Deployment rollout to complete. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 120     # let a long conversion finish before the pod is killed
deployment_timeout               = 2400    # the JVM + LibreOffice start is slow on a cold node
session_affinity                 = "None"  # stateless: any pod can serve any request
```

#### Step 2 — Apply

Creates one NetworkPolicy; the pod template changes (grace period), so the Deployment rolls a new
pod (RollingUpdate — the old pod keeps serving until the new one is Ready). 5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Stirling-PDF still serves through the Gateway (the policy admits Google's LB and health-check ranges)
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/info/status"                     # 200
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 120
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges, DNS, the Cloud SQL instance's private IP, the NFS server and Redis. Stirling-PDF uses none
of the last three: it processes uploads in the pod and needs no outbound connection to do so.
*Verified on `Odoo_GKE`, Group 6; not re-run on
Stirling-PDF.*

#### Explore further

- Start a throwaway pod in another namespace and try to reach Stirling-PDF directly — it should
  time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local:8080/api/v1/info/status`
  (read the Service port with `kubectl get svc "$SERVICE" -n "$NS"` if it is not 8080).
- Read the egress rules; the Cloud SQL rule is present even though Stirling-PDF has no database.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy` **is live**, despite the "Not referenced" note in its description: the
  module forwards it and the foundation uses it in place of its own inference. Left `null`, the
  foundation picks `RollingUpdate` (no NFS), which is right for a stateless app; `Recreate` would
  only add an outage to every rollout. Check it with
  `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`. *Code only.*
- `workload_type` is better left `null` (Deployment); `StatefulSet` is covered in Lab 7.
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Give each replica its own persistent block disk by switching the workload to a StatefulSet, and prove the data survives a pod replacement.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD PVC · add a headless Service · write a marker file, delete the pod, and read the marker back from the replacement.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk per replica (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Enables PVC templates in the StatefulSet. StirlingPDF is stateless — leave null. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each StatefulSet PVC. Only used when stateful_pvc_enabled is true. (e.g., '10Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Filesystem path for the per-pod PVC. Only used when stateful_pvc_enabled is true. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for StatefulSet PVCs. (e.g., 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service for the StatefulSet. Leave null to use module defaults. |
| `stateful_pod_management_policy` | `null` | Yes | Pod management policy for StatefulSet ('OrderedReady' or 'Parallel'). |
| `stateful_update_strategy` | `null` | Yes | Update strategy for StatefulSet ('RollingUpdate' or 'OnDelete'). |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave unset. |

#### Step 1 — Configure

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT /mnt/nfs — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # any non-zero GID makes the PVC group-writable for a non-root app user
```

#### Step 2 — Apply

The form warns: `workload_type` and `stateful_pvc_enabled` are not update-safe. The Deployment `$SERVICE` is **destroyed** and a StatefulSet `$SERVICE` is created, so expect a short outage. ~10 minutes. Then:

```bash
export WL="sts/$SERVICE"
```

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata   # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/info/status"   # 200, still serving
```

#### Explore further

- With NFS on (Lab 13), try `stateful_pvc_mount_path` equal to `nfs_mount_path`: the plan fails — *"A container cannot mount two volumes at one path."*
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- When the HPA scales out (Lab 4), a second pod `$SERVICE-1` starts only after `-0` is Ready (`OrderedReady`) and gets its **own** PVC `data-$SERVICE-1` — per-pod storage is not shared storage. (`min_instance_count` cannot force a second pod on this module; see Lab 4.)

**Why Stirling-PDF does not need this.** The marker proves the mechanism, not a need: Stirling-PDF processes each document in a per-request working directory and keeps nothing between requests, so the disk would sit empty and cost money. The one case where a disk could matter is `enable_login = true` (Lab 3), whose accounts Stirling-PDF stores on local disk — at a path inside the image that this guide has not verified, so mount the PVC there only after confirming it. *The StatefulSet conversion and write–restart–read were verified on `App_GKE`, Group 7; not re-run on Stirling-PDF.*

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- Switching back to a Deployment replaces the workload again: two rollouts, each with the multi-minute JVM start.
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

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "5"       # max_instance_count (3) pods x 1 vCPU + a surge pod + a Job
quota_cpu_limits      = "5"
quota_memory_requests = "10Gi"    # 3 x 2Gi + surge + headroom; binary suffix: "10Gi", never "10"
quota_memory_limits   = "10Gi"
```

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Expected: `Used` shows the single Stirling-PDF pod (no sidecar; requests equal limits, 1 CPU / 2Gi) well under `Hard`. `quota_max_pods`, `quota_max_services` and `quota_max_pvcs` are declared on this module but **not forwarded** (see the Appendix), so pod, Service and PVC counts are not capped whatever you enter. *Verified on `App_GKE`, Group 8; not re-run on Stirling-PDF.*

#### Explore further

- Set `quota_memory_requests = "8"`: the plan fails on variable validation before anything changes.
- Squeeze the quota to just above current usage (e.g. `quota_cpu_requests` equal to the used value) and do a version bump or `kubectl rollout restart "$WL" -n "$NS"`. With a RollingUpdate strategy the surge pod is refused (`kubectl get events -n "$NS" | grep -i quota` shows `exceeded quota`); this is why the lab sizes the quota at about twice the steady state.

#### Watch out for

- The quota counts **every** pod in the namespace, including your Jobs and CronJobs and additional services (Lab 11), and every pod the HPA adds. Size for the peak — `max_instance_count` pods plus a surge pod — not the steady state.
- A quota that fits exactly the running set deadlocks rolling updates.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** Understand the PodDisruptionBudget the baseline already has — and why, with this module's fixed one-pod floor, it allows no voluntary eviction — and spread replicas across zones.

**You will:** read the baseline PDB and its `ALLOWED DISRUPTIONS` · choose between keeping it and letting node upgrades move the pod · add topology spread constraints and see them on the pod spec.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates a PodDisruptionBudget to limit simultaneous pod unavailability during voluntary disruptions. |
| `pdb_min_available` | `"1"` | Yes | Minimum pods that must remain available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds TopologySpreadConstraints to distribute pods evenly across zones. Recommended for production with min_instance_count > 1. |
| `topology_spread_strict` | `false` | Yes | When true, uses 'DoNotSchedule' if spread constraint cannot be satisfied. Only used when enable_topology_spread is true. |

**What the baseline already has.** The foundation creates the PDB whenever
`enable_pod_disruption_budget = true` and `max_instance_count` is above 1 — and Stirling-PDF's
default `max_instance_count` is 3, so the baseline has `${PREFIX}-pdb` with `minAvailable: 1`.
But the HPA floor on this module is fixed at **one** pod (Lab 4), so at idle one pod runs and the
PDB allows **zero** voluntary disruptions: a node drain or an Autopilot upgrade has to wait for the
PDB (GKE gives up waiting and evicts after a bounded time) instead of moving the pod straight away.
You cannot fix this by raising `min_instance_count` here, because that field is not live.

#### Step 1 — Read the baseline, then configure

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"            # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 0 (one pod running)
```

```hcl
pdb_min_available      = "0"      # allow the single pod to be evicted for maintenance
enable_topology_spread = true     # matters once the HPA adds pods
topology_spread_strict = false    # safe with few replicas/zones
```

Setting `enable_pod_disruption_budget = false` instead removes the PDB entirely; either way you
are accepting a short gap while a node is drained, which for a stateless tool with a ~2–5 minute
start is usually the right trade.

#### Step 2 — Apply

**Update**. The PDB is updated in place and the pod template gains the spread constraints (a
rolling update). ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 0  ALLOWED DISRUPTIONS 1
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*PDB and spread constraints verified on `App_GKE`,
Group 9; not re-run on Stirling-PDF.* The zero-disruption reading at the baseline follows from the
code (`App_GKE/pdb.tf` and the fixed floor in `StirlingPDF_GKE/stirlingpdf.tf`) — *code only*.

#### Explore further

- Set `max_instance_count = 1` (Lab 4): the foundation skips the PDB altogether
  (`kubectl get pdb -n "$NS"` → **No resources found**), because a PDB over one replica is
  meaningless.
- Set `pdb_min_available = "5"` with `max_instance_count = 5`: the plan fails — a PDB requiring
  every replica would block node drains permanently.

#### Watch out for

- A PDB whose minimum equals the number of running pods blocks every drain until GKE overrides it.
  With this module that is the default state at idle.
- Spread constraints have nothing to spread while only one pod runs.

#### Revert

```hcl
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when the Stirling-PDF pod is started, alive and ready — which on GKE also drive the Gateway health check — and add synthetic and metric-based monitoring.

**You will:** learn which of the four probe fields are live · lengthen the liveness probe and read it back on the pod and in the Gateway's `HealthCheckPolicy` · create an uptime check against the `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness probe configuration. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/info/status", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe configuration. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/info/status", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Example: &#123; enabled = false, path = "/api/v1/info/status", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe passed to StirlingPDF_Common. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe passed to StirlingPDF_Common. |

**Which probe fields are live on this module.** Stirling-PDF's probes come from `startup_probe`
and `liveness_probe`: the wrapper passes both to the Stirling-PDF application configuration,
which hands them to the foundation. `liveness_probe` drives the liveness **and** readiness probes,
and the Gateway's `HealthCheckPolicy` mirrors it. `startup_probe_config` and `health_check_config`
are declared and forwarded but the foundation does not read them while the application
configuration supplies probes, so changing them applies green and changes nothing on the pod.
The Stirling-PDF configuration also defines a `readiness_probe` that the GKE foundation does not
read. The defaults:

- `startup_probe` — **HTTP** `GET /api/v1/info/status`, 20 s initial delay, 5 s timeout, every
  10 s, 30 failures allowed (about five minutes). The variable's own comment records why: on a
  cold Autopilot node the image (JVM plus LibreOffice and OCR) took two to four minutes to bind
  port 8080, and an earlier 70-second window killed it just as it finished booting.
- `liveness_probe` — **HTTP** `GET /api/v1/info/status`, 120 s initial delay, 5 s timeout, every
  30 s, 3 failures. The path returns a literal 200, which is what the Gateway health check needs.

#### Step 1 — Configure

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/v1/info/status"   # must return a literal 200
  initial_delay_seconds = 120
  timeout_seconds       = 10                      # a busy OCR pod answers slowly
  period_seconds        = 30
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/v1/info/status"
  check_interval = "300s"        # note the field name: check_interval
  timeout        = "10s"
}
alert_policies = [{
  name               = "lab-memory-limit"
  metric_type        = "kubernetes.io/container/memory/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85        # conversions near the 2Gi limit are the OOM warning sign
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

#### Step 2 — Apply

**Update**. The pod template changes (a rolling update), the `HealthCheckPolicy` is updated, and an
uptime check and an alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: httpGet /api/v1/info/status, timeoutSeconds 10, failureThreshold 5
# startup:            httpGet /api/v1/info/status, initialDelaySeconds 20, periodSeconds 10, failureThreshold 30
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/info/status

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/v1/info/status   300s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-memory-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.
*That the `/api/v1/info/status` probe yields a correct Gateway health check first time, with the
Gateway answering 200, was recorded in the 2026-08-12 baseline; the uptime check and alert policy were verified on `App_GKE`, Group 10; not re-run on Stirling-PDF.*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the pod's probes do not change — read
  them back as above. That is the inert field, demonstrated.
- Break the liveness probe on purpose (`liveness_probe.path = "/nope"`): Stirling-PDF returns a
  non-200, kubelet restarts the container every `failure_threshold × period_seconds`, and
  `kubectl get pods` shows restarts climbing — each restart costs another multi-minute JVM boot.
  Revert promptly.

#### Watch out for

- Do not shorten `startup_probe` below a few minutes; the pod is killed mid-boot on a cold node.
- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer
  Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or
  the Gateway with `enable_custom_domain = true` (the default here).
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped
  without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check
  (which needs a literal 200). Do not point `liveness_probe.path` at `/` unless you have checked it
  returns 200 at the pod.

#### Revert

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/info/status",
  initial_delay_seconds = 120, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/api/v1/info/status" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered two-job chain (Stirling-PDF has no default jobs, so there is nothing to restate) · add a CronJob that checks Stirling-PDF's status endpoint and run it on demand · add an `nginx` sibling and read the URL injected for it.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs to run before the application. StirlingPDF requires no initialisation jobs. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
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
    needs_db         = false          # there is no database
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
  name     = "lab-status"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  # in-cluster call to the app's Service; read the port with kubectl get svc if it is not 8080
  args     = ["curl -s -o /dev/null -w 'status %{http_code}\\n' http://<SERVICE>:8080/api/v1/info/status"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

Replace `<SERVICE>` with the value of `$SERVICE`.

#### Step 2 — Apply

**Update**. Two Jobs, a CronJob, a Deployment + Service for `nginx`, and a rolling update of the
app (it gains `NGINX_URL`). The apply waits ~45 s for `lab-base`. ~8 minutes.

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-status" -n "$NS"                       # SCHEDULE 0 3 * * *
kubectl create job lab-status-manual --from=cronjob/"$SERVICE"-lab-status -n "$NS"
kubectl wait --for=condition=complete job/lab-status-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-status-manual                              # status 200

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv NGINX_URL              # http://<SERVICE>-nginx:80
kubectl run lab-curl -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  curl -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE-nginx:80"    # 200
```

Stirling-PDF itself ignores `NGINX_URL`; the sibling only demonstrates the injected URL and its
reachability. *Verified on `App_GKE`, Group 11;
not re-run on Stirling-PDF.* Adding `additional_services` changes the app's pod template, so a new
Stirling-PDF pod rolls out.

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is
  re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**;
  only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a
  cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs are re-created only when their definition changes; an unchanged apply leaves completed
  Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod. With network
  segmentation on (Lab 6), in-namespace traffic is allowed, so the CronJob still reaches the app.
- Delete manual test Jobs you create (`kubectl delete job lab-status-manual -n "$NS"`); the module
  does not manage them.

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

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster. The mirrored Stirling-PDF image is admitted under `ALWAYS_ALLOW`; the digest-attestation path for prebuilt images was not exercised on any module. *Verified on `App_GKE`, Group 12; not re-run on Stirling-PDF.*

#### CI/CD walkthrough (read-only unless you have a repository)

On this module a CI/CD trigger re-tags the **prebuilt** image rather than building one (the foundation mirrors it into Artifact Registry for that purpose); a repository with your own Dockerfile only makes sense together with `container_image_source = "custom"`, which this module cannot build (Lab 4). With a repository and token you would set:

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

> **Objective:** Mount the shared NFS share into the Stirling-PDF pod, prove files on it survive a pod replacement, and see why a stateless PDF tool leaves it empty.

**You will:** turn the share on at a path of your choice · write, restart, read · see the rollout strategy switch to `Recreate` · confirm Stirling-PDF itself writes nothing there.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS). StirlingPDF is stateless and does not require NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path for NFS mount inside the container. Only used when enable_nfs is true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for inline NFS GCE VM when no existing server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

(`job_active_deadline_seconds` is declared on this module but not forwarded by
`StirlingPDF_GKE/main.tf`, so the foundation's default Job deadline applies whatever you set.)

#### Step 1 — Configure

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # any path; Stirling-PDF does not read it
nfs_volume_name = "lab-nfs-vol"
```

#### Step 2 — Apply

**Update** (warning: `enable_nfs` is not update-safe). The pod template changes and, because NFS
is now mounted, the foundation switches the Deployment to `Recreate`: the old pod stops before
the new one starts, so expect a gap of a few minutes while the JVM boots. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# Run a PDF operation in the UI, then look again: only your marker is there
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -A /srv/shared
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # REDIS empty (enable_redis = false)
```

*Verified on `App_GKE`, Group 13 — mount moved and
write–restart–read proven; not re-run on Stirling-PDF.* That Stirling-PDF writes nothing to the
share follows from its design (uploads are processed in a per-request working directory inside
the container) and from the module mounting nothing for it — *not measured on this module*.

#### Explore further

- With `enable_nfs = true` the NFS server address is also the default Redis host (Lab 15), which
  is why the module ties the two together for apps that use Redis. Stirling-PDF uses neither.

#### Watch out for

- The `Recreate` strategy that NFS brings turns every later rollout into an outage. For
  Stirling-PDF there is no reason to keep the share on.
- Lock-based stores (SQLite, LevelDB, bbolt, LMDB) misbehave on NFS; use a per-pod disk (Lab 7)
  for those.

#### Revert

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

The strategy returns to `RollingUpdate`. The marker file stays on the share
(`/share/<SERVICE>`); it is removed when the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `false` | **No** | Controls whether the module provisions GCS buckets. StirlingPDF is stateless and typically requires no persistent storage. |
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
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount writable
  # by the app's user — replace 1000 with what `id` prints in the pod (see Verify)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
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

The write must reach the **bucket**, not just succeed in the container — the last command proves it. The `id` output tells you which user the Stirling-PDF image runs as; if it is root, the uid/gid options are unnecessary but harmless. Stirling-PDF itself does not read the mount; a bucket is useful only for files you move in or out yourself. *Verified on `App_GKE`, Group 14; not re-run on Stirling-PDF.*

#### Explore further

- Remove the `uid`/`gid`/mode options and write again. On a Deployment the mount is then owned by root and a non-root process typically gets `Permission denied` — the GKE Fuse driver does not default to a writable owner for non-root users. (On a StatefulSet with `stateful_fs_group` set, the fsGroup makes it group-writable instead — that is how it worked in testing.)
- Upload a file from your shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) and list it from the pod after the stat cache expires (60 s).
- Note the backups bucket `gcs-$SERVICE-backups` (Lab 17) exists regardless of `storage_buckets`; `create_cloud_storage = true` is what lets `storage_buckets` create anything.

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

> **Objective:** Understand exactly which Redis variables the module injects, with and without a password — and why Stirling-PDF, which never reads them, should keep Redis off.

**You will:** turn Redis on against the shared NFS server's Redis · read the injected variables · set `redis_auth` and see `REDIS_URL` disappear and `REDIS_AUTH` appear as a secret.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none. Stirling-PDF does not use Redis, so this lab inspects the injected configuration only.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis for StirlingPDF rate limiting and bot detection. Recommended for public-facing deployments. When true and no redis_host is provided, defaults to 127.0.0.1 (sidecar). |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Leave blank to default to 127.0.0.1 when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if Redis does not require authentication. Treated as sensitive. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**Corrections to the descriptions above.** Stirling-PDF has no Redis-backed rate limiting or bot
detection, and nothing in the module wires Redis to it — the "rate limiting and bot detection"
wording was carried over from another module. With `enable_redis = true` and no `redis_host`, the
foundation does **not** default to `127.0.0.1` or a sidecar: it uses the shared NFS server's
address, and the plan refuses the combination unless `enable_nfs = true` or an NFS server is
discoverable in the project.

#### Step 1 — Configure

```hcl
enable_redis = true                        # default host = the NFS server (Services_GCP)
redis_port   = "6379"
```

#### Step 2 — Apply

**Update**. The pod rolls with the new environment. ~5 minutes. If the plan fails with *"When
enable_redis is true, either redis_host must be set, enable_nfs must be true, or an NFS server
must be discoverable…"*, your project has no shared NFS server — set `redis_host` to a Redis you
run, or skip this lab.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6379
# REDIS_URL   redis://10.x.x.x:6379
```

Now set `redis_auth = "lab-redis-password"` and **Update** again. Re-run the command: `REDIS_URL`
is gone and `REDIS_AUTH` is a `secretKeyRef` to `<PREFIX>-explicit-secrets`. Stirling-PDF behaves
identically throughout. *Verified on `App_GKE`,
Group 15; not re-run on Stirling-PDF.*

#### Watch out for

- Turning Redis on here buys nothing but environment variables; leave `enable_redis = false`.
- With network segmentation (Lab 6) on, the NetworkPolicy gains an egress rule to the Redis host.

#### Revert

```hcl
enable_redis = false
redis_auth   = ""
```

All `REDIS_*` variables disappear from the pod.

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand Stirling-PDF's "no database" configuration and the guards that keep it consistent.

**You will:** confirm there is no Cloud SQL database, user or proxy · see the plan refuse a database engine, rotation and the proxy · learn which fields in this group do nothing on Stirling-PDF.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database type. StirlingPDF does not use a database — this must remain 'NONE'. |
| `application_database_name` | `"stirlingpdfdb"` | Yes | Database name. Not applicable to StirlingPDF. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"stirlingpdfuser"` | Yes | Database user. Not applicable to StirlingPDF. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not used by StirlingPDF. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables PostgreSQL extensions. Not applicable to StirlingPDF. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not applicable to StirlingPDF. |
| `enable_mysql_plugins` | `false` | Yes | Enables MySQL plugins. Not applicable to StirlingPDF. |
| `mysql_plugins` | `[]` | Yes | MySQL plugins to install. Not applicable to StirlingPDF. |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of secrets. Not applicable to StirlingPDF's session key. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a secret rotation before restarting pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** `database_type = "NONE"` is the only value the form offers and the module's
own validation (`StirlingPDF_GKE/validation.tf`) refuses any other, because a database would be
provisioned and never read. With it the foundation creates no database, no user, no password
secret, no proxy sidecar and no database jobs. So `application_database_name`,
`application_database_user` and `database_password_length` change nothing; the
`postgres_extensions` and `mysql_plugins` pairs have no database to act on; the
`db_*_env_var_name` aliases have no connection to alias; and `rotation_propagation_delay_sec` is
only read by rotation. (The `enable_auto_password_rotation` description mentions a "session key";
Stirling-PDF has none — the module creates no secret at all.)

#### Step 1 — Configure

Submit, one at a time, each of these and read the plan error:

```hcl
database_type = "POSTGRES"               # refused by the module: Stirling-PDF does not use a database
```

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

```hcl
enable_cloudsql_volume = true            # Group 4 field; refused: no instance for the proxy
```

#### Step 2 — Apply

**Update**. Each fails at plan — the first with *"StirlingPDF does not use a database.
database_type must be 'NONE'…"*, the others with a message naming `database_type` `"NONE"`;
nothing changes.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl get jobs,cronjobs -n "$NS"                                                                       # no db-* jobs
```

*The guards are in the module's and the foundation's validation; the "no database" configuration
on GKE was verified on Homepage_GKE (2026-11-18 representative run). The Stirling-PDF baseline
(2026-08-12) recorded Group 16 as not applicable and a `1/1`
pod.*

#### Watch out for

- Do not try to work around the guard: Stirling-PDF has nowhere to use a database.

#### Revert

```hcl
database_type                 = "NONE"
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see why the foundation's database backup has nothing to back up on Stirling-PDF, and what is worth protecting instead.

**You will:** confirm there is no export CronJob · see that `backup_retention_days` has
nothing to act on · see the plan refuse an import. **Time:** 10 min · **Cost:** none ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for backup jobs. StirlingPDF is stateless; this applies only if backups are configured. |
| `backup_retention_days` | `7` | Yes | Days to retain backup files in the GCS backup bucket. |
| `enable_backup_import` | `false` | **No** | Triggers a one-time import job during deployment. Not applicable to StirlingPDF. |
| `backup_source` | `"gcs"` | Yes | Backup source type. Not applicable to StirlingPDF. |
| `backup_format` | `"sql"` | Yes | Backup file format. Not applicable to StirlingPDF. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What applies here.** The export CronJob, its schedule and the import all work on a Cloud SQL
database or, for a site without one, on a disk of its own, the shared disk or its buckets. With
`database_type = "NONE"` the foundation finds no instance and creates no `db-export` or
`files-export` CronJob, so `backup_schedule` changes nothing — and because `NONE` is the only option
the form offers, it never can on this module. The backups bucket `gcs-$SERVICE-backups` is still
created, and `backup_retention_days` has nothing to act on: it is not a bucket lifecycle rule but
the age after which a backup job removes its own archives, and this site has no backup job.
`enable_backup_import = true` is refused at plan time; `backup_source`, `backup_file` and
`backup_format` are only read by an import. `backup_uri` (an appendix field) is inert.

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # no effect here: this site has no backup job
```

#### Step 2 — Apply

**Update**. This site has no backup job, so the value has nothing to act on; the workload is not
touched. ~2 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjobs -n "$NS"                                                        # no …-db-export, no …-files-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Now submit `enable_backup_import = true` and read the plan error: *"enable_backup_import = true, but
this site has no database, no disk of its own, no shared disk and no bucket of its own: there is
nothing to restore into."* Nothing is changed. *The guard and its message are read from the
foundation's code (`App_GKE/validation.tf`, rule 6); not run on Stirling-PDF.*

**What to protect instead.** Stirling-PDF keeps no data: documents are processed per request and
returned. What you would want to reproduce is the **configuration** — this deployment's settings
(kept by the platform) and, if you pinned one, the `application_version`. If you turned on
`enable_login` (Lab 3), its accounts live on the pod's ephemeral disk and are not backed up by
anything.

#### Watch out for

- The backups bucket is deleted with the deployment, and on this module it holds nothing unless
  you put something there.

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
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket. Not applicable to StirlingPDF (no database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket for SQL scripts. Not applicable to StirlingPDF. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix for SQL scripts in the GCS bucket. Not applicable to StirlingPDF. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root database user. Not applicable to StirlingPDF. |

Custom SQL scripts run against the app's Cloud SQL database. Stirling-PDF has none.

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

The deployment's last operation shows the plan failure, and Stirling-PDF still serves
(`curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/info/status"` → 200). *The guard is in the
foundation's validation; the baseline round recorded Group 18 as not applicable by design
(2026-08-12).*

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Understand the Gateway API global load balancer Stirling-PDF is published through by default — its `nip.io` certificate, health check and static IP — and move it to your own domain.

**You will:** read back the Gateway the baseline already created · see its health check mirror Stirling-PDF's liveness probe · add your own domain · learn what renaming the static IP does.
**Time:** 30 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods for VPC firewall rule targeting. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress for custom domain routing. Required for custom SSL termination. |
| `application_domains` | `[]` | **No** | Custom domain names for the application Ingress. Only used when enable_custom_domain is true. (e.g., ['search.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisions a global static external IP for the load balancer. Recommended for stable DNS mapping. |
| `static_ip_name` | `""` | **No** | Name for the static IP address resource. Leave empty to auto-generate. |

The descriptions say "Ingress"; on this foundation `enable_custom_domain` activates a Gateway API
Gateway, not an Ingress.

#### Step 1 — Configure

The baseline already has the Gateway on (`enable_custom_domain = true`, `application_domains = []`,
`reserve_static_ip = true`), so start with Step 3 to read it back. To add your own domain:

```hcl
enable_custom_domain = true
application_domains  = ["pdf.example.com"]   # your domain
reserve_static_ip    = true
```

#### Step 2 — Apply

**Update**. A Certificate Manager certificate for your domain is added to the Gateway's
certificate map; the Gateway IP does not change. After the apply, create an `A` record for the
domain pointing at the Gateway IP (`$GW_IP`) and browse the new host once DNS resolves.
Stirling-PDF builds no absolute links from a configured public URL in this module, so it serves
whichever host you use.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/info/status

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/info/status"   # 200
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports
`PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during
that window. *The Gateway answering 200, with a health check derived correctly from the
`/api/v1/info/status` probe, was recorded in the 2026-08-12 baseline; custom domains and static-IP renaming are verified on
`App_GKE` (Group 19).*

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` shows `ClusterIP`
  with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as
  `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. `NodePort` is not converted
  and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Turn the Gateway off** (`enable_custom_domain = false`): the Gateway, certificate and global IP
  are deleted, a regional `$SERVICE-lb-ip` is reserved, and the Service becomes an L4
  `LoadBalancer` on plain HTTP. Read the new address with `kubectl get svc "$SERVICE" -n "$NS"`.
  Turn it back on afterwards. *Code only on Stirling-PDF.*
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway
  — new IP, new `nip.io` host, new certificate. Verify with
  `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes: the foundation merges
  the value into a local that nothing reads.

#### Watch out for

- Switching the Gateway on or off changes the public address: on, the regional LB IP is released;
  off, a new regional IP is reserved. Update DNS records and bookmarks accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no
  certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the
  Gateway IP.
- Large uploads: the load balancer's backend timeout is `timeout_seconds` (Lab 4, default 60 s);
  a long OCR job through the Gateway needs it raised.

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
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy to require Google identity authentication before accessing StirlingPDF. Recommended for internal deployments. |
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

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach the Stirling-PDF tool grid (or its own sign-in page, if you turned `enable_login` on in Lab 3 — IAP is then a second gate). A user not on the list sees an IAP access-denied page. For an open PDF toolkit IAP is the simplest way to keep strangers from using it. *The plan-time guards were verified on `App_GKE` (Group 20) and the 302 to Google sign-in on `Odoo_GKE` (Group 20); not re-run on Stirling-PDF.*

#### Explore further

- The Gateway health check is not affected by IAP: `kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS"` is unchanged, and the pod stays Ready.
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

**Update** (warning: `enable_cloud_armor` is not update-safe). The Gateway is already active on the baseline, so the policy is simply attached to its backend service. ~10 minutes, plus certificate time.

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

*Verified on `Odoo_GKE`, Group 21 — XSS/SQLi 403 after ~7 min; not re-run on Stirling-PDF.* Cloud Armor inspects request lines and headers; it does not scan the PDF files you upload.

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/info/status"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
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

The policy is detached and deleted; the Gateway stays, because `enable_custom_domain = true` keeps it.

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

kubectl rollout restart "$WL" -n "$NS"  # generates API activity (image pull, Secret sync); or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

If you also requested VPC-SC, the apply log contains a warning when the perimeter is skipped, and the platform's outputs report `vpc_sc_enabled = false` with no perimeter name — the module states what happened rather than what you asked for. Where it is created: `gcloud access-context-manager perimeters list --policy=<policy-id>` and dry-run violations under `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Explore further

- In **IAM & Admin → Audit Logs**, see the per-service checkboxes the module set.
- With a perimeter in dry-run, review a day of violation logs before ever setting `vpc_sc_dry_run = false`.

#### Watch out for

- Audit configs are **project-wide**: they affect logging (and cost) for every service in the project, and another app that also manages them can overwrite or remove them.
- Enforcing VPC-SC without reviewing dry-run logs can break image pulls and Secret Manager reads at once.

*Verified on `App_GKE`, Group 22; not re-run on Stirling-PDF.*

#### Revert

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — controller, pods, autoscaler and disruption budget:

   ```bash
   kubectl get deploy,pods,hpa,pdb -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory; watch memory during OCR/conversion
   ```

2. **Scale** by changing `max_instance_count` and clicking **Update** on the deployment details
   page — the module owns the workload spec and the HPA, so scaling is a configuration change, not
   a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The floor
   is fixed at one pod on this module (Lab 4), so the app cannot be parked by configuration; to
   free cluster capacity on a lab project, delete the deployment when you are done (Task 6).
   Stirling-PDF is stateless, so scaling out needs no session affinity.

3. **Update the application version** by changing `application_version` via **Update**; the new
   tag is copied into Artifact Registry and the Deployment rolls (RollingUpdate — the old pod
   serves until the new one is Ready). There is no schema and no migration step.

4. **Restart pods** to pick up a re-copied `latest` image or a changed secret:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
   ```

5. **Gate access.** The default instance is open to anyone who reaches the URL. Put IAP in front
   (Lab 20), turn on Stirling-PDF's own login (Lab 3, with its caveats), and/or attach Cloud Armor
   (Lab 21) to throttle abuse.

6. **Tune for large documents** by raising the memory limit and
   `timeout_seconds` (Lab 4), and cap uploads through `environment_variables` (Lab 5).

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Stirling-PDF's Spring Boot log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="stirlingpdf"` (your `application_name`) for the app only,
   or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → App_GKE
   Application - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation,
   plus your Lab 10 alert) and **Uptime checks** (Lab 10). Memory close to the 2 GiB limit during
   conversions is the signal to redeploy with more memory. The **Kubernetes Engine → Workloads**
   page shows CPU, memory and restart counts per pod.

3. **Load-balancer view** — **Network services → Load balancing** shows request rate, latency and
   backend health for the Gateway, and Cloud Armor decisions appear in the load balancer's request
   logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques, plus the failure modes observed when the foundation was tested group by group
on a live project.

- **The apply succeeded but there is no workload (no namespace, no pods).** The module discovers
  the cluster and reads its status by impersonating `resource_creator_identity`; if that
  impersonation is denied, the status read fails. The module now **fails the plan** with
  *"Cluster '…' was discovered … but its status could not be read"* and the exact
  `gcloud … --impersonate-service-account` command to reproduce it. Fix the impersonation grant.
- **Pod not Ready / restarting during start-up:** the image bundles a JVM, LibreOffice and OCR and
  can take two to four minutes to bind port 8080 on a cold Autopilot node. The startup probe
  allows about five minutes; do not shorten it.

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports
  `OOMKilled`).
- **`OOMKilled` during a conversion:** the 2 GiB limit is the floor for LibreOffice; heavy OCR may
  need 4 GiB. Raise `container_resources` (Lab 4); the pod is replaced with the new size.
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour
  for the certificate. If it persists, test the health path at the pod — the Gateway health check
  needs a literal `200` on `/api/v1/info/status`. If you turned on `enable_login` (Lab 3), check
  that path is still public. `gcloud compute backend-services get-health` showing `EMPTY` is
  uninformative; trust the HTTP response through the LB.
- **Large uploads fail through the Gateway but work through a port-forward:** raise
  `timeout_seconds` (Lab 4).
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8),
  `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU
  quota — scale down other apps).
- **Image copy failed:** a pinned `application_version` that does not exist on Docker Hub fails
  the mirror step; the workload keeps its previous image. Check the tag and the deployment log.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* —
  `min_instance_count` and `container_port` (not live on this module), `health_check_config` /
  `startup_probe_config` (not read), `network_tags`,
  `cloud_armor_policy_name`, the database and backup fields, the registry retention settings
  (inert on a foundation), and misspelt object keys (dropped silently).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload and namespace, the HPA and PDB, the backups bucket, any Jobs you added, the Gateway and its static IP and certificate, the Cloud Armor policy, and monitoring objects. Stirling-PDF has no database or application secret to remove. Resources owned by **Services_GCP** (the VPC, GKE cluster, NFS server, shared registry) are managed separately and are not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Job `lab-status-manual` | Removed with the namespace; delete earlier with `kubectl delete job lab-status-manual -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little |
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

A static IP can take 20–30 minutes to be released after its load balancer is deleted; if a delete
fails on an address still in use, wait and retry.

---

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
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `resource_creator_identity` | see `variables.tf` | Yes | Creator SA email used for IAM bindings. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target cluster. Not referenced — setting this variable has no effect on deployment in this application module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Binary Authorization enforcement mode. Not referenced — setting this variable has no effect on deployment in this application module. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | Path to the directory containing scripts. Defaults to the module's built-in scripts directory when blank. Not referenced — setting this variable has no effect on deployment in this application module. |
| `ingress_settings` | `"all"` | Yes | Ingress settings. Not referenced in GKE — setting this variable has no effect on deployment in this application module. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | VPC egress setting. Not referenced in GKE — setting this variable has no effect on deployment in this application module. |
| `display_name` | `"Stirling-PDF"` | Yes | Human-readable name for the Stirling-PDF deployment. Not referenced — setting this variable has no effect on deployment in this application module. |
| `description` | see `variables.tf` | Yes | Brief description of the Stirling-PDF deployment. |
| `network_name` | `""` | Yes | Name of the VPC network to use. Leave empty to auto-discover. Not referenced — setting this variable has no effect on deployment in this application module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR for the inline GKE subnet when a VPC exists but no GKE cluster is present. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pods` | `""` | Yes | Maximum pods allowed in the namespace. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_services` | `""` | Yes | Maximum Kubernetes Services allowed in the namespace. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pvcs` | `""` | Yes | Maximum PVCs allowed in the namespace. Not referenced — setting this variable has no effect on deployment in this application module. |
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
| Lab 3 — Application Identity | Rename what operators see, change the UI locale, turn Stirling-PDF's own login on, and pin the image version |
| Lab 4 — Runtime & Scaling | Size the pod and its HPA ceiling, see which runtime settings this module ignores, and learn which take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Pass Stirling-PDF settings as environment variables, inject a Secret Manager secret, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend & Cluster | Lock the namespace down with a NetworkPolicy, prove Stirling-PDF still serves through the Gateway, and tune shutdown and rollout timing |
| Lab 7 — StatefulSet / PVC | Convert the workload to a StatefulSet with a per-pod disk, prove persistence with a write–restart–read, and see why a stateless PDF tool does not need it |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates and HPA scale-out still work |
| Lab 9 — Reliability | Read the PodDisruptionBudget the baseline already has, see why it allows zero evictions while one pod runs, and add zone-spread constraints |
| Lab 10 — Observability | Tune the `/api/v1/info/status` probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share, prove files survive a restart, and see why Stirling-PDF never writes there |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it from the pod, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Read exactly which Redis variables the module would inject, and why Stirling-PDF ignores them |
| Lab 16 — Database Backend | Understand Stirling-PDF's "no database" configuration and the plan-time guards that keep it consistent |
| Lab 17 — Backup & Maintenance | See why the database backup has nothing to back up here, and what is worth protecting instead |
| Lab 18 — Custom SQL Scripts | See why custom SQL scripts are refused on Stirling-PDF, which has no SQL database |
| Lab 19 — Access & Networking | Read back the Gateway API load balancer Stirling-PDF is published through by default, its `nip.io` certificate and health check, and add your own domain |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the open PDF toolkit with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
