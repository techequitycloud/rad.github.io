---
title: "PhotoPrism on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy PhotoPrism on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# PhotoPrism on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/PhotoPrism_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–60 minutes, most of it waiting for the first
deploy and the Gateway certificate; each feature lab 10–40 minutes; every lab end to end about
8–9 hours.

PhotoPrism is a self-hosted, AI-assisted photo library: it indexes the photos and videos you
import, generates thumbnails, and lets you browse, search and share them from a web UI. The
**PhotoPrism on GKE Autopilot** module deploys it as a single-replica **StatefulSet** on the
shared GKE Autopilot cluster, listening on port 2342, with a Gateway and a Google-managed
certificate on a `nip.io` hostname in front. It has **no Cloud SQL database**: the shared
PhotoPrism configuration sets `PHOTOPRISM_DATABASE_DRIVER = sqlite`, so the library index is an
embedded SQLite file. Every piece of state lives under `/photoprism` — the index and cache in
`/photoprism/storage`, your photos in `/photoprism/originals`, the import folder in
`/photoprism/import` — and on GKE that path is a per-pod **block persistent disk**
(`stateful_pvc_enabled = true`, 20 GiB, `fsGroup` 3000). The Cloud Run variant has to put the
same SQLite file on a GCS Fuse bucket; the shared configuration's own comment says GCS Fuse
cannot back SQLite safely, which is why the GKE variant defaults to a block disk.

It is a thin wrapper. The PhotoPrism-specific pieces come from the shared PhotoPrism application
configuration: a one-line Dockerfile built `FROM photoprism/photoprism`, pinned to the tag
`261223` when `application_version` is `latest`; the port, the environment above and the probes
on `/api/v1/status`; and one generated secret, the initial admin password, delivered as
`PHOTOPRISM_ADMIN_PASSWORD` with the user name from `admin_username` (`PHOTOPRISM_ADMIN_USER`,
default `admin`). It creates no initialization job, no Cloud SQL and no Redis (the wrapper
passes `enable_redis = false`). Everything else — networking, identity, security and
monitoring — comes from the App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not PhotoPrism's
indexing, face recognition or sharing features. It is many labs in one: everyone deploys and
verifies a baseline, then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in with the generated admin password and a check that the library is on the
  persistent disk. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Several groups (13, 15–18) configure things this
  app does not use — NFS, Redis, a SQL database; those labs show what the module does instead.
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
| Task 1 | 1 | Deploy PhotoPrism with defaults, sign in with the generated admin password, and find every resource it created | 40–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see, set PhotoPrism's public site URL, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the pod, see which runtime settings take effect only at creation, and see why this app stays at one replica | 25 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Shape the Service, the grace period and the StatefulSet rollout, and lock the namespace down with a NetworkPolicy without breaking the app | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Inspect the StatefulSet and its persistent disk, and **prove** PhotoPrism's data survives a pod replacement | 25 min | No (the disk is part of the baseline) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota, and see which quota values this module actually applies | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica stateful app gets no PodDisruptionBudget, and what a second replica would really do | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share next to the persistent disk, and prove PhotoPrism never writes to it | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Confirm the module switches Redis off for this app, and that the remaining Redis setting changes nothing | 10 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Confirm from the running pod that PhotoPrism has no Cloud SQL database, and which database settings reach nothing | 15 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See the scheduled files backup that runs in place of a database export, and stream an archive of PhotoPrism's persistent disk into the backup bucket yourself | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See what enabling custom SQL scripts does when there is no database to run them against | 10 min | No | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the Gateway, `nip.io` HTTPS certificate and static IP the baseline already runs behind, then move it to your own domain or switch it off | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy PhotoPrism on GKE Autopilot from the RAD platform, reach it over HTTPS through the Gateway,
  and locate every resource the module provisions — including the persistent disk that holds its
  data.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the live Kubernetes or Google Cloud object back.
- Explain why this app runs as a one-replica StatefulSet, and prove its library survives a pod
  replacement.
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
- **Project Owner** (or equivalent) IAM on the project. `kubectl` needs at least **Kubernetes
  Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="photoprism"     # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # the baseline workload is a StatefulSet
export POD="$SERVICE-0"                    # its single pod
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Two more variables come from the running deployment and are set in Task 1: `HOST` (the public
HTTPS hostname) and `URL`.

## How to change settings in the feature labs

- **The Update flow.** Open the deployment from the **Deployments** page, click **Update**, tick **Enable advanced mode** so every group is shown, change only the settings the lab names, then submit. The platform re-plans and applies the module against the same deployment. The HCL snippets in each lab show the values to enter; each line maps to one form field with the same name.
- **Update-safe vs not.** Each lab's settings table has an **Update-safe** column taken from the module's own metadata. A field flagged update-safe can be changed on a running deployment. A field **without** the flag shows a warning before you change it, because the change may destroy or replace a resource (a bucket, the workload, an IP address). When the deployment is set to **Enforce Update Safe**, unflagged fields are read-only — that is the platform protecting a production deployment, not a bug. In a lab project, read the warning, understand what will be replaced, then proceed.
- **Some fields are hidden in RAD-managed projects.** A few settings (VPC-SC, service mesh, `protect_sensitive_environment_variables`) are removed from the form when the project is RAD-managed and are reverted server-side on update. They are still documented below; run those parts in a bring-your-own project.
- **Plan-time validation is part of the lesson.** If a combination is invalid, the update fails at **plan** with an error naming the variables, and nothing is changed. Several labs deliberately show you one.
- **One lab at a time.** Apply one lab, verify it, then **Revert** (or keep it if a later lab says it builds on it). Mixing labs makes it hard to tell which change caused what.
- **Verify by reading back the deployed resource.** Every Verify step reads the live object — `kubectl get … -o jsonpath`, `gcloud … describe`, an env var inside the pod, a `curl` of the endpoint, or a write–restart–read for storage. When the foundation this module calls was tested group by group, several settings applied green while changing nothing (they are called out in each lab's *Watch out for*). A green apply is not proof.

---

## Task 1 — Deploy the baseline [Automated]

The baseline is the module's defaults. Group 1 (`project_id`, `tenant_id`, `region`) is the only
group you must set, so it is covered here rather than in its own lab.

What the defaults give you: one PhotoPrism pod (1 vCPU / 2 GiB limits) in a **StatefulSet** —
`stateful_pvc_enabled = true` with no `workload_type` resolves to a StatefulSet — with a 20 GiB
`standard-rwo` persistent disk mounted at `/photoprism` and `fsGroup` 3000; `min_instance_count =
max_instance_count = 1`; a Gateway with a reserved global IP, a Google-managed certificate and a
`<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); buckets
`gcs-<service>-storage` (created, but **not** mounted while the persistent disk is on) and
`gcs-<service>-backups` (which the foundation creates for every deployment); and the admin-password
secret `secret-<tenant prefix>-photoprism-admin-password` in Secret Manager, synced into the
namespace. There is no Cloud SQL database, no Redis and no NFS mount.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **PhotoPrism (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. If a PhotoPrism deployment already runs on the same tenant in this project — including the Cloud Run variant, which shares the tenant's names — set `tenant_id` to something distinct and update `TENANT` in your shell variables. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the image
   with Cloud Build (`FROM photoprism/photoprism`), creates the admin-password secret, the
   namespace, the buckets, the StatefulSet with its persistent-disk claim, and the Gateway. There
   are no initialization jobs; PhotoPrism creates and migrates its SQLite index on first start. A
   first deploy takes roughly **25–40 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources are
   > registered. The platform's create pipeline runs a second, Kubernetes-aware apply
   > automatically; expect two apply phases in the log.

   > The baseline run hit the provider's StatefulSet error *"Missing Resource Identity After
   > Update"* once. It is a known Terraform provider bug, not a PhotoPrism one: the pod was already
   > healthy, and an Update after tainting the StatefulSet completed (Task 5).

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a StatefulSet `$SERVICE` with pod `$SERVICE-0` Ready, a PVC `data-$SERVICE-0` `Bound`,
   no PodDisruptionBudget (the module skips it when `max_instance_count` is 1), no Jobs, the
   CronJob `$SERVICE-files-export` (Lab 17), and a Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Service is created as `ClusterIP`
   even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP (Lab 20) or
   Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/api/v1/status` is the path of the startup and liveness probes and therefore of
   the Gateway health check, which needs a literal `200`. `/` itself redirects:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/status"               # expect: 200
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "${URL}/"          # expect: 307 -> …/library/login
   ```

   The 307 on `/` through both the Service and the Gateway is what the test record shows; it is PhotoPrism's own redirect to
   its login page, and it is why the probes do not use `/`.

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 2342:80`, then open
   > `http://localhost:2342/`.

2. **First run.** Read the generated admin password, then sign in:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~${PREFIX}-photoprism-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Open `$URL` in a browser and sign in as **`admin`** (the value of `admin_username`) with that
   password. PhotoPrism uses `PHOTOPRISM_ADMIN_PASSWORD` as the initial password of that account;
   if you change it inside PhotoPrism afterwards, the secret no longer matches it.

3. **Find the library on the persistent disk.** Upload a photo (**Library → Upload**), wait for it
   to be indexed, then:

   ```bash
   kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'df -h /photoprism; ls /photoprism /photoprism/storage'
   ```

   Expected: `/photoprism` is its own block device (about 20G, not `overlay`), holding `storage`
   (the SQLite index, cache and thumbnails) and `originals` (your upload). The test record
   does not quote this listing; the PVC mount is Foundation code verified on
   Odoo_GKE.

4. **What the app was told:**

   ```bash
   kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c \
     'env | grep -E "^PHOTOPRISM_" | grep -v PASSWORD; echo "PHOTOPRISM_ADMIN_PASSWORD set: $([ -n "$PHOTOPRISM_ADMIN_PASSWORD" ] && echo yes)"'
   ```

   Expected: `PHOTOPRISM_DATABASE_DRIVER=sqlite`; the storage, originals and import paths under
   `/photoprism`; `PHOTOPRISM_HTTP_PORT=2342`; `PHOTOPRISM_ADMIN_USER=admin`;
   `PHOTOPRISM_AUTH_MODE=password`; `PHOTOPRISM_SITE_URL` empty (Lab 3 sets it); and the
   password present. The password reaches the pod from Secret Manager through the namespace's
   synced Kubernetes Secret.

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

Expected: both labels present on all three (the workload is the StatefulSet `$WL`); a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `App_GKE Application - GKE Dashboard (…)`. Google sends a verification email to new notification addresses. Verified on App_GKE (Group 2 is Foundation code this module calls unchanged).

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

**You will:** set a display name and description and find where they surface · set PhotoPrism's public URL and read it back · understand why `application_name` is fixed · see what `application_version` does on a custom build.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"photoprism"` | **No** | Application name used in resource naming. Must start with a letter and contain only lowercase letters, numbers, and hyphens (1-20 characters). (e.g., "photoprism") |
| `application_version` | `"latest"` | Yes | PhotoPrism Docker image version tag. Use 'latest' for the most recent stable release, or pin to a specific version for reproducible deployments. (e.g., 'latest', 'v1.9.0') |
| `admin_username` | `"admin"` | Yes | Username for the initial PhotoPrism admin account (PHOTOPRISM_ADMIN_USER). The admin password is generated and stored in Secret Manager, then injected as the PHOTOPRISM_ADMIN_PASSWORD secret env var. |
| `site_url` | `""` | Yes | Public site URL for PhotoPrism (PHOTOPRISM_SITE_URL), e.g. 'https://photos.example.com/'. Leave empty to let PhotoPrism default to the request host. |
| `description` | see `variables.tf` | Yes | Brief description of the PhotoPrism deployment's purpose. Populates the GKE workload description and platform documentation. (e.g., 'PhotoPrism photo management') |
| `application_display_name` | `"PhotoPrism"` | Yes | Human-readable application name for display purposes. (e.g., "PhotoPrism") |

#### Step 1 — Configure

```hcl
application_display_name = "PhotoPrism (lab)"                  # shows up in the dashboard title
description              = "Lab deployment"                     # this module's own description variable
site_url                 = "<your URL>/"                         # PHOTOPRISM_SITE_URL; note the trailing slash
```

#### Step 2 — Apply

**Update**. The dashboard is updated in place, and `site_url` changes the pod's environment, so
the StatefulSet replaces `$POD` (a few minutes of downtime while PhotoPrism reopens its index).

What this module's own settings in the group do, read from the code:

- `description` is passed by the shared configuration to the foundation as the application
  description. The foundation's `application_description` (Appendix) is not read by this wrapper.
- `site_url` becomes `PHOTOPRISM_SITE_URL`, which PhotoPrism uses for absolute links (shared
  links, for example). It is empty by default; the shared configuration's comment says PhotoPrism
  then falls back to the request host. That was not measured for this guide, so set the URL you
  actually serve on — the `nip.io` URL from Task 1, or your own domain (Lab 19).
- `admin_username` becomes `PHOTOPRISM_ADMIN_USER`, the account the generated password belongs to.
  Set it before the first deploy if you want another name; how PhotoPrism treats a change on an
  already-initialised library was not tested here.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "PhotoPrism (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
kubectl exec -n "$NS" "$POD" -c "$APP" -- printenv PHOTOPRISM_SITE_URL   # your URL
```

Dashboard and naming behaviour is Foundation code verified on
App_GKE; the `site_url` mapping is read from this module's
code.

#### Explore further

- **Version bump:** set `application_version = "261223"` (an exact upstream tag; `latest` is translated to `261223` for the build through the build argument `PHOTOPRISM_VERSION`, so this builds the same release under an honest tag). Watch **Cloud Build → History** for a new build, then confirm the new tag: `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. The pods use `imagePullPolicy: Always` for custom images, so a rebuilt image under a reused tag is still pulled.

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. If the build fails the workload keeps the previous image.
- The baseline is a one-replica StatefulSet, so a version rollout replaces `$POD`: the old pod stops before the new one starts and the app is briefly unavailable. The library stays on the disk, and a newer release migrates the SQLite index on start-up.
- The `application_version` description's example `'v1.9.0'` is not the form of a PhotoPrism tag (they are date-based, `YYMMDD`); use an upstream tag such as `261223`.

#### Revert

```hcl
application_display_name = "PhotoPrism"
description              = "<the default from variables.tf>"
application_version      = "latest"     # only if you bumped it; triggers another build
site_url                 = ""           # or keep your URL
```

---


---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Size the PhotoPrism pod, learn which runtime settings take effect only when the
> workload is created, and see why this app stays at one replica.

**You will:** change CPU/memory and the load-balancer timeout and read back what actually changed ·
see the plan refuse VPA with a minimum above 1 · understand what a second replica would do to the
data.
**Time:** 25 min · **Cost:** the larger pod is billed for its size until you revert ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created without deploying the actual GKE workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. VPA automatically optimizes resource requests. (e.g., false) |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas to keep running at all times. For PhotoPrism, set to at least 1 to avoid cold starts during index loading. Must be less than or equal to max_instance_count. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed to run concurrently. For PhotoPrism without distributed mode, 1 is typical. Must be greater than or equal to min_instance_count. (e.g., 1, 3) |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). Maximum time a request can take. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod. PhotoPrism does not use Cloud SQL — this should remain false unless you are running a custom sidecar alongside PhotoPrism. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the PhotoPrism container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Cloud SQL Auth Proxy image tag. Not applicable — PhotoPrism has no Cloud SQL database. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to the PhotoPrism container. (e.g., '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit allocated to the PhotoPrism container. PhotoPrism loads vector indexes into memory; size this based on your collections. Upstream disables TensorFlow/RAW conversion below ~1Gi and recommends 4Gi+ for indexing large libraries — 2Gi is the minimum that keeps core indexing features (face recognition, RAW support) enabled; raise toward 4Gi for large collections. (e.g., '2Gi', '4Gi') |

`cpu_limit` and `memory_limit` are this module's own variables: the shared configuration turns
them into the container's resources (the foundation's `container_resources` in the Appendix is
not read by this wrapper). `min_instance_count` and `max_instance_count` also travel through the
shared configuration. `enable_image_mirroring` copies the upstream image from Docker Hub into
Artifact Registry, which is what protects the build from Docker Hub rate limits.
`enable_cloudsql_volume` and `cloud_sql_proxy_version` have nothing to connect to: PhotoPrism has
no Cloud SQL database.

#### Step 1 — Configure

```hcl
cpu_limit       = "2000m"     # the pod is replaced with this size (see Verify)
memory_limit    = "4Gi"       # upstream's guidance for indexing larger libraries
timeout_seconds = 600         # Gateway backend timeout: long uploads
```

#### Step 2 — Apply

**Update**. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod "$POD" -n "$NS" -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
kubectl get hpa -n "$NS"
```

Expected: the resource columns show the sizes you set (Autopilot can round a size up to one it allows): the pod is replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`).*

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` with
  `min_instance_count = 2`. The update fails at plan because VPA removes the HorizontalPodAutoscaler
  and the minimum would be silently ignored. With `min_instance_count = 1` it applies and
  `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`.
- **Why not two replicas?** A StatefulSet gives each replica its **own** disk. A second pod
  `$SERVICE-1` would get an empty `data-$SERVICE-1` and start a second, independent, empty
  library, and the Service would send each visitor to either one. Read this; do not run it.
  Unlike the Cloud Run variant, this module has **no** plan check that stops
  `max_instance_count` above 1, and the field's description even offers `3` as an example.

#### Watch out for

- `cpu_limit`, `memory_limit`, `service_annotations` and `service_labels` reach a **new**
  workload, not a running one: green apply, no diff, no change.
- `enable_cloudsql_volume = true` has nothing to connect to: there is no Cloud SQL database.
- Keep `max_instance_count = 1` (see *Explore further*). Nothing on this module enforces it.
- `memory_limit` matters for PhotoPrism: the field's description notes that upstream switches off
  TensorFlow and RAW conversion with too little memory; 2Gi is the module's floor.

#### Revert

```hcl
cpu_limit                       = "1000m"
memory_limit                    = "2Gi"
timeout_seconds                 = 300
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
| `environment_variables` | `{}` | Yes | Static environment variables for the PhotoPrism container as key-value pairs. (e.g., &#123; PHOTOPRISM_LOG_LEVEL = "info" }) |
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
  LAB_PUBLIC_URL = "$(GKE_SERVICE_URL)"     # sentinel replaced with the public URL
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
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
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'printenv LAB_PUBLIC_URL LAB_GROUP LAB_API_KEY LAB_API_TOKEN'
# -> https://<a-b-c-d>.nip.io / 5 / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^(LAB_|PHOTOPRISM_ADMIN_PASSWORD)"
# LAB_GROUP      5
# LAB_PUBLIC_URL https://<a-b-c-d>.nip.io
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)
# PHOTOPRISM_ADMIN_PASSWORD  <PREFIX>-secrets   (the module's own admin-password secret)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe lab-gke-api-key --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `Running` with every container Ready is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. Verified on App_GKE. The `$(GKE_SERVICE_URL)` sentinel is resolved for main-container variables. The one app-specific line is `PHOTOPRISM_ADMIN_PASSWORD`, which reaches the pod through the same synced Secret as your own `LAB_API_KEY`.

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `kubectl rollout restart` of the StatefulSet replaces `$POD`; the data on its disk is kept.
- `secret_rotation_period` does not rotate anything — it only schedules notifications.
- `environment_variables` are applied after the module's own, so a `PHOTOPRISM_*` key you set here
  replaces the module's value (for example `PHOTOPRISM_DATABASE_DRIVER`). Use the module's own
  variables (`site_url`, `admin_username`) for the settings it already manages.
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

> **Objective:** Shape how the workload is exposed inside the cluster and how it rolls out, and
> isolate the namespace with a NetworkPolicy without cutting off what PhotoPrism needs.

**You will:** switch session affinity and the grace period · read the StatefulSet's update strategy ·
enable network segmentation and prove the app still serves.
**Time:** 30 min · **Cost:** none · **Prerequisites / external setup:** service mesh requires Cloud
Service Mesh on the cluster and is not available in RAD-managed projects; the `prereq_*` CIDRs only
apply to an inline cluster.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. PhotoPrism is a public-facing photo-management web UI (not a database workload) — use 'LoadBalancer' for external access, 'ClusterIP' for internal-only, or 'NodePort'. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Use 'StatefulSet' (recommended for PhotoPrism) for stable pod identity and orderly restarts, or 'Deployment' for stateless operation with GCS-backed storage. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating. Increase to allow PhotoPrism to flush in-flight writes. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation. (e.g., false) |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment. Leave empty to auto-generate from application_name and tenant_id. (e.g., 'photoprism-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. (e.g., 'None' or 'ClientIP') |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target GKE cluster. (e.g., 'primary') Not shown in the form: this setting has no effect; the platform finds the cluster by itself. |
| `prereq_subnet_cidr_override` | `""` | **No** | Override for the inline VPC primary subnet CIDR. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Override for the inline GKE pod secondary range CIDR. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Override for the inline GKE service secondary range CIDR. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

Read from the code: `deployment_strategy` **is** forwarded to the foundation (its description
says otherwise), but it shapes a **Deployment**; the baseline is a StatefulSet, whose rollout is
governed by `stateful_update_strategy` (Lab 7). The foundation's `extra_service_ports` is declared
by this module but not forwarded (Appendix), so the Service keeps its single port.

#### Step 1 — Configure

```hcl
session_affinity                 = "ClientIP"   # one client sticks to one pod
termination_grace_period_seconds = 45
enable_network_segmentation      = true
```

#### Step 2 — Apply

**Update**. The Service is updated in place, a NetworkPolicy is created, and the pod template
change replaces `$POD`. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# one port -> 2342, ClientIP
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.updateStrategy.type}{"\n"}'   # 45 and the StatefulSet strategy
kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p'

curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/status"       # still 200 through the Gateway
```

The NetworkPolicy allows the load-balancer and health-check ranges, client traffic on the
container port, DNS, and outbound **TCP 443 to any address**; port 80 is allowed only to the
metadata server. Verified on App_GKE (segmentation is Foundation code).

**What that means for PhotoPrism, read from the policy rather than measured:** browsing,
uploading and indexing are all inside the pod and keep working. Anything PhotoPrism fetches from
the internet must be on `https://`; an outbound service on another port is blocked. Which outbound
features your library uses was not measured for this guide.

#### Explore further

- `service_type = "ClusterIP"` is what the Service already is while the Gateway is on (Task 1,
  step 4); setting it explicitly changes nothing until you switch the Gateway off (Lab 19).
- `namespace_name = "lab-shared"` (on a fresh deployment) places the app in a namespace you name;
  `NS` and `SERVICE` then differ.

#### Watch out for

- Enable segmentation only after mapping the app's real traffic (see above).
- `configure_service_mesh = true` in a RAD-managed project fails at apply with
  `RESOURCE_USAGE_RESTRICTION_VIOLATED`.
- `workload_type = "Deployment"` with the persistent disk on fails the plan; switching the
  workload type replaces it.

#### Revert

```hcl
session_affinity                 = "None"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Understand the StatefulSet and per-pod disk the baseline already runs on, and
> prove PhotoPrism's data survives a pod replacement.

**You will:** read the StatefulSet, its claim and the mount · do a write–restart–read with the
app's own data · learn which disk settings can and cannot change later.
**Time:** 25 min · **Cost:** none beyond the baseline's 20 GiB disk · **Prerequisites / external
setup:** Task 2 done (a photo uploaded).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Enable a block Persistent Volume Claim (StatefulSet) for PhotoPrism. REQUIRED for PhotoPrism on GKE: its SQLite database and media index cannot be safely backed by GCS FUSE (gcsfuse corrupts them). When true without an explicit workload_type, automatically resolves to 'StatefulSet'; the wrapper also sets enable_gcs_storage_volume = false to avoid a double-mount. (e.g., true) |
| `stateful_pvc_size` | `"20Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Size the PVC to hold all PhotoPrism collections plus overhead. (e.g., '20Gi', '50Gi') |
| `stateful_pvc_mount_path` | `"/photoprism"` | **No** | Filesystem path inside the PhotoPrism container where the per-pod block PVC is mounted. Must be PhotoPrism's data dir so both /photoprism/storage (SQLite + cache) and /photoprism/originals persist. (e.g., '/photoprism') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for the StatefulSet PVCs. 'standard-rwo' (Balanced PD) is the default for GKE Autopilot. Use 'premium-rwo' for higher IOPS. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. (e.g., true) |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created and deleted. 'OrderedReady' is required for safe PhotoPrism restarts. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Use 'RollingUpdate' for zero-downtime updates. (e.g., 'RollingUpdate' or 'OnDelete') |
| `stateful_fs_group` | `3000` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. PhotoPrism runs as UID 1000/GID 2000; fsGroup 3000 (PhotoPrism Helm chart default) ensures the PVC is group-writable. Set to 0 to leave fsGroup unset. (e.g., 3000) |

**These are the baseline.** `stateful_pvc_enabled = true` with `workload_type = null` resolves to
a StatefulSet, and the shared configuration turns off the GCS Fuse mount of the `storage` bucket
whenever the disk is on, so the two never claim `/photoprism` together. The `stateful_fs_group`
description's statement about the image's UID/GID is the module's own text and was not measured for
this guide; the value 3000 is the group the pod is given so the disk is group-writable.

#### Step 1 — Configure

Nothing to change for the main exercise. Optionally add:

```hcl
stateful_headless_service = true    # a stable DNS name per pod
```

#### Step 2 — Apply

**Update** only if you set the headless Service (~3 minutes); otherwise go straight to Verify.

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi standard-rwo
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'df -h /photoprism; ls -la /photoprism'
kubectl get pod "$POD" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 3000

# Persistence: note your originals, replace the pod, read them back
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'find /photoprism/originals -type f | head; du -sh /photoprism/storage'
kubectl delete pod "$POD" -n "$NS"
kubectl wait --for=condition=Ready pod/"$POD" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'find /photoprism/originals -type f | head; du -sh /photoprism/storage'
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/status"     # still serving
```

Expected: `/photoprism` is a block device (`/dev/…`, about 20G, not `overlay`); the same files
under `originals` and a similar `storage` size after the replacement; signing in again shows your
photo in the library without re-indexing. The test record does not include a write–restart–read on this
module; the per-pod disk surviving a pod replacement is Foundation behaviour verified on
Odoo_GKE. Run it yourself — it is the only proof for your
deployment.

#### Explore further

- Try `stateful_pvc_mount_path = "/mnt/nfs"` together with `enable_nfs = true`: the plan fails —
  a container cannot mount two volumes at one path.
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails.
- Change `stateful_pvc_storage_class` to `"rad-hdd-rwo"` (HDD) and apply: nothing happens to the
  existing disk. The class applies only to **new** claims; the 20 GiB `standard-rwo` disk counts
  against the project's `SSD_TOTAL_GB` quota for as long as it exists.

#### Watch out for

- **Do not move `stateful_pvc_mount_path` away from `/photoprism`.** The disk would mount where
  PhotoPrism never writes, and the library would land on the pod's ephemeral layer, gone at the next restart.
- **Do not set `stateful_pvc_enabled = false`** on a running deployment. The StatefulSet is
  replaced by a Deployment, the disk is no longer mounted, and the shared configuration mounts
  the `storage` bucket at `/photoprism` with GCS Fuse instead — a different, empty library.
- `stateful_fs_group` is create-time only on a StatefulSet.
- Scaling to zero or deleting the StatefulSet **keeps** the claim and its disk.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). The change has usually landed: run **Update** again unchanged.

#### Revert

```hcl
stateful_headless_service = null
stateful_pvc_storage_class = "standard-rwo"
```

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, and learn
> which quota values this module actually applies.

**You will:** create a ResourceQuota · read its limits and live usage · see that the quota sizes
on the Appendix cannot be changed from this module.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |

Only the switch is on the form. The seven `quota_*` sizes are declared in the Appendix as
**not referenced**, and `main.tf` indeed forwards only `enable_resource_quota`, so the quota is
created with the foundation's own default sizes.

#### Step 1 — Configure

```hcl
enable_resource_quota = true
```

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; the pod is unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota -n "$NS"
```

Expected, read from the foundation's defaults: `requests.cpu` 4, `limits.cpu` 4,
`requests.memory` 4Gi, `limits.memory` 8Gi, `pods` 20, `services` 10,
`persistentvolumeclaims` 5, with `Used` showing the single PhotoPrism pod and its claim well inside
each. ResourceQuota creation is verified on App_GKE.

#### Explore further

- Set `quota_cpu_requests = "1"` in the Appendix and apply: the quota still reads 4. This is the
  inert-variable pattern — a value the form accepts that never reaches the cluster.

#### Watch out for

- The quota counts **every** pod in the namespace, including Jobs and CronJobs you add in Lab 11
  and `additional_services`. The fixed defaults leave plenty of room for this one-pod app.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** Understand what a PodDisruptionBudget can and cannot do for a one-replica
> stateful app.

**You will:** confirm no PDB exists at one replica · read the settings that would create one ·
understand why raising the replica count is not the way to make this app highly available.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1') |
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit pod unavailability during voluntary disruptions. |

The module skips the PDB whenever `max_instance_count` is 1, because a budget of one available
pod out of one would block every node drain. Topology spread (`enable_topology_spread`) is
declared in the Appendix but not forwarded, so it has no effect here.

#### Step 1 — Configure

Nothing to apply. Read the live state:

#### Step 2 — Apply

No update.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                          # No resources found
kubectl get pod "$POD" -n "$NS" -o wide           # one pod, one node
```

The PDB skip rule and the PDB itself are Foundation code, verified on App_GKE.

#### Explore further

- During a GKE node upgrade the single pod is evicted and recreated on another node; the disk
  follows it (it is detached and re-attached in the same zone). Expect a short outage, not data
  loss. That is the reliability model for this app.

#### Watch out for

- Raising `max_instance_count` to 2 to "get a PDB" also creates a second pod with its own empty
  disk (Lab 4) — a second, independent, empty PhotoPrism library, not a standby.

#### Revert

Nothing to revert.

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when the PhotoPrism pod is started, alive and ready
> (which also drive the Gateway health check), and add synthetic and metric-based monitoring.

**You will:** set probe timings and see them on the live pod · create an uptime check against the
`nip.io` host · add a custom alert policy · prove which probe variables are live.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:**
Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe. Uses GET /api/v1/status. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/status", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe. PhotoPrism exposes GET /api/v1/status. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/status", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability. Example: &#123; enabled = true, path = "/api/v1/status", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. PhotoPrism exposes /api/v1/status once fully ready to serve requests. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/status", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Uses GET /api/v1/status (returns 200 when the server is healthy). Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/status", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Which probe variables are live, read from the code:** `startup_probe` and `liveness_probe` are
this module's own variables and are passed through the shared configuration; the foundation
builds the pod's startup, liveness **and readiness** probes from them, and its HealthCheckPolicy
— the Gateway's health check — mirrors `liveness_probe`. `startup_probe_config` and
`health_check_config` are **not read** on this path, although they are forwarded and
`health_check_config`'s description calls itself the liveness probe.

The defaults probe `GET /api/v1/status`: startup after 15 s, every 10 s, 10 failures allowed
(about two minutes); liveness every 30 s. The Cloud Run variant allows 60 startup failures
because its SQLite index sits on GCS Fuse; here it is on a block disk, and the test record
shows the pod Ready with zero restarts on the 10-failure budget.

#### Step 1 — Configure

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/status"
  initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 8, failure_threshold = 15
}
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/status"        # must return a literal 200 for the Gateway
  initial_delay_seconds = 30, timeout_seconds = 6, period_seconds = 20, failure_threshold = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/v1/status"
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

**Update**. The pod template changes (`$POD` is replaced), an uptime check and an alert policy are
created. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get pod "$POD" -n "$NS" -o jsonpath='{.spec.containers[0].livenessProbe}{"\n"}{.spec.containers[0].readinessProbe}{"\n"}{.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: periodSeconds 20, failureThreshold 5; startup: periodSeconds 8, failureThreshold 15
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/status

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Probe, health-check-policy, uptime-check and alert wiring are verified on App_GKE. That
`/api/v1/status` is the probe path, and that the Gateway served traffic with it, is from the
test record.

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the pod's probes and the
  HealthCheckPolicy do not change — the proof that this variable is inert here. Revert it.
- Break `liveness_probe` on purpose (`path = "/nope"`): the app returns 404, kubelet restarts the
  container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts
  climbing. Revert promptly.

#### Watch out for

- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check,
  which needs a literal 200. PhotoPrism's `/` answers **307** (a redirect to `/library/login`, per
the test record), so never probe `/`; keep `/api/v1/status`.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped
  without an error.
- A healthy `/api/v1/status` proves PhotoPrism's server answers, not that the library is intact —
  the read-back in Lab 7 is that check.

#### Revert

```hcl
startup_probe       = { enabled = true, type = "HTTP", path = "/api/v1/status", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }
liveness_probe      = { enabled = true, type = "HTTP", path = "/api/v1/status", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/api/v1/status" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling
> service that PhotoPrism can reach by an injected URL.

**You will:** add an ordered chain of initialization Jobs · add a CronJob and run it on demand · add
an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. PhotoPrism requires no default initialization; only provide jobs for custom data loading or migration tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy alongside PhotoPrism (e.g., for collection snapshots or maintenance tasks). |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside PhotoPrism (e.g., sidecars, helper services). Removing an entry that has a persistent_volume deletes that disk with its data. |

This module supplies **no** initialization jobs of its own (PhotoPrism creates and migrates its
SQLite index itself on start-up), so whatever you list is the whole set — there is no `db-init`
to restate. Jobs and CronJobs cannot mount the app's persistent disk: it is
`ReadWriteOnce` and already mounted by `$POD`.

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
  name     = "lab-cron"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["curl -s -o /dev/null -w 'app answered %{http_code}' http://<service>.<namespace>.svc.cluster.local/api/v1/status"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

Put your `$SERVICE` and `$NS` values into the CronJob's URL: it then checks the app from inside
the cluster every night.

#### Step 2 — Apply

**Update**. New Jobs, a CronJob, a Deployment + Service for `nginx`, and a replacement of `$POD`
(it gains `NGINX_URL`). The apply waits ~45 s for `lab-base`. ~8 minutes.

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # app answered 200

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'echo $NGINX_URL'        # http://<SERVICE>-nginx:80
kubectl run lab-curl -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.11.1 -- \
  curl -s -o /dev/null -w "%{http_code}\n" "http://$SERVICE-nginx:80/"     # 200
```

The PhotoPrism image's own tooling was not inspected for this guide, so the call to the sibling is
made from a throwaway `curl` pod in the same namespace rather than from inside `$POD`.

Job ordering, CronJobs and `additional_services` are Foundation code, verified on App_GKE.

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is
  re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**;
  only `execute_on_apply = true` makes Terraform wait for **completion**.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs are re-created only when their definition changes; an unchanged apply leaves completed
  Jobs alone.
- The foundation's `job_active_deadline_seconds` is declared by this module but not forwarded, so
  the foundation's own default budget applies.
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

The enforcement mode is not on this module's form: `binauthz_evaluation_mode` is declared in the
Appendix but not forwarded, so the foundation's default, `ALWAYS_ALLOW` (every image runs),
applies.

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

- A stricter policy (`REQUIRE_ATTESTATION`) is set in `Services_GCP`, not here. It counts for the whole project and refuses every image that has not been signed by each attestor in the policy, rollbacks included. Verified on App_GKE (Binary Authorization read-back); the GitHub and Cloud Deploy paths need external setup and are *code only* for this module.
- Under Cloud Deploy each stage is a separate workload with its own disk, so photos uploaded in `dev` do not appear in `prod`.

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

> **Objective:** Mount the tenant's shared NFS share next to the persistent disk, and prove
> PhotoPrism does not use it.

**You will:** turn NFS on at the default path · read both mounts · confirm the share stays empty
while the app works · turn it off again.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** the
`Services_GCP` NFS server running.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod as a shared persistent volume. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

PhotoPrism's state lives on the per-pod disk at `/photoprism` (Lab 7). Nothing in the app writes to
`nfs_mount_path`, and the module switches Redis off, so — unlike apps where the NFS server also
provides Redis — turning NFS on here buys nothing but an empty mount. That is why `enable_nfs`
now defaults to `false` (changed 2026-09-21; the baseline ran with it `true`). An empty
`nfs_instance_name` auto-discovers the `Services_GCP` NFS server; `nfs_instance_base_name` names
a VM the foundation would create only in a standalone deployment.

#### Step 1 — Configure

```hcl
enable_nfs     = true
nfs_mount_path = "/mnt/nfs"       # the default; must differ from /photoprism
```

#### Step 2 — Apply

**Update**. The pod template changes and `$POD` is replaced. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod "$POD" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /photoprism data, /mnt/nfs nfs-data-volume
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'df -h /photoprism /mnt/nfs; ls -la /mnt/nfs'
```

Use the app for a few minutes, then list `/mnt/nfs` again: it stays empty while `/photoprism` keeps
changing. NFS mounting and discovery are Foundation code, verified on Odoo_GKE.

#### Watch out for

- **Never point `nfs_mount_path` at `/photoprism`.** The plan refuses two volumes at one path; and
  even with the disk off, a library on NFS has no benefit over the disk.
- `network_tags` (Lab 19) are documented as required for NFS; they are computed and not read by
  the foundation, so do not rely on them.

#### Revert

```hcl
enable_nfs     = false
nfs_mount_path = "/mnt/nfs"
```

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an extra bucket, mount it into the PhotoPrism pod with the GCS Fuse CSI
> driver, write to it, and encrypt the module's buckets with a customer-managed key.

**You will:** create an `exports` bucket · mount it at `/mnt/exports` with ownership options taken
from the running process · write a file from the pod and find it in the bucket · enable CMEK.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites /
external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create in addition to the PhotoPrism storage bucket. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. The PhotoPrism storage bucket is automatically added; use this for additional volumes. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption of container images in Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Maximum number of recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically delete untagged container images from Artifact Registry. (e.g., true)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

How storage works on this module, read from the code: the `storage` bucket
(`gcs-$SERVICE-storage`) is always created, but its GCS Fuse mount at `/photoprism` is switched off
while the persistent disk is on, so on the baseline the module contributes **no** GCS mounts and a
`gcs_volumes` list adds to nothing. The `gcs_volumes` description's claim that the storage bucket
is "automatically added" is not true here. `storage_buckets` entries are added to the module's
own, matched by `name_suffix`.

#### Step 1 — Configure

First find the user the app runs as; the GKE Fuse driver does not default to a writable owner for
a non-root process:

```bash
kubectl exec -n "$NS" "$POD" -c "$APP" -- id        # use these uid/gid values below
```

```hcl
storage_buckets = [{
  name_suffix = "exports"              # -> gs://gcs-<SERVICE>-exports
}]
gcs_volumes = [{
  name       = "exports"               # matches name_suffix, so bucket_name is derived
  mount_path = "/mnt/exports"          # never /photoprism
  readonly   = false
  # mount_options REPLACES the defaults, so restate them
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket
and possibly a KMS key are created, and `$POD` is replaced with the Fuse sidecar. ~8 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-exports" \
  --format="yaml(default_kms_key,iamConfiguration.publicAccessPrevention)"
kubectl get pod "$POD" -n "$NS" -o jsonpath='{.spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'echo hello-gcs > /mnt/exports/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-exports/probe.txt"                            # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves
it. GCS Fuse mounts, mount options and CMEK are Foundation code, verified on App_GKE.

#### Explore further

- Copy an archive of the index into the bucket from the pod (`tar czf /mnt/exports/photoprism-storage-$(date +%F).tgz -C /photoprism storage`) — a manual backup path that Lab 17 does without a mount. Archive `originals` separately; it is the bulk of the data.

#### Watch out for

- **Never mount a bucket at or under `/photoprism`** — the plan refuses a GCS path equal to the PVC
  path, and the library must stay on the disk.
- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an
  entry deletes the bucket **with its contents**.
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a
  Services_GCP foundation, whose shared registry owns its own policy.

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-exports and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** Confirm that the module turns Redis off for PhotoPrism, and that the one Redis
> setting left on the form changes nothing.

**You will:** read the pod's environment for Redis variables · set `redis_auth` and see that
nothing changes.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `redis_auth` | `""` | Yes | Redis authentication password. Not applicable to PhotoPrism. Forwarded to foundation module for compatibility. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

Read from the code: this module's `main.tf` hard-sets `enable_redis = false` for the foundation,
and the foundation injects `REDIS_HOST`, `REDIS_PORT`, `REDIS_URL` or `REDIS_AUTH` only when
`enable_redis` is true. So `redis_auth` is forwarded but has nothing to act on, and `enable_redis`,
`redis_host` and `redis_port` in the Appendix are inert. PhotoPrism does not use Redis.

#### Step 1 — Configure

```hcl
redis_auth = "lab-redis-password"
```

#### Step 2 — Apply

**Update**. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep REDIS || echo "no REDIS_* variables"
kubectl get secret -n "$NS" -o name | xargs -I{} kubectl get {} -n "$NS" -o jsonpath='{.data}' 2>/dev/null | grep -c REDIS_AUTH
```

Expected: `no REDIS_* variables`, and no `REDIS_AUTH` in any Secret. This is *code only* on this
module — read it back rather than trusting this sentence.

#### Revert

```hcl
redis_auth = ""
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** Confirm from the running pod that PhotoPrism has no Cloud SQL database, and know
> which database settings reach nothing.

**You will:** read the pod's containers and environment · set a database alias and see what
appears.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — PhotoPrism has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_mysql_plugins` | `false` | Yes | Enable MySQL plugins. Not referenced — PhotoPrism has no SQL database. (e.g., false) |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not referenced — PhotoPrism has no SQL database. |
| `enable_auto_password_rotation` | `false` | Yes | Enable automated database password rotation. Not applicable — PhotoPrism has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation event. Not applicable — PhotoPrism has no SQL database. |
| `db_password_env_var_name` | `""` | Yes | Additional env var to expose the database password. Not applicable — PhotoPrism has no SQL database. |
| `db_name` | `"photoprismdb"` | Yes | Not referenced — PhotoPrism has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"photoprismuser"` | Yes | Not referenced — PhotoPrism has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

Read from the code: the shared configuration fixes the database engine to `NONE`, which is what
the foundation uses to look for a Cloud SQL instance; with `NONE` it finds none, so no database,
user, password secret, proxy sidecar or rotation job is created. `db_name` and `db_user` are
forwarded as the foundation's `application_database_name`/`_user`, which never name anything even
on a database-backed app. The `db_*_env_var_name` aliases are forwarded and would copy the
database connection values into extra variable names — of which there are none here.

#### Step 1 — Configure

```hcl
db_host_env_var_name = "LAB_DB_HOST"
```

#### Step 2 — Apply

**Update**. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod "$POD" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # only $APP (no cloud-sql-proxy)
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'echo "DB_HOST=[$DB_HOST] LAB_DB_HOST=[$LAB_DB_HOST]"'
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"     # no database password secret
```

Expected: a single app container, empty database variables, and no database secret.
Verified on Homepage_GKE (2026-11-18 representative run) for the database-less path.

#### Watch out for

- `enable_auto_password_rotation` and `database_password_length` have no password to act on.
  Unlike the Cloud Run variant, this module does not forward `database_type`, so the
  foundation's plan-time guards that refuse database features on a `NONE` app do not fire here
  (Labs 17–18). Leave the rotation switch off.

#### Revert

```hcl
db_host_env_var_name = ""
```

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** See the scheduled files backup that the foundation runs for PhotoPrism in place of a
> database backup, and stream an archive of the app's persistent disk into the backup bucket yourself.

**You will:** find the `files-export` CronJob · set how long its archives are kept · stream an
archive of `/photoprism` into the backup bucket and read it back.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:**
none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated backups (e.g., '0 2 * * *' for daily at 2am). Leave empty to disable. |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Enable automatic import of a backup during deployment. (e.g., false) |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"tar"` | Yes | Backup file format. (e.g., 'tar') |
| `backup_file` | `"backup.tar"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

What these do here, read from the code:

- PhotoPrism has no Cloud SQL database, so the foundation creates no `db-export` CronJob. In its
  place it creates the CronJob `$SERVICE-files-export`, on `backup_schedule`. Each run takes a
  snapshot of the disk behind `/photoprism` (`data-$SERVICE-0`) while PhotoPrism runs, makes a
  temporary disk from it and starts the job `$SERVICE-files-archive`, which reads that disk
  read-only; the job, the temporary disk and the snapshot are removed afterwards. The result is
  `backups/backup-<time>.tar.gz` in `gcs-$SERVICE-backups`: every file of the disk as it was at that
  moment (`nfs_files/`) and, for every SQLite database, a copy that was opened and checked
  (`sqlite_copies/`). The archive holds the whole disk, `originals` included, so it is as large as
  your library; with `backup_schedule = ""` there is no scheduled backup. The site's buckets are
  copied into the same bucket (`files/storage/`).
- `backup_retention_days` is applied by that job, not by a bucket lifecycle rule: after a new
  archive is complete it removes its archives in `backups/` older than that many days and always
  keeps the newest three. The copy of the buckets in `files/` is never pruned.
- `enable_backup_import = true` restores such an archive into a **new** site: deploy the new site
  with `deploy_application = false`, copy the archive (and the folder `files/`) into its backups
  bucket, then update with `deploy_application = true`, `enable_backup_import = true` and
  `backup_file = "backups/backup-<time>.tar.gz"`. The pod then gets a first step `files-import` that
  runs before PhotoPrism starts, never unpacks over files and does its work once. Do not turn it on
  for a site that is in use: the step stops with an error on a disk that already holds files, and
  the pod does not start. It reads from the backups bucket only (`backup_source = "gcs"`);
  `backup_format` is not read by it, and `backup_uri` is declared on this module's form but never
  passed to the foundation.

*Read from the foundation's code (the [App_GKE guide](../modules/App_GKE.md), Group 17, describes
it); not run on PhotoPrism.*

#### Step 1 — Configure

```hcl
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. The backup job's retention setting is updated. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjob -n "$NS"                                                        # $SERVICE-files-export (no …-db-export)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Back up the app's data: stream a tar of /photoprism from the pod into the backup bucket
kubectl exec -n "$NS" "$POD" -c "$APP" -- tar czf - -C /photoprism . \
  | gcloud storage cp - "gs://gcs-$SERVICE-backups/photoprism-$(date -u +%Y%m%d-%H%M).tgz"
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

#### Explore further

- Restore by reversing the stream into a quiet pod, then replace the pod so the app re-reads its
  files. Try it on a throwaway deployment first:

  ```bash
  gcloud storage cat "gs://gcs-$SERVICE-backups/<archive>.tgz" \
    | kubectl exec -i -n "$NS" "$POD" -c "$APP" -- tar xzf - -C /photoprism
  kubectl delete pod "$POD" -n "$NS"
  ```

#### Watch out for

- A tar taken while PhotoPrism is indexing can catch the SQLite index mid-write. Take it when no
  upload or import is running, or scale the StatefulSet to 0 first
  (`kubectl scale "$WL" -n "$NS" --replicas=0`) and back up from a pod that mounts the claim — the
  simplest consistent copy is with the app stopped.
- The archive includes `originals`, so it is as large as your library.
- The backup bucket is deleted with the deployment (`force_destroy`). Copy archives you want to
  keep somewhere else.

#### Revert

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** See what enabling custom SQL scripts does on an app with no database to run them
> against.

**You will:** stage a bucket · enable the scripts · read back what was and was not created.
**Time:** 10 min · **Cost:** negligible · **Prerequisites / external setup:** a GCS bucket you
create (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. Not applicable to PhotoPrism (no SQL database). (e.g., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts. Not applicable to PhotoPrism. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. Not applicable to PhotoPrism. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user. Not applicable to PhotoPrism. (e.g., false) |

#### Step 1 — Configure

```bash
export SQL_BUCKET="<your-bucket>"            # globally unique, e.g. $PROJECT-lab-sql
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
```

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<your-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Step 2 — Apply

**Update**. On the Cloud Run variant this is refused at plan; here it is not, because this
module does not forward `database_type` to the foundation's guard (Lab 17). ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS" | grep custom-sql || echo "no custom SQL job"
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)"
```

Expected, read from the code: no custom-SQL Job, because it requires a discovered Cloud SQL
instance; but the read grant on your bucket for the workload's service account **is** created,
because that grant is not gated on a database. *Code only* on this module — the read-back is
the evidence. The job itself is verified on App_GKE, which has a database.

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Then delete the staged bucket: `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Serve the app over HTTPS through the Gateway API global load balancer — with a zero-config `nip.io` certificate or your own domain — and control its static IP.

**You will:** activate the Gateway with `enable_custom_domain = true` and no domain · watch the managed certificate become ACTIVE and browse `https://<a-b-c-d>.nip.io` · see the Gateway health check mirror your liveness probe · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes. The 'nfsserver' tag is required when enable_nfs is true. (e.g., ['allow-ingress', 'nfsserver']) Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Enable custom domain configuration via Kubernetes Gateway API with SSL certificates. (e.g., false) |
| `application_domains` | `[]` | **No** | List of custom domains for the application (e.g., ['photoprism.example.com']). |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP. Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate. |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only relevant when enable_cloud_deploy is true. (e.g., 'dev') |

#### Step 1 — Configure

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**These are PhotoPrism's defaults: the baseline already runs behind the Gateway** (Task 1, step 4), so applying them changes nothing. Use this lab to inspect the Gateway, then either move it to your own domain (`application_domains = ["photos.example.com"]`, and after the apply an `A` record pointing at the Gateway IP) or, under *Explore further*, switch it off.

#### Step 2 — Apply

**Update** (warning: `enable_custom_domain` is not update-safe). Expect a global IP `$SERVICE-gateway-ip`, a Gateway `$PREFIX-gateway`, an HTTPRoute `$PREFIX-route`, a `HealthCheckPolicy`, a `GCPBackendPolicy`, and Certificate Manager objects `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. The regional `$SERVICE-lb-ip` is **released** (the Gateway now owns the stable address). ~10 minutes, then up to an hour for the certificate.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/status

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/status"     # 200
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. The Gateway, certificate and HealthCheckPolicy are Foundation code, verified on App_GKE.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Switch the Gateway off** with `enable_custom_domain = false`: the Service becomes a real `LoadBalancer` with its own IP and `GKE_SERVICE_URL` follows the new address on the next pod start. `site_url` (Lab 3) does **not** follow: it is a fixed string, so update it to the new address yourself.
- With the Gateway active, add `uptime_check_config = { enabled = true, path = "/api/v1/status" }` (Lab 10): the check probes `https://<a-b-c-d>.nip.io`.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags): the value is computed and never read.

#### Watch out for

- Switching the Gateway on or off changes the public address: on, the regional LB IP is released; off, a new regional IP is reserved. Update DNS records and bookmarks accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.
- After moving to your own domain, set `site_url = "https://photos.example.com/"` (Lab 3) so the
  links PhotoPrism builds use it.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

This is the baseline. If you switched the Gateway off, switching it back on creates a new global IP, `nip.io` host and certificate: re-run Task 1, step 4 to refresh `HOST` and `URL`. Remove any DNS record you created.

---


---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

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

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/` in a browser signed in as an authorised user: after Google sign-in you reach PhotoPrism's own login page. A user not on the list sees an IAP access-denied page. Verified on App_GKE (IAP on the Gateway backend is Foundation code).

PhotoPrism already has its own password login (`PHOTOPRISM_AUTH_MODE = password`), so with IAP a user signs in twice: once with Google, then as a PhotoPrism user. IAP keeps the login page and the API off the open internet; it does not replace PhotoPrism's accounts. PhotoPrism's share links also sit behind IAP, so recipients outside the authorised list cannot open them.

#### Explore further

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

`curl` to `https://$HOST/api/v1/status` returns 200 again. Delete the OAuth client in the Console if you no longer need it.

---


---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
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

**Update** (warning: `enable_cloud_armor` is not update-safe). If the Gateway was not already active (Lab 19 reverted), it is created now with a `nip.io` certificate, and the regional LB IP is released. ~10 minutes, plus certificate time.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/api/v1/status"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

The baseline already has the Gateway, so turning Cloud Armor on only attaches the policy; the
address does not change. Verified on App_GKE (WAF rules and backend attachment are Foundation code).

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/status"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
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

The policy is detached and deleted. The Gateway stays, because `enable_custom_domain = true` is the baseline.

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

gcloud storage cat "gs://gcs-$SERVICE-backups/" >/dev/null 2>&1; gcloud storage ls "gs://gcs-$SERVICE-backups/" >/dev/null   # generate a data read
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Audit configuration is Foundation code, verified on App_GKE. If you also requested VPC-SC, the apply log contains a warning when the perimeter is skipped, and the platform's outputs report `vpc_sc_enabled = false` with no perimeter name — the module states what happened rather than what you asked for. Where it is created: `gcloud access-context-manager perimeters list --policy=<policy-id>` and dry-run violations under `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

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

2. **Scale** by changing `min_instance_count` / `max_instance_count` and clicking **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). For this app keep both at 1 (Lab 4). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and `$POD` is replaced (one replica, so expect a short gap). Back up the disk first (Lab 17).

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # the jobs you added (Lab 11) and the files-export CronJob
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Inspect the app's data** on the persistent disk:

   ```bash
   kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'df -h /photoprism; ls -la /photoprism'
   ```

   There is no Cloud SQL database to inspect for this app.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$POD" -c "$APP" --tail=50           # PhotoPrism's own log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="photoprism"` for the app only, or `severity>=ERROR` for failures.

   PhotoPrism logs its index migrations at start-up and its indexing work during uploads and
   imports; a pod that is slow to become Ready usually shows how far the migrations got.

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

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path returns a literal 200 at the pod (Task 2, step 1).
- **Gateway 503 after you changed a probe:** the probe path must return a literal 200. `/` answers 307 on PhotoPrism; keep `/api/v1/status` (Lab 10).
- **Admin password rejected:** read it from Secret Manager (Task 2). If someone changed it inside PhotoPrism, the secret no longer matches.
- **Photos missing after a pod replacement:** check `/photoprism` is the block device, not `overlay` (Lab 7); a changed `stateful_pvc_mount_path` puts the library on ephemeral storage.
- **Indexing stops or the container restarts under load:** check for `OOMKilled` and raise `memory_limit` on a new workload (Lab 4); 2Gi is the floor.
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. The module adds none, so any Job is one you added (Lab 11). A Job that hits the deadline reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; the quota sizes are fixed on this module, so turn the quota off), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, test the health path at the pod — the Gateway health check needs a literal `200`, while kubelet accepts redirects. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `db_name`/`db_user`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), `health_check_config`/`startup_probe_config`, `redis_auth`, the `quota_*` sizes and the other declared-but-unforwarded Appendix variables, and misspelt object keys (dropped silently).
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug, hit once on this module's baseline run. Run **Update** again unchanged; on a self-managed workflow, taint `module.app_gke.kubernetes_stateful_set_v1.app[0]` and apply.
- **Image build or mirror failed:** review **Cloud Build → History**; the workload keeps its previous image.
- **403 / permission errors from the app:** the pod runs as the Kubernetes SA bound by Workload Identity to `gke-sa-<PREFIX>`; each secret the app reads must grant that SA `secretAccessor` (the module does this for secrets you list in Lab 5 — check with `gcloud secrets get-iam-policy`).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, the GCS buckets (`storage`, `backups` and any you added), Kubernetes Jobs you
added, the Gateway and static IPs, the Cloud Armor policy, and monitoring objects. Resources owned
by **Services_GCP** (the VPC, GKE cluster, NFS server, registry) are managed separately and are
not removed here. **Back up `/photoprism` first (Lab 17) and copy the archive out of the backup
bucket**, which is deleted too.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Task 1 / Lab 7 | The claim `data-$SERVICE-0` and its disk — the app's data | Removed with the namespace; confirm with `gcloud compute disks list --filter="name~pvc"` after deletion |
| Lab 11 | Manual Job `lab-cron-manual` | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 18 | Your staged bucket | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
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

### PhotoPrism-specific notes for Tasks 3–6

- **Upgrading PhotoPrism.** Set `application_version` to an exact upstream tag (Lab 3).
  The image is rebuilt from that tag and the new pod opens the same `/photoprism`, migrating the
  SQLite index on start-up. Stream a backup first (Lab 17) — a migrated index may not open in an
  older release.
- **Public links.** Set `site_url` (Lab 3) to the address you actually serve on, and update it
  whenever that address changes (Lab 19).
- **One secret, no database.** The only credential is the admin password in Secret Manager.
  Everything else — index, thumbnails, settings, originals — is on the persistent disk.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. (e.g., "PhotoPrism GKE: Deploy the PhotoPrism photo manager on GKE Autopilot.") |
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
| `application_description` | `"PhotoPrism on GKE Autopilot"` | Yes | Brief description of the application's purpose. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. Use 'prebuilt' to deploy an existing image URI directly, or 'custom' to build the image from source. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image` | `""` | Yes | Image URI. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_port` | `2342` | Yes | TCP port that the PhotoPrism container listens on. For PhotoPrism this is always 2342 (set via PhotoPrism_Common); this variable is not forwarded to App_GKE and has no effect. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits for the PhotoPrism container. When set, overrides cpu_limit and memory_limit. Example: &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Not referenced — setting this variable has no effect on deployment in this application module. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not referenced — PhotoPrism has no Cloud SQL database. |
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
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — PhotoPrism has no SQL database; the database_type is fixed to NONE by PhotoPrism_Common. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance. Not referenced — PhotoPrism has no SQL database. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced — PhotoPrism has no SQL database. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_database_name` | `"photoprismdb"` | Yes | Database name for Cloud SQL. Not referenced — PhotoPrism has no SQL database. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"photoprismuser"` | Yes | Database user for Cloud SQL. Not referenced — PhotoPrism has no SQL database. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `enable_postgres_extensions` | `false` | Yes | Enable PostgreSQL extensions. Not referenced — PhotoPrism has no SQL database. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not referenced — PhotoPrism has no SQL database. |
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
| Lab 3 — Application Identity | Rename what operators see, set PhotoPrism's public site URL, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size the pod, see which runtime settings take effect only at creation, and see why this app stays at one replica |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Shape the Service, the grace period and the StatefulSet rollout, and lock the namespace down with a NetworkPolicy without breaking the app |
| Lab 7 — StatefulSet / PVC | Inspect the StatefulSet and its persistent disk, and **prove** PhotoPrism's data survives a pod replacement |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota, and see which quota values this module actually applies |
| Lab 9 — Reliability | See why a single-replica stateful app gets no PodDisruptionBudget, and what a second replica would really do |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share next to the persistent disk, and prove PhotoPrism never writes to it |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Confirm the module switches Redis off for this app, and that the remaining Redis setting changes nothing |
| Lab 16 — Database Backend | Confirm from the running pod that PhotoPrism has no Cloud SQL database, and which database settings reach nothing |
| Lab 17 — Backup & Maintenance | See the scheduled files backup that runs in place of a database export, and stream an archive of PhotoPrism's persistent disk into the backup bucket yourself |
| Lab 18 — Custom SQL Scripts | See what enabling custom SQL scripts does when there is no database to run them against |
| Lab 19 — Access & Networking | Inspect the Gateway, `nip.io` HTTPS certificate and static IP the baseline already runs behind, then move it to your own domain or switch it off |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
