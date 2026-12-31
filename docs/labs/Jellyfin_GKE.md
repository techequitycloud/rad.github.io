---
title: "Jellyfin on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Jellyfin on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Jellyfin on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Jellyfin_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the image
build, the first deploy and the Gateway certificate; each feature lab 5–40 minutes; every lab end
to end about 7 hours.

Jellyfin is an open-source media server: it scans libraries of films, series, music and books,
fetches their metadata and artwork, and streams them to web, mobile and TV clients, transcoding
when a client needs it. The **Jellyfin on GKE Autopilot** module builds a one-line wrapper image
with Cloud Build (`FROM jellyfin/jellyfin:<version>`; `latest` resolves to the pinned `10.10.7`)
and runs it as a single-replica **StatefulSet** on the shared GKE Autopilot cluster, serving HTTP on
port **8096**. Jellyfin keeps all of its state — its SQLite databases (`jellyfin.db`,
`library.db`), users, settings, plugins and metadata — under **`/config`**
(`JELLYFIN_CONFIG_DIR=/config`), and the module puts `/config` on a **20 GiB persistent disk**
(PVC, storage class `rad-hdd-rwo`, HDD). There is **no Cloud SQL database** and no Cloud SQL proxy, no
NFS and no Redis. Jellyfin is published through a Gateway with a Google-managed certificate on a
`<a-b-c-d>.nip.io` hostname. It is a thin wrapper: the Jellyfin-specific pieces (the wrapper
Dockerfile, `JELLYFIN_CONFIG_DIR`, the `/health` probes, a storage bucket and an optional generated
API key) come from the shared Jellyfin application configuration, and everything else —
networking, secrets, jobs, security and monitoring — comes from the App_GKE foundation.

**The deployment is public as soon as it is up.** On this module the Gateway gives Jellyfin a
public HTTPS address by default. The module creates the administrator `admin` with a generated
password before that; Task 2 has you sign in and change it. (The Cloud Run variant takes the opposite default
and is internal-only.)

This lab is about operating the **GKE module and the Google Cloud platform**, not Jellyfin's media
features. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults, sign in as the
  administrator, and verify where its state lives. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Two groups (database, custom SQL) have
  nothing to act on because there is no database; their labs explain why.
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
| Task 1 | 1 | Deploy Jellyfin with defaults, sign in as the administrator, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size Jellyfin for scans and transcoding, see why it must stay at one replica, and learn which runtime settings take effect only at creation | 20 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the Jellyfin pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Lock the namespace down with a NetworkPolicy, tune shutdown and rollout timing, and keep the Gateway path working | 25 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Read the StatefulSet and `/config` disk the baseline already has, and **prove** Jellyfin survives a pod replacement | 25 min | Baseline disk only | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota, and see which quota sizes this module lets you set | 10 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See what the reliability settings can and cannot do for a single-replica Jellyfin | 10 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Read and tune Jellyfin's `/health` probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service with an injected URL next to Jellyfin | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share next to Jellyfin, prove files on it survive a restart, and see why Jellyfin's own state stays off it | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Mount a media bucket into Jellyfin with GCS Fuse, add a library from it, and encrypt the buckets with CMEK | 30 min | Small (bucket, KMS key) | Your own media files |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See why the one Redis field on this form changes nothing for Jellyfin | 5 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Confirm there is no Cloud SQL database, and see that the database settings apply green and do nothing | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See how the scheduled files backup covers this site without a database, and snapshot Jellyfin's `/config` disk yourself | 15 min | Low (a disk snapshot) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See that custom SQL scripts have no database to run against on Jellyfin | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway load balancer Jellyfin is published through by default, its `nip.io` certificate and health check, and add your own domain | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require a Google sign-in, limited to named users or groups, before anyone reaches Jellyfin, and see which clients that locks out | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Jellyfin from the RAD platform, sign in as the administrator, and locate every
  resource it provisions in the cluster and the project.
- Say where Jellyfin keeps its state (`/config` on a per-pod persistent disk), and prove it
  survives a pod replacement.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact Registry, and shared
  service accounts this module depends on). You do not need to deploy this yourself first — the
  platform automatically detects whether it already exists in the target project and provisions
  it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**, and regional `DISKS_TOTAL_GB` quota for one
  20 GiB `rad-hdd-rwo` (HDD) disk.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Secret
  Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` on your workstation, and a browser.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="jellyfin"           # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # Jellyfin runs as a StatefulSet (the PVC is on by default)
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

What the defaults give you: one Jellyfin pod (1 vCPU / 1 GiB) and exactly one replica
(`min_instance_count = max_instance_count = 1`); a **StatefulSet** (because
`stateful_pvc_enabled = true`) with a 20 GiB `rad-hdd-rwo` disk at `/config` and pod `fsGroup` 3000;
no database, no Cloud SQL proxy, no NFS and no Redis; no API key; a secret with the administrator's generated password; a Gateway with a reserved global
IP, a Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); and two buckets, `gcs-<service>-storage` (added by the Jellyfin
configuration and mounted at `/config` only if the PVC is turned off) and `gcs-<service>-backups`.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Jellyfin (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   wrapper image with Cloud Build (`FROM jellyfin/jellyfin:10.10.7`), creates the namespace and
   buckets, then the StatefulSet (whose PVC is created with it) and the Gateway. Jellyfin creates
   its databases under `/config` itself on first start; there is no setup job. A first deploy
   takes roughly **25–40 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a StatefulSet `$SERVICE` with one pod `$SERVICE-0` (`1/1` — no proxy or gcsfuse sidecar),
   a PVC `data-$SERVICE-0` of 20Gi in class `rad-hdd-rwo`, no jobs, the CronJob `$SERVICE-files-export`
   (Lab 17), and a Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Jellyfin Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Sign in first.** The module already created the administrator `admin`, so nobody else can
   claim the server. Read its password (the secret's name is also the deployment output
   `admin_password_secret`):

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~jellyfin AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Open `$URL` in a browser as soon as HTTPS answers, sign in, and change the password in your
   user profile. There is no library yet (Lab 14 adds one).

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8096:<port>` (read the
   > Service port with `kubectl get svc "$SERVICE" -n "$NS"`), then open `http://localhost:8096`.

2. **Health and identity:**

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"          # 200 — the probe and Gateway health-check path
   curl -s "${URL}/System/Info/Public"; echo                         # ServerName, Version, Id, StartupWizardCompleted
   ```

   `StartupWizardCompleted` is `true`. Note the `Id`: Lab 7 uses it to prove
   persistence. *The `Id` surviving a pod replacement is from the 2026-09-12 baseline; the Gateway's
   answer on `/health` was not recorded there.*

3. **See where the state is:**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # just the Jellyfin container
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv JELLYFIN_CONFIG_DIR; df -h /config; ls /config/data'
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Expected: `JELLYFIN_CONFIG_DIR=/config`; `/config` on a ~20G block device; `jellyfin.db` and
   `library.db` (with their `-wal`/`-shm` files) under `/config/data`; and the two buckets from
   Task 1, neither of them mounted. *`/config` on an ext4 block device holding Jellyfin's SQLite
   files, with no gcsfuse sidecar, is from the 2026-09-12 baseline.*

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `Jellyfin Media Server - GKE Dashboard (…)`. Google sends a verification email to new notification addresses.

*Verified on `App_GKE`, Group 2; not re-run on Jellyfin.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/health" >/dev/null; done`) to see request and CPU panels move.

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
| `application_name` | `"jellyfin"` | **No** | Application name used in resource naming. Must start with a letter and contain only lowercase letters, numbers, and hyphens (1-20 characters). (e.g., "jellyfin") |
| `application_version` | `"latest"` | Yes | Jellyfin Docker image version tag. Use 'latest' for the most recent stable release, or pin to a specific version for reproducible deployments. (e.g., 'latest', 'v1.9.0') |
| `enable_api_key` | `false` | **No** | Generate a random API key and store it in Secret Manager for programmatic access to the Jellyfin REST API. Recommended for any deployment accessible outside the pod/namespace. Primary authentication remains the administrator account; API keys can also be created and revoked in-app under Dashboard → API Keys. |
| `description` | see `variables.tf` | Yes | Brief description of the Jellyfin deployment's purpose. Populates the GKE workload description and platform documentation. (e.g., 'Jellyfin self-hosted media server for movies, TV, and music') |
| `application_display_name` | `"Jellyfin Media Server"` | Yes | Human-readable application name for display purposes. (e.g., "Jellyfin Media Server") |

#### Step 1 — Configure

```hcl
application_display_name = "Jellyfin (lab)"                   # shows up in the dashboard title
description              = "Media server — module lab walkthrough"
application_version      = "10.10.7"    # an exact tag; the same release `latest` already builds
```

`application_display_name` names the monitoring dashboard. `description` is the workload
description. `application_version` feeds the build argument `JELLYFIN_VERSION`, the tag in the
wrapper's `FROM` line; `latest` is translated to the pinned `10.10.7`, so moving from `latest` to
`10.10.7` builds the same release under a tag you can read.

#### Step 2 — Apply

**Update**. The version change runs Cloud Build (~3–5 min) and the StatefulSet replaces its pod;
`/config` stays on the PVC. The dashboard is updated in place. ~8 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Jellyfin (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}{.spec.template.spec.containers[0].image}{"\n"}'
# still $SERVICE — names did not move; image tag 10.10.7
curl -s "$URL/System/Info/Public"; echo      # Version 10.10.7; the same Id; wizard still complete
```

*Verified on `App_GKE`, Group 3; not re-run on Jellyfin.*

#### Explore further

- **`enable_api_key`** (not update-safe) generates a 32-character value into Secret Manager as
  `secret-<tenant><hash>-jellyfin-api-key` and puts it into the pod — under the name
  `QDRANT__SERVICE__API_KEY`, a setting of a different product. Jellyfin does not read it, so it
  authenticates nothing. Set it and see for yourself:
  `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | cut -d= -f1 | grep API_KEY'`.
  Jellyfin's own API keys are created in **Dashboard → API Keys**.
- Re-apply with the same version: no new build — a rebuild needs a version change. The pods use
  `imagePullPolicy: Always` for custom images, so a rebuilt image under a reused tag is still
  pulled.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are in every
  resource name, including the namespace and the PVC; a change starts a new, empty Jellyfin.
- **Do not move to an older release** than the one running: Jellyfin migrates its SQLite databases
  at start-up. Snapshot the disk first (Lab 17).
- A version bump rebuilds the image — if the build fails the workload keeps the previous image.

#### Revert

```hcl
application_display_name = "Jellyfin Media Server"
description              = "Jellyfin Media Server on GKE Autopilot"
application_version      = "latest"     # only if you bumped it; triggers another build of 10.10.7
enable_api_key           = false
```

---


---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size the Jellyfin pod for library scans and transcoding, understand why it runs as
> exactly one replica, and learn which runtime settings take effect only when the workload is created.

**You will:** lengthen the load-balancer timeout · change `cpu_limit`/`memory_limit` and see the pod
replaced · see why `max_instance_count` must stay 1.
**Time:** 20 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created without deploying the actual GKE workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. VPA automatically optimizes resource requests. (e.g., false) |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas to keep running at all times. For Jellyfin, set to at least 1 to avoid cold starts during index loading. Must be less than or equal to max_instance_count. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed to run concurrently. For Jellyfin without distributed mode, 1 is typical. Must be greater than or equal to min_instance_count. (e.g., 1, 3) |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). Maximum time a request can take. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod. Jellyfin does not use Cloud SQL — this should remain false unless you are running a custom sidecar alongside Jellyfin. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the Jellyfin container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Cloud SQL Auth Proxy image tag. Not applicable — Jellyfin has no Cloud SQL database. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to the Jellyfin container. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to the Jellyfin container. Jellyfin caches metadata, artwork, and the transcode buffer in memory; size this based on your library and concurrent streams. (e.g., '1Gi', '4Gi') |

**Why one replica.** Each StatefulSet replica gets its **own** PVC. A second pod `$SERVICE-1`
would start with an empty `/config` — a second, empty Jellyfin behind the same address,
answering whichever requests the load balancer sends it. Keep
`min_instance_count = max_instance_count = 1`.

#### Step 1 — Configure

```hcl
cpu_limit       = "2000m"    # transcoding and library scans are CPU-bound
memory_limit    = "4Gi"      # metadata, artwork and transcode buffers
timeout_seconds = 3600       # LB backend timeout: long-lived streams (visible from Lab 19 on)
```

`cpu_limit` and `memory_limit` are this module's sizing fields: the Jellyfin configuration turns
them into the container's resources. `container_resources` is a hidden group-0 field this wrapper
does not pass on.

#### Step 2 — Apply

**Update**. The backend timeout is updated in place, and the pod is replaced with the new size: the old pod stops before the new one starts, so expect a short gap. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 3600
```

Expected: the resource columns show the sizes you set (`2` CPU / `4Gi`; Autopilot can round a size
up to one it allows): the pod is replaced with the new size. *The new size is read from the code
(`App_GKE/container_sizes.tf`); the rest is verified on `App_GKE`, Group 4; not re-run on Jellyfin.*

#### Explore further

- Try `min_instance_count = 2` with `max_instance_count = 1`: the plan fails on the module's own
  check (`Jellyfin_GKE/validation.tf`).
- `enable_vertical_pod_autoscaling = true` (with one replica) replaces the HPA with a VPA:
  `kubectl get vpa -n "$NS"`.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only**
  on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**; leaving them unset makes them equal to the limits.
- Hardware-accelerated transcoding needs a GPU, which this module does not request; Jellyfin
  transcodes on the CPU.

#### Revert

```hcl
cpu_limit       = "1000m"
memory_limit    = "1Gi"
timeout_seconds = 300
```

---


---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Static environment variables for the Jellyfin container as key-value pairs. (e.g., &#123; JELLYFIN_PublishedServerUrl = "https://jellyfin.example.com" }) |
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

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/health / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

A pod that is `1/1 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. Jellyfin ignores the `LAB_*` variables; they only demonstrate delivery. Most Jellyfin settings live in XML files under `/config` and are changed in the dashboard; do not override `JELLYFIN_CONFIG_DIR`. *Verified on `App_GKE`, Group 5; not re-run on Jellyfin.*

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

> **Objective:** isolate the Jellyfin namespace with a NetworkPolicy and tune shutdown and rollout
> timing, while keeping the load-balancer path working.

**You will:** enable network segmentation · prove Jellyfin still serves through the Gateway · tune
grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** service mesh needs Cloud
Service Mesh — optional and not required for this lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. Defaults to 'LoadBalancer': Jellyfin serves a browser and client-app media UI, so it needs an external address. Use 'ClusterIP' only if you front it with your own ingress or keep it cluster-internal deliberately. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. (e.g., 'LoadBalancer', 'ClusterIP', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Use 'StatefulSet' (recommended for Jellyfin) for stable pod identity and orderly restarts, or 'Deployment' for stateless operation with GCS-backed storage. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating. Increase to allow Jellyfin to flush in-flight writes. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation. (e.g., false) |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment. Leave empty to auto-generate from application_name and tenant_id. (e.g., 'jellyfin-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. (e.g., 'None' or 'ClientIP') |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target GKE cluster. (e.g., 'primary') Not shown in the form: this setting has no effect; the platform finds the cluster by itself. |
| `prereq_subnet_cidr_override` | `""` | **No** | Override for the inline VPC primary subnet CIDR. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Override for the inline GKE pod secondary range CIDR. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Override for the inline GKE service secondary range CIDR. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight streams and SQLite writes finish
deployment_timeout               = 2400    # first boots on a large library take time
session_affinity                 = "None"
```

#### Step 2 — Apply

Creates one NetworkPolicy; if the pod template changes, the StatefulSet replaces its pod (its data
stays on the PVC). 5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"                                  # 200
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.terminationGracePeriodSeconds}{"\n"}'   # 60
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges, DNS, HTTPS to Google APIs, the Cloud SQL instance's private IP, the NFS server and Redis.
Jellyfin uses none of the last three. Its own outbound calls — metadata and artwork providers,
the plugin repository — go to third-party hosts that the policy may not allow; refresh a
library's metadata after enabling it and check the Jellyfin log. *Code only for that case.*
*Verified on `Odoo_GKE`, Group 6; not re-run on Jellyfin.*

#### Explore further

- Start a throwaway pod in another namespace and try to reach Jellyfin directly — it should time
  out: `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/health`
  (add the Service port from `kubectl get svc "$SERVICE" -n "$NS"` if it is not 80).

#### Watch out for

- `deployment_strategy` applies to a Deployment only. Jellyfin is a StatefulSet, which replaces its
  single pod in place: the old pod stops and releases the disk before the new one mounts it.
- `extra_service_ports` is a hidden group-0 field this wrapper does not pass on.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with
  `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
enable_network_segmentation      = false
termination_grace_period_seconds = 60
deployment_timeout               = 1800
```

---


---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** read the StatefulSet and `/config` disk the baseline already has, and prove
> Jellyfin's state survives a pod replacement.

**You will:** read the StatefulSet, PVC and mount back · write a marker, delete the pod, and find
the marker, your account and the same server `Id` again.
**Time:** 25 min · **Cost:** the baseline already pays for one 20 GiB HDD disk (kept until you delete
it) · **Prerequisites / external setup:** the first sign-in done (Task 2).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Mounts a real block PersistentVolume at stateful_pvc_mount_path (/config) and, via main.tf, sets enable_gcs_storage_volume = false so the GCS FUSE volume does not double-mount the same path. Must stay TRUE: Jellyfin keeps its SQLite databases (jellyfin.db, library.db and their -wal/-shm/-journal siblings) under /config, and GCS FUSE cannot host a SQLite database -- it has no POSIX/shared-memory locking and its streaming writes require sequential appends, whereas SQLite writes at arbitrary offsets. Confirmed live 2026-09-12: gcsfuse logged WriteFile: stale file handle for data/jellyfin.db-shm (clobbered due to generation/metageneration mismatch) and BufferedWriteHandler.OutOfOrderError for both data/jellyfin.db-shm and data/jellyfin.db-journal, while Jellyfin's own EF Core layer warned that the database may not be in an expected state -- and the deployment still reported healthy. On GKE the same mount left library.db at 4096 bytes behind a 434KB un-checkpointed library.db-wal, because checkpointing needs the -shm locking gcsfuse cannot provide. A block device is the only storage on GKE that gives SQLite the locking it requires; workload_type is left null so this resolves to a StatefulSet. |
| `stateful_pvc_size` | `"20Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Size the PVC to hold all Jellyfin collections plus overhead. (e.g., '20Gi', '50Gi') |
| `stateful_pvc_mount_path` | `"/config"` | **No** | Filesystem path inside the Jellyfin container where the per-pod PVC is mounted. (e.g., '/config') |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **No** | StorageClass for the per-pod PVC. Defaults to rad-hdd-rwo (pd-standard, HDD; a class the module makes, because a disk of GKE's own 'standard' class cannot take the snapshot the backup needs) rather than standard-rwo (Balanced PD, SSD): a media server is exactly the workload the SSD_TOTAL_GB quota guidance names, that quota is only ~500GB regionally on lab projects while HDD DISKS_TOTAL_GB is ~4TB, and scaling to zero KEEPS the PVC. HDD is still a real block device, so it preserves the write-locking that is the whole reason for using a PVC here. |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. (e.g., true) |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created and deleted. 'OrderedReady' is required for safe Jellyfin restarts. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Use 'RollingUpdate' for zero-downtime updates. (e.g., 'RollingUpdate' or 'OnDelete') |
| `stateful_fs_group` | `3000` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Jellyfin runs as UID 1000/GID 2000; fsGroup 3000 (Jellyfin Helm chart default) ensures the PVC is group-writable. Set to 0 to leave fsGroup unset. (e.g., 3000) |

**This is Jellyfin's storage.** `stateful_pvc_enabled = true` with `workload_type` left `null`
makes the workload a StatefulSet with a 20 GiB disk at `/config`, where Jellyfin keeps its SQLite
databases and everything else. It is the default because SQLite needs a real block device: on a
GCS Fuse mount its lock and journal writes fail. The class is `rad-hdd-rwo` (HDD), which
draws on the large `DISKS_TOTAL_GB` quota rather than the small `SSD_TOTAL_GB` one. `stateful_fs_group
= 3000` makes the disk group-writable for the pod.

#### Step 1 — Configure

Start with Step 3 to read the baseline back. Then, optionally, add a headless Service:

```hcl
stateful_headless_service = true
```

Leave `stateful_pvc_enabled`, `stateful_pvc_mount_path`, `stateful_pvc_size` and
`stateful_pvc_storage_class` as they are.

#### Step 2 — Apply

**Update** (warning: `stateful_headless_service` is not update-safe). A headless Service is added;
the existing PVC is unchanged. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None (after the apply)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /config    # a real block device, ~20G

# Persistence: note the Id, write a marker, replace the pod, read both back
curl -s "$URL/System/Info/Public"; echo                                       # note "Id"
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /config/lab7-marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /config/lab7-marker.txt   # lab7-marker
curl -s "$URL/System/Info/Public"; echo                                       # the same Id; wizard still complete
```

Then sign in again: your administrator account is still there. *This write–restart–read — a
probe file surviving and the server `Id` reading back byte-identical across a pod deletion — was
the persistence proof in the 2026-09-12 baseline. The headless Service is verified on `App_GKE`
(Group 7).*

#### Explore further

- Try `enable_nfs = true` with `nfs_mount_path = "/config"`: the plan fails — *"A container cannot
  mount two volumes at one path."*
- Set `workload_type = "Deployment"` with the PVC still on: the plan fails rather than silently
  dropping the disk.

#### Watch out for

- **Never set `stateful_pvc_enabled = false` or change `stateful_pvc_mount_path`** on a running
  Jellyfin. With the PVC off, the Jellyfin configuration mounts the `storage` bucket at `/config`
  with GCS Fuse — the configuration an earlier test found corrupting SQLite writes — and the new pod
  starts from an empty bucket, as a new server. The old disk is kept but no longer mounted.
- `stateful_pvc_size` and `stateful_pvc_storage_class` apply to **new** disks. Growing the
  existing PVC is not something this module does; check `kubectl get pvc` after any change.
- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and
  changes nothing.
- `stateful_pod_management_policy` and `stateful_update_strategy` only matter with more than one
  replica or a staged rollout; Jellyfin runs one.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). The change has usually landed: run **Update** again unchanged.

#### Revert

```hcl
stateful_headless_service = null
```

Delete the marker if you like: `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /config/lab7-marker.txt`.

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
```

That is the only quota field this module offers. The sizes (`quota_cpu_requests`,
`quota_memory_limits`, `quota_max_pods` and the rest) are declared as hidden group-0 fields but
**not forwarded** by `Jellyfin_GKE/main.tf`, so the foundation's defaults always apply: 4 vCPU
requests, 4 vCPU limits, 4Gi memory requests, 8Gi memory limits, 20 pods, 10 Services, 5 PVCs.

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; the pod is unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Expected: `Used` shows the running Jellyfin pod (1 vCPU / 1Gi, no sidecar) well under `Hard`.
*Verified on `App_GKE`, Group 8; not re-run on Jellyfin.* The fixed sizes are read from `App_GKE/variables.tf` — *code only*.

#### Watch out for

- The quota counts **every** pod in the namespace, including init Jobs, CronJobs and additional
  services (Lab 11). If you raise `cpu_limit`/`memory_limit` (Lab 4) past half of the fixed
  quota, a replacement pod or a Job may not be admitted (`kubectl get events -n "$NS" | grep -i quota`).
- A StatefulSet stops its pod before starting the new one, so it needs less headroom than a
  rolling Deployment.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** understand what the reliability settings can and cannot do for a single-replica
> Jellyfin.

**You will:** see that no PodDisruptionBudget exists at one replica · learn why a second replica is
not an availability option here.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1') |
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit pod unavailability during voluntary disruptions. |

**Why the usual recipe does not apply.** Reliability on GKE normally means two or more replicas and a
PodDisruptionBudget that lets one be evicted. A second Jellyfin replica gets its own PVC and its own
empty `/config` (Lab 4), so it is not a spare. With `max_instance_count = 1` the foundation **skips
the PDB** even though `enable_pod_disruption_budget = true`, because a budget on one pod would
either allow no evictions (blocking node upgrades) or protect nothing. Jellyfin therefore has a
short outage when Autopilot drains its node; the replacement pod is scheduled in the zone of its
disk and mounts the same PVC. (`enable_topology_spread` and `topology_spread_strict` are hidden
group-0 fields this wrapper does not pass on.)

#### Step 1 — Configure

Nothing to change. Read the current state in Step 3.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.nodeName}{"\n"}'
```

The PDB skip at one replica is read from the code (`App_GKE/pdb.tf`) — *code only*; PDB
behaviour with more replicas is verified on `App_GKE`, Group 9.

#### Watch out for

- `pdb_min_available` is read only when a PDB is created, which needs more than one replica.
- A zonal persistent disk pins the pod to the disk's zone.
- A drain in the middle of a library scan interrupts it; Jellyfin resumes scheduled scans on its
  own schedule, and you can start one again from **Dashboard → Scheduled Tasks**.

#### Revert

Nothing to revert.

---

### Lab 10 — Observability (Group 10)

> **Objective:** read and tune the probes that decide when the Jellyfin pod is started, alive and
> ready — which also drive the Gateway health check — and add synthetic and metric-based monitoring.

**You will:** read the live probes · adjust timings and see them on the pod · create an uptime
check against the default `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:**
Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe. Uses /health (Jellyfin's dedicated liveness endpoint). Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe. Jellyfin exposes /health. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. Jellyfin exposes /health once fully ready to serve requests. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Uses /health (Jellyfin's dedicated liveness endpoint). Do not change to /health — Jellyfin marks itself not-ready while loading large collections, which would cause spurious pod restarts. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

#### Step 1 — Configure

**Which probe fields are live on this module.** Jellyfin's probes come from `startup_probe` and
`liveness_probe`, which the Jellyfin configuration hands to the foundation. `liveness_probe` drives
the liveness **and** readiness probes, and the Gateway's `HealthCheckPolicy` mirrors it.
`startup_probe_config` and `health_check_config` are not read. The defaults:

- `startup_probe` — **HTTP** `GET /health`, 15 s initial delay, 5 s timeout, every 10 s, 10
  failures allowed.
- `liveness_probe` — **HTTP** `GET /health`, 30 s initial delay, 5 s timeout, every 30 s, 3
  failures.

(The `liveness_probe` description says *"Do not change to /health"* while its default **is**
`/health`; the sentence contradicts itself, and the default is what runs.) Give a large library
more start-up time, and add monitoring:

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10
  failure_threshold = 30                      # was 10
}
uptime_check_config = {
  enabled        = true
  path           = "/health"
  check_interval = "60s"                      # note the field name: check_interval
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

**Update**. The pod template changes (the StatefulSet replaces the pod), an uptime check and an
alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: httpGet /health, periodSeconds 30, failureThreshold 3
# startup:            httpGet /health, failureThreshold 30
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

*Verified on `App_GKE`, Group 10; not re-run on Jellyfin.*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the pod's probes do not change — read
  them back as above.
- Check the probe path the way the Gateway sees it, without following redirects:
  `curl -s -o /dev/null -w '%{http_code}\n' "$URL/health"` must be a literal `200`; a 3xx keeps
  kubelet happy but fails the Gateway health check.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host — here, the Gateway
  with `enable_custom_domain = true`.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped
  without an error and the default is used.
- Do not point the probes at `/` or `/web/`: those are the web client, which may redirect.

#### Revert

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10
}
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
```

---


---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling
> service with an injected URL next to Jellyfin.

**You will:** add an ordered chain of init jobs (Jellyfin has none of its own) · add a CronJob and run
it on demand · add an `nginx` sibling and call it by its injected URL.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. Jellyfin requires no default initialization; only provide jobs for custom data loading or migration tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy alongside Jellyfin (e.g., for collection snapshots or maintenance tasks). |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside Jellyfin (e.g., sidecars, helper services). Removing an entry that has a persistent_volume deletes that disk with its data. |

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

**Update**. New Jobs, a CronJob, a Deployment + Service for `nginx`, and a replacement of the
Jellyfin pod (it gains `NGINX_URL`; `/config` stays on the PVC). The apply waits ~45 s for
`lab-base`. ~8 minutes.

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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $NGINX_URL'  # http://<SERVICE>-nginx:80
kubectl run nginx-test -n "$NS" --rm -it --image=curlimages/curl:8.11.1 --restart=Never -- \
  curl -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE-nginx:80"   # 200
```

*Verified on `App_GKE`, Group 11; not re-run on Jellyfin.*

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is
  re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**;
  only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep. A fifth level or a cycle fails the plan naming the
  unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jellyfin has **no default initialization job**, so nothing needs restating.
- **Jobs cannot read `/config`.** The disk is `ReadWriteOnce` and mounted by the running Jellyfin
  pod; a Job cannot mount it as well. Back `/config` up with a disk snapshot (Lab 17).
- Jellyfin ignores `NGINX_URL`; the sibling only demonstrates the injected URL. With network
  segmentation on (Lab 6), the in-namespace call is still allowed.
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

*Verified on `App_GKE`, Group 12; not re-run on Jellyfin.*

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

> **Objective:** mount the shared NFS share next to Jellyfin, prove files written to it survive a pod
> replacement, and see why Jellyfin's own state stays off it.

**You will:** turn NFS on at a new path · write, restart, read · confirm Jellyfin's data stays on
`/config` · turn NFS off again.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** the
Services_GCP NFS server `RUNNING`.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod as a shared persistent volume. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

`enable_nfs` is off by default on GKE: Jellyfin's state is on its own disk (Lab 7). The share can
still be useful for **media** that other tools also write to.

#### Step 1 — Configure

```hcl
enable_nfs      = true
nfs_mount_path  = "/media/shared"     # NOT /config — that is the PVC
nfs_volume_name = "lab-nfs-vol"
```

#### Step 2 — Apply

**Update** (warning: `enable_nfs` is not update-safe). The pod template changes and the
StatefulSet replaces its pod (the PVC stays). ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /config  data   and   /media/shared  lab-nfs-vol
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /media/shared /config   # NFS (server:/share/<SERVICE>) and the block disk

kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab13-marker > /media/shared/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS" && kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /media/shared/marker.txt   # lab13-marker
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # REDIS empty
```

*Verified on `App_GKE`, Group 13; not re-run on Jellyfin.* Jellyfin uses no Redis — the wrapper pins `enable_redis = false` — so on this
module the NFS server carries nothing but the share.

#### Explore further

- Add `/media/shared` as a library folder in the dashboard (**Dashboard → Libraries**) and copy a
  file onto it from another pod that mounts the same share.

#### Watch out for

- **Never mount the share at `/config`.** SQLite misbehaves on network filesystems; Jellyfin's
  databases belong on the block disk.
- The share is shared with the whole tenant's NFS server; its contents are not deleted with the
  namespace in every case — check `/share/<SERVICE>` on the NFS VM after a teardown.

#### Revert

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** give Jellyfin a media library from a bucket mounted with the GCS Fuse CSI driver,
> and encrypt the module's buckets with a customer-managed key.

**You will:** create a `media` bucket · mount it read-only at `/media` · upload media and add a
library · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites /
external setup:** the first sign-in done (Task 2); a few media files of your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create in addition to the Jellyfin storage bucket. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. The Jellyfin storage bucket is automatically added; use this for additional volumes. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption of container images in Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Maximum number of recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically delete untagged container images from Artifact Registry. (e.g., true)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix = "media"            # -> gs://gcs-<SERVICE>-media
}]
gcs_volumes = [{
  name       = "media"             # matches name_suffix, so bucket_name is derived
  mount_path = "/media"
  readonly   = true                # Jellyfin only reads its media
}]
manage_storage_kms_iam = true      # CMEK on the module's buckets
```

#### Step 2 — Apply

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket
and possibly a KMS key are created, and the pod is replaced with the Fuse sidecar added. ~8 minutes.
Then upload media and add a library:

```bash
gcloud storage cp ./my-media/* "gs://gcs-$SERVICE-media/movies/"
```

In the dashboard: **Dashboard → Libraries → Add Media Library**, content type *Movies*, folder
`/media/movies`, then **Scan All Libraries**.

#### Step 3 — Verify

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="yaml(default_kms_key,iamConfiguration.publicAccessPrevention)"
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'id; ls /media/movies | head'      # your files
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /config                            # still the block disk
```

*Verified on `App_GKE`, Group 14; not re-run on Jellyfin.* Adding a library from the mount was not exercised on Jellyfin.

#### Explore further

- Upload more files and run **Scan All Libraries** again; the Fuse stat cache (60 s by default)
  can delay new files by up to a minute.
- Look at the unused `gcs-$SERVICE-storage` bucket: the Jellyfin configuration always creates it,
  and mounts it at `/config` only when the PVC is off.

#### Watch out for

- **Never mount a bucket at `/config`.** GCS Fuse cannot host SQLite — that is the defect an earlier test fixed. A GCS mount path must also not equal the PVC mount path (plan-time check).
- `mount_options` replaces the default list when you set it — restate `implicit-dirs` and the
  cache TTLs. A read-only mount needs no `uid`/`gid` options; a writable one (for artwork or `.nfo`
  files saved next to the media) needs them set to the user Jellyfin runs as (`id` above).
- `gcs_volumes`' description says the Jellyfin storage bucket "is automatically added". With the
  PVC on (the default) it is not mounted.
- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry
  deletes the bucket **with your media**.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a
  Services_GCP foundation, whose shared registry owns its own policy.

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-media and its objects
manage_storage_kms_iam = false
```

Remove the library in Jellyfin first. KMS keyrings and keys cannot be deleted in GCP; the key stays
(unused) in the project.

---


---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** see why the one Redis field on this module's form changes nothing.

**You will:** read the wrapper's Redis wiring · confirm no `REDIS_*` variable reaches the pod.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `redis_auth` | `""` | Yes | Redis authentication password. Not applicable to Jellyfin. Forwarded to foundation module for compatibility. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

Jellyfin uses no Redis. `Jellyfin_GKE/main.tf` passes `enable_redis = false` to the foundation
unconditionally (the `enable_redis`, `redis_host` and `redis_port` fields are hidden group-0 fields
it does not pass on). `redis_auth` is forwarded, but the foundation uses it only when Redis is on,
so setting it changes nothing.

#### Step 3 — Verify

```bash
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | grep -c "^REDIS_"'   # 0
```

*The wrapper's pinning is read from `Jellyfin_GKE/main.tf` — code only. An earlier test measured the
former `enable_redis = true` default as inert: no `REDIS_HOST` reached the container.* The
injection behaviour when Redis is on is verified on `App_GKE`, Group 15.

#### Revert

Nothing to revert; leave `redis_auth` empty.

---


---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand Jellyfin's "no database" configuration, and see that on this module the database settings are accepted and then do nothing.

**You will:** confirm there is no Cloud SQL database, user or proxy · switch on rotation and see the
apply succeed without creating anything · learn which fields in this group do nothing on Jellyfin.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — Jellyfin has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_mysql_plugins` | `false` | Yes | Enable MySQL plugins. Not referenced — Jellyfin has no SQL database. (e.g., false) |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not referenced — Jellyfin has no SQL database. |
| `enable_auto_password_rotation` | `false` | Yes | Enable automated database password rotation. Not applicable — Jellyfin has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation event. Not applicable — Jellyfin has no SQL database. |
| `db_password_env_var_name` | `""` | Yes | Additional env var to expose the database password. Not applicable — Jellyfin has no SQL database. |
| `db_name` | `"jellyfindb"` | Yes | Not referenced — Jellyfin has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"jellyfinuser"` | Yes | Not referenced — Jellyfin has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** The Jellyfin configuration fixes the engine to `NONE`, so the foundation
discovers no database and creates no database, user, password secret, proxy sidecar or database
jobs. `database_password_length`, the `mysql_plugins` pair, `db_name`, `db_user` and the
`db_*_env_var_name` aliases therefore change nothing, and `rotation_propagation_delay_sec` is read
only by rotation.

**Unlike most no-database modules, the plan guards do not fire here.** The foundation refuses
rotation, custom SQL and the proxy when its `database_type` input is `"NONE"`, but
`Jellyfin_GKE/main.tf` never passes `database_type` on, so the foundation checks its own default
(`"POSTGRES"`) and lets them through. The features then find no database and create nothing. A
backup import is not one of them: for a site without a database it restores the files backup (Lab
17).

#### Step 1 — Configure

```hcl
enable_auto_password_rotation = true
```

#### Step 2 — Apply

**Update**. The apply succeeds and creates nothing: rotation needs a discovered Cloud SQL instance.
~3 minutes.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | grep -c -E "^DB_(HOST|NAME|USER|PASSWORD)="'   # 0
kubectl get jobs,cronjobs -n "$NS"                                                                  # no db-* jobs
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~rotat AND metadata.name~$SERVICE"   # none
```

*Verified on Homepage_GKE (2026-11-18 representative run), which runs the same foundation with no database; not re-run on Jellyfin.* The missing guard is read from `Jellyfin_GKE/main.tf` and `App_GKE/validation.tf` —
*code only*.

#### Watch out for

- A green apply here proves nothing was rotated — there is no password. Do not read it as a
  working feature.
- `database_type` is a hidden group-0 field and is not forwarded; Jellyfin needs no database.

#### Revert

```hcl
enable_auto_password_rotation = false
```

---


---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see how the foundation backs up Jellyfin's disk without a database, and
> how to protect `/config` with a snapshot of your own.

**You will:** find the `files-export` CronJob · set how long its archives are kept · snapshot the
`/config` disk.
**Time:** 15 min · **Cost:** a disk snapshot (pennies per GB-month) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated backups (e.g., '0 2 * * *' for daily at 2am). Leave empty to disable. |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Enable automatic import of a backup during deployment. (e.g., false) |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"tar"` | Yes | Backup file format. (e.g., 'tar') |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`, a file name in the backups bucket. |

**What applies here.** Jellyfin has no Cloud SQL database, so the foundation creates no `db-export`
CronJob. In its place it creates the CronJob `$SERVICE-files-export`, on `backup_schedule`. Each run
takes a snapshot of the disk behind `/config` (`data-$SERVICE-0`) while Jellyfin runs, makes a
temporary disk from it and starts the job `$SERVICE-files-archive`, which reads that disk read-only;
the job, the temporary disk and the snapshot are removed afterwards. The result is
`backups/backup-<time>.tar.gz` in `gcs-$SERVICE-backups`: every file of the disk as it was at that
moment (`nfs_files/`) and, for every SQLite database, a copy that was opened and checked
(`sqlite_copies/`). The site's buckets are copied into the same bucket (`files/storage/`).

`backup_retention_days` is applied by that job, not by a bucket lifecycle rule: after a new archive
is complete it removes its archives in `backups/` older than that many days and always keeps the
newest three. The copy of the buckets in `files/` is never pruned.

`enable_backup_import = true` restores such an archive into a **new** site: deploy the new site with
`deploy_application = false`, copy the archive (and the folder `files/`) into its backups bucket,
then update with `deploy_application = true`, `enable_backup_import = true` and `backup_file =
"backups/backup-<time>.tar.gz"`. The pod then gets a first step `files-import` that runs before
Jellyfin starts, never unpacks over files and does its work once. Do not turn it on for a site that
is in use: the step stops with an error on a disk that already holds files, and the pod does not
start. It reads from the backups bucket only (`backup_source = "gcs"`); `backup_format` is not read
by it, and `backup_uri` is declared on this module's form but never passed to the foundation.

The disk of this module is of the storage class `rad-hdd-rwo` by default: a hard disk
(`pd-standard`) in a class the foundation makes, because a disk of GKE's own class `standard` cannot
take the snapshot. A site made before this change keeps its `standard` disk, and its backup job
fails with a message that ends "THIS SITE HAS NO BACKUP"; see the [module
guide](../modules/Jellyfin_GKE.md). The snapshot backup of a new `rad-hdd-rwo` disk was run on
Radicale, not on Jellyfin; look at the first scheduled run: `kubectl get jobs -n "$NS" -l
job-type=files-export`.

*Read from the foundation's code (the [App_GKE guide](../modules/App_GKE.md), Group 17, describes
it); not run on Jellyfin.*

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Step 2 — Apply

**Update**. Only the backup job's retention setting changes; the workload is not touched. ~2 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export (no …-db-export)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

**Protecting Jellyfin.** The scheduled backup above already puts this disk into the backups bucket;
what follows is a second copy at a moment you choose. Everything is on the disk behind `/config`.
Snapshot it:

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
DZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "jellyfin-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$DZONE" --project="$PROJECT"
```

A snapshot of a running Jellyfin is crash-consistent, not application-consistent: SQLite may be
mid-write. For a clean copy, take it while nobody is streaming and no scan is running. *Code only.*

#### Watch out for

- Snapshots are **not** deleted with the deployment — delete them yourself (Task 6).
- The backups bucket is deleted with the deployment, and the scheduled archives with it: copy the
  ones you want to keep somewhere else first.

#### Revert

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---


---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** see that custom SQL scripts have no database to run against on Jellyfin.

**You will:** submit the feature and see that it creates nothing.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. Not applicable to Jellyfin (no SQL database). (e.g., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts. Not applicable to Jellyfin. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. Not applicable to Jellyfin. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user. Not applicable to Jellyfin. (e.g., false) |

Custom SQL scripts run against the app's Cloud SQL database. Jellyfin has none — its SQLite files
are inside `/config`.

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Step 2 — Apply

**Update**. As in Lab 16, the foundation's `database_type` guard does not fire on this module, and
the script job needs a discovered database, so the apply succeeds and creates no job.
`custom_sql_scripts_use_root` is read only by that job.

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS" | grep -i sql      # nothing
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"   # 200
```

*Verified on Homepage_GKE (2026-11-18 representative run), which runs the same foundation with no database; not re-run on Jellyfin.*

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** understand the Gateway API global load balancer Jellyfin is published through by
> default — its `nip.io` certificate, health check and static IP — and move it to your own domain.

**You will:** read back the Gateway the baseline already created · see its health check mirror
Jellyfin's liveness probe · add your own domain · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load
Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and
the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes. The 'nfsserver' tag is required when enable_nfs is true. (e.g., ['allow-ingress', 'nfsserver']) Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Enable custom domain configuration via Kubernetes Gateway API with SSL certificates. (e.g., false) |
| `application_domains` | `[]` | **No** | List of custom domains for the application (e.g., ['jellyfin.example.com']). |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP. Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate. |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only relevant when enable_cloud_deploy is true. (e.g., 'dev') |

#### Step 1 — Configure

The baseline already has the Gateway on (`enable_custom_domain = true`, `application_domains = []`,
`reserve_static_ip = true`), so start with Step 3 to read it back. To add your own domain:

```hcl
enable_custom_domain = true
application_domains  = ["media.example.com"]   # your domain
reserve_static_ip    = true
```

#### Step 2 — Apply

**Update** (warning: `application_domains` is not update-safe). A Certificate Manager certificate for
your domain is added to the Gateway's certificate map; the Gateway IP does not change. After the
apply, create an `A` record for the domain pointing at the Gateway IP (`$GW_IP`) and browse the new
host once DNS resolves. Jellyfin serves whichever host you use; clients that discover the server
may advertise the address it learns from the request, so connect them using the host you keep.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"   # 200 once the certificate is ACTIVE
kubectl get svc "$SERVICE" -n "$NS"                                # ClusterIP, no external IP
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports
`PROGRAMMED`, and the certificate typically takes 10–60 minutes. *Verified on `App_GKE`, Group 19; not re-run on Jellyfin.*

#### Explore further

- **Turn the Gateway off** (`enable_custom_domain = false`): the Gateway, certificate and global IP
  are deleted, a regional `$SERVICE-lb-ip` is reserved, and the Service becomes an L4
  `LoadBalancer` on plain HTTP. Read the new address with `kubectl get svc "$SERVICE" -n "$NS"`.
  Turn it back on afterwards. *Code only on Jellyfin.*
- **Private only:** `service_type = "ClusterIP"` with `enable_custom_domain = false` leaves no
  external address at all; reach Jellyfin with `kubectl port-forward`. *Code only on Jellyfin.*
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway
  — new IP, new `nip.io` host, new certificate.

#### Watch out for

- **The Gateway makes Jellyfin public.** Nothing in front of it checks identity unless you
  enable IAP (Lab 20). Jellyfin's own accounts are the access control — change
  the generated password first (Task 2) and use strong passwords.
- `network_tags` is merged into a value nothing reads; changing it does nothing.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no
  certificate.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
```

Remove any DNS record you created.

---


---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** put a Google sign-in, limited to named users or groups, in front of Jellyfin.

**You will:** create an OAuth client · enable IAP on the Gateway · see an anonymous request sent to
the Google sign-in.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth
consent screen and an OAuth 2.0 client (Console only).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enable Identity-Aware Proxy (IAP) for authentication via Kubernetes Gateway. Requires enable_custom_domain or enable_cdn to be true. (e.g., false) |
| `iap_authorized_users` | `[]` | Yes | List of user emails authorized to access via IAP (e.g., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Yes | List of Google Groups authorized to access via IAP (e.g., ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Yes | OAuth client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth client secret for IAP. Required when enable_iap is true. |

**What IAP needs here.** The Gateway, which this module has by default, and an OAuth client of your
own. The support email belongs to the consent screen of that client, so there is no field for it in
the form.

#### Step 1 — External setup (Console)

1. **APIs & Services → OAuth consent screen**: configure it (type *Internal* if your project is in an
   organisation, else *External*), with your support email.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web
   application**. Create it, then edit it and add the authorised redirect URI
   `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (with the new client ID).
3. Copy the client ID and secret.

#### Step 2 — Configure

```hcl
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

Try it first **without** the client ID and secret: the plan fails with *"When enable_iap is true,
both iap_oauth_client_id and iap_oauth_client_secret must be provided …"*, and nothing is changed.
An empty list of users and groups is refused as well. Then fill everything in and **Update**.
~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$URL/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `$URL` in a browser as an authorised user: after the Google sign-in you
reach Jellyfin's own login page. A user who is not on the list sees an
access-denied page.

*Verified on `App_GKE`, Group 20; not re-run on Jellyfin.*

#### Watch out for

- The right to pass IAP is given at **project** level, so it also opens other IAP-protected apps in
  the same project to the same people.
- IAP protects only the **Gateway** path. `service_type = "NodePort"` is not behind it.
- Jellyfin's TV and mobile apps cannot complete a Google sign-in in front of the API, so IAP suits
  browser-only use.

#### Revert

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

Delete the OAuth client in the Console if you no longer need it.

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
enable_cdn         = false
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). The baseline Gateway already exists, so
only the policy is created and attached; the address does not change. ~10 minutes.

#### Step 3 — Verify

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1003 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,enableCDN)"

curl -s -o /dev/null -w "normal: %{http_code}\n" "$URL/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "$URL/health?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "$URL/health?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

*Verified on `Odoo_GKE`, Group 21; not re-run on Jellyfin.*

#### Explore further

- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`;
  the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- **The rate-based rule can ban a busy client.** A TV app browsing a large library, or several
  household devices behind one IP, send many requests quickly. Add that network to
  `admin_ip_ranges` if streaming starts failing with `429`/`403`.
- `enable_cdn` does not enable caching on GKE (the Gateway's backend policy has no CDN field); it
  only forces the Gateway path. Jellyfin's streams and API are per-user; do not cache them.

#### Revert

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
```

The policy is detached and deleted. The Gateway stays, because `enable_custom_domain = true` keeps it.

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

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads synced secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

If you also requested VPC-SC, the apply log contains a warning when the perimeter is skipped, and the platform's outputs report `vpc_sc_enabled = false` with no perimeter name — the module states what happened rather than what you asked for. Where it is created: `gcloud access-context-manager perimeters list --policy=<policy-id>` and dry-run violations under `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Verified on `App_GKE`, Group 22; not re-run on Jellyfin.*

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

2. **Scale** — for Jellyfin, don't: keep `min_instance_count = max_instance_count = 1`, because each extra replica is a separate, empty Jellyfin on its own disk (Lab 4). On other modules you would change `min_instance_count` / `max_instance_count` and click **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; the wrapper image is rebuilt with Cloud Build and the StatefulSet replaces its pod (a short gap; Jellyfin migrates its databases on `/config` at start-up). Snapshot the disk first (Lab 17).

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~jellyfin"
   kubectl get jobs,cronjobs -n "$NS"                       # your own jobs, and the files-export CronJob
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Check what is using the disk** before it fills (metadata, artwork and transcode caches grow
   with the library):

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /config; du -sh /config/* 2>/dev/null'
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Jellyfin server log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="jellyfin"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → Jellyfin Media Server - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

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
- **The libraries are gone and only the user `admin` exists:** the pod is not using the PVC at `/config`. Check `kubectl get pvc -n "$NS"` and `df -h /config` in the pod (Lab 7); `stateful_pvc_enabled` must stay `true` and `stateful_pvc_mount_path` `/config`.
- **`database is locked` or `malformed` in the Jellyfin log:** something other than the block disk is backing `/config` (a GCS or NFS mount), or two Jellyfin processes share it. Keep one replica (Lab 4) and the PVC (Lab 7).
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
and namespace **and the `/config` disk with it (Jellyfin's whole state)**, Secret Manager secrets,
GCS buckets including any media bucket you added in Lab 14,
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
| Lab 17 | Disk snapshots `jellyfin-lab-…` | `gcloud compute snapshots delete <name> --project="$PROJECT"` |
| Lab 19 | DNS `A` records for your own domain | Delete them at your DNS provider |
| Lab 20 | OAuth client and consent screen, if you created them | **APIs & Services → Credentials** |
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

### Jellyfin-specific notes for Tasks 3–6

- **`/config` is the deployment.** Users, libraries, watch history, plugins and settings all live
  on the PVC `data-$SERVICE-0`. Never disable the PVC or move its mount path (Lab 7), and
  snapshot it before upgrades (Lab 17).
- **Public from the first deploy.** The administrator `admin` already exists; change its
  generated password straight away (Task 2).
- **One replica only.** Each StatefulSet replica has its own disk and its own Jellyfin (Lab 4).
- **Media is separate.** Libraries point at whatever you mounted (Lab 14 or Lab 13); the module
  provides no media storage of its own.
- **`enable_api_key` protects nothing.** The generated key reaches the pod under a variable name
  Jellyfin does not read (Lab 3); create API keys in **Dashboard → API Keys**.
- **Tear-down.** Deleting the deployment deletes the namespace — and the `/config` disk with it —
  plus the buckets (`force_destroy`). Snapshot the disk first.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

Several of them are declared but **not forwarded** by `Jellyfin_GKE/main.tf`, so setting them has no
effect here: `database_type` (the foundation then checks its own `"POSTGRES"` default — see Lab 16),
`sql_instance_name`, `sql_instance_base_name`, `application_database_name`,
`application_database_user`, `enable_postgres_extensions`, `postgres_extensions`, `enable_redis`
(pinned off), `redis_host`, `redis_port`, `iap_support_email` (it has no effect; IAP uses your own
OAuth client, Lab 20), the seven `quota_*` sizes (Lab 8), `enable_topology_spread`, `topology_spread_strict`,
`extra_service_ports`, `container_image`, `container_image_source`, `container_build_config`,
`container_port`, `container_protocol`, `container_resources` (use `cpu_limit`/`memory_limit`),
`cloudsql_volume_mount_path`, `network_name`, `prereq_gke_subnet_cidr`,
`prereq_gke_master_cidr_override`, `enable_multi_cluster_service`, `binauthz_evaluation_mode`,
`job_execution_wait_timeout`, `job_active_deadline_seconds` and `explicit_secret_values`.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. (e.g., "Jellyfin GKE: Deploy Jellyfin self-hosted media server on GKE Autopilot.") |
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
| `application_description` | `"Jellyfin Media Server on GKE Autopilot"` | Yes | Brief description of the application's purpose. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. Use 'prebuilt' to deploy an existing image URI directly, or 'custom' to build the image from source. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image` | `""` | Yes | Image URI. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_port` | `8096` | Yes | TCP port that the Jellyfin container listens on. For Jellyfin this is always 8096 (set via Jellyfin_Common); this variable is not forwarded to App_GKE and has no effect. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits for the Jellyfin container. When set, overrides cpu_limit and memory_limit. Example: &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Not referenced — setting this variable has no effect on deployment in this application module. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not referenced — Jellyfin has no Cloud SQL database. |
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
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — Jellyfin has no SQL database; the database_type is fixed to NONE by Jellyfin_Common. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance. Not referenced — Jellyfin has no SQL database. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced — Jellyfin has no SQL database. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_database_name` | `"jellyfindb"` | Yes | Database name for Cloud SQL. Not referenced — Jellyfin has no SQL database. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"jellyfinuser"` | Yes | Database user for Cloud SQL. Not referenced — Jellyfin has no SQL database. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `enable_postgres_extensions` | `false` | Yes | Enable PostgreSQL extensions. Not referenced — Jellyfin has no SQL database. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not referenced — Jellyfin has no SQL database. |
| `enable_topology_spread` | `false` | Yes | Adds Kubernetes TopologySpreadConstraints. Not referenced — setting this variable has no effect. |
| `topology_spread_strict` | `false` | Yes | Controls the whenUnsatisfiable behaviour of the topology spread constraint. Not referenced — setting this variable has no effect. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Binary Authorization enforcement mode. Not referenced — setting this variable has no effect on deployment in this application module. |
| `backup_file` | `"backup.tar"` | Yes | Path of the files backup to restore, in this deployment's backups bucket (for example `backups/backup-<time>.tar.gz`). Read only when `enable_backup_import` is true (Lab 17). |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | Path to initialisation scripts directory. Not referenced — setting this variable has no effect on deployment in this application module. |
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
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size Jellyfin for scans and transcoding, see why it must stay at one replica, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the Jellyfin pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Lock the namespace down with a NetworkPolicy, tune shutdown and rollout timing, and keep the Gateway path working |
| Lab 7 — StatefulSet / PVC | Read the StatefulSet and `/config` disk the baseline already has, and **prove** Jellyfin survives a pod replacement |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota, and see which quota sizes this module lets you set |
| Lab 9 — Reliability | See what the reliability settings can and cannot do for a single-replica Jellyfin |
| Lab 10 — Observability | Read and tune Jellyfin's `/health` probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service with an injected URL next to Jellyfin |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share next to Jellyfin, prove files on it survive a restart, and see why Jellyfin's own state stays off it |
| Lab 14 — Cloud Storage | Mount a media bucket into Jellyfin with GCS Fuse, add a library from it, and encrypt the buckets with CMEK |
| Lab 15 — Redis Cache | See why the one Redis field on this form changes nothing for Jellyfin |
| Lab 16 — Database Backend | Confirm there is no Cloud SQL database, and see that the database settings apply green and do nothing |
| Lab 17 — Backup & Maintenance | See how the scheduled files backup covers this site without a database, and snapshot Jellyfin's `/config` disk yourself |
| Lab 18 — Custom SQL Scripts | See that custom SQL scripts have no database to run against on Jellyfin |
| Lab 19 — Access & Networking | Read back the Gateway load balancer Jellyfin is published through by default, its `nip.io` certificate and health check, and add your own domain |
| Lab 20 — Identity-Aware Proxy | Require a Google sign-in, limited to named users or groups, before anyone reaches Jellyfin, and see which clients that locks out |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
