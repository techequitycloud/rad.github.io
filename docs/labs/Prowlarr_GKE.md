---
title: "Prowlarr on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Prowlarr on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Prowlarr on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Prowlarr_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–45 minutes, most of it waiting for the Gateway
certificate (there is no image build); each feature lab 10–40 minutes; every lab end to end about
7–8 hours.

Prowlarr is an open-source indexer manager for the *arr media-automation suite (Sonarr, Radarr,
Lidarr, Readarr and others): you configure torrent trackers and Usenet indexers once in Prowlarr,
and it searches them and syncs their definitions out to each connected app. The **Prowlarr on GKE
Autopilot** module runs the official LinuxServer.io image **`lscr.io/linuxserver/prowlarr`**
unchanged — `container_image_source = "prebuilt"`, so there is no Cloud Build step; the image is
copied into Artifact Registry because `enable_image_mirroring = true` — as a single-replica
**StatefulSet** on the shared GKE Autopilot cluster, listening on port **9696**. The LinuxServer
image runs Prowlarr under the s6-overlay supervisor (PID 1) and keeps **all** of its state under
**`/config`**: its embedded SQLite databases and `config.xml` (which holds the API key and the
authentication settings). The module provisions **no Cloud SQL database, no Redis and no NFS**.
`/config` is a 20 GiB persistent disk (PVC) on the `rad-hdd-rwo` (HDD) class — a real block device,
which SQLite needs for its file locking. The app is published through a Gateway with a
Google-managed certificate on a `<a-b-c-d>.nip.io` hostname. It is a thin wrapper: the
Prowlarr-specific pieces (the image, port 9696, the `/ping` probes, the `/config` mount and a
`storage` bucket, the first administrator password and the start script that sets it) come from the
shared Prowlarr application configuration, and everything else —
networking, secrets, jobs, security and monitoring — comes from the App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not Prowlarr's
indexer features. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults, sign in to Prowlarr,
  and prove its data lives on the persistent disk. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by group
  (Lab 4 = Group 4). Several groups exist only for database-backed apps; on Prowlarr those labs
  show why their settings do nothing. After the baseline the labs are independent of each other
  and can be run in any order.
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
| Task 1 | 1 | Deploy Prowlarr with defaults, sign in as the administrator, and find every resource it created | 30–45 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Understand why Prowlarr runs exactly one replica, which sizing fields are live, and which runtime settings take effect only at creation | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Prove Prowlarr's SQLite data survives a pod deletion on the default per-pod disk, and read the StatefulSet's settings | 35 min | Already in the baseline (a 20 GiB HDD disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica SQLite app gets no PodDisruptionBudget, and what the spread settings do with one pod | 10 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share beside `/config`, prove files survive a restart, and see why Prowlarr's database must not move there | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Mount a bucket into the Prowlarr pod with GCS Fuse, write to it, and see why `/config` must never be on a bucket | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See that the module never injects Redis for Prowlarr, so `redis_auth` does nothing | 5 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand Prowlarr's "no database" configuration and which fields in this group do nothing | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See how the foundation backs up Prowlarr's disk without a database, and protect `/config` with a disk snapshot of your own as well | 15 min | Small (a disk snapshot) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See why custom SQL scripts cannot run on Prowlarr, which has no SQL database | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway load balancer Prowlarr is published through by default (`nip.io` certificate, health check, static IP) and move it to your own domain | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Prowlarr from the RAD platform, sign in as its administrator, and locate every
  resource the module provisions in the cluster and the project.
- Prove that Prowlarr's SQLite data lives on a block disk and survives a pod deletion.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back — or recognise when a setting
  does nothing on Prowlarr.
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
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Compute
  disks, Secret Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="prowlarr"           # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # Prowlarr runs as a StatefulSet (the PVC is on by default)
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

What the defaults give you: one Prowlarr pod (1 vCPU / 1 GiB) and exactly one replica
(`min_instance_count = max_instance_count = 1`); a **StatefulSet** (because
`stateful_pvc_enabled = true` and `workload_type` is left empty) with a 20 GiB disk at `/config`
using the `rad-hdd-rwo` (HDD) class; the upstream image mirrored into Artifact Registry, with no build;
no Cloud SQL database and no proxy sidecar; a Gateway with a reserved global IP, a Google-managed
certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); a
`storage` bucket and a backups bucket; and no NFS and no Redis.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Prowlarr (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. If a Prowlarr already runs on the same tenant in this project, set `application_name` (Group 3) to something else, such as `prowlarr-lab`, and update `APP` in your shell variables to match. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then copies the
   Prowlarr image into Artifact Registry and creates the first administrator password secret, the namespace, the StatefulSet — whose PVC is
   created with it — and the Gateway. There are no database or initialization jobs. On first
   start Prowlarr creates its databases and `config.xml` under `/config`. A first deploy takes
   roughly **15–30 minutes** when Services_GCP already exists.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources are
   > registered. The platform's create pipeline runs a second, Kubernetes-aware apply
   > automatically; expect two apply phases in the log. If an apply fails with *"Missing Resource
   > Identity After Update"* on the StatefulSet, run **Update** again unchanged — the baseline
   > record hit this once.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get sts,pods,pvc,svc,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a StatefulSet `$SERVICE` with one pod `$SERVICE-0` showing `1/1` (Prowlarr only — no
   proxy), a PVC `data-$SERVICE-0` of 20Gi, no jobs, and a Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Prowlarr Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Reachability.** Prowlarr's `/ping` endpoint is public and is what the probes call:

   ```bash
   curl -s "$URL/ping"                                     # {"status":"OK"}
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"       # 200
   ```

   *`/ping` returning 200 through both the Service and the Gateway was observed in the 2026-08-12
   test record; the `{"status":"OK"}` body is the one the
   module's probe description records from local container testing.*

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 9696:80` (the Service listens on 80 and forwards to the container's 9696), then
   > `curl -s http://localhost:9696/ping`.

2. **Sign in as the administrator.** At its start, before the site is public, the container switches
   on Prowlarr's forms login with the user `admin` and a generated password. The deployment's
   **Outputs** show `admin_password_secret`, the name of the Secret Manager secret that holds it:

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Open `$URL` and sign in as `admin` with that password. You can change it under **Settings →
   General → Security**. *IAP (Lab 20) adds a second gate in front.*

3. **Read the API key** — other *arr apps and scripts use it to talk to Prowlarr. It is generated
   on first start and stored in `/config/config.xml` (also shown under **Settings → General**):

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c "grep -o '<ApiKey>[^<]*' /config/config.xml"
   ```

4. **Prove the data is on the disk and survives a pod deletion:**

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /config        # /dev/… ext4, about 20G
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -li /config        # note the inode of prowlarr.db
   ```

   Add an indexer, a tag or a change of settings in the UI, then:

   ```bash
   kubectl delete pod "$SERVICE-0" -n "$NS"
   kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -li /config        # same inode for prowlarr.db
   ```

   Reload the UI: your change and your login are still there. If the new pod sits at `0/1` for a
   minute or two, it is waiting for the old pod to release the disk (Multi-Attach) — the test
   record saw exactly this and it resolved on its own. *The PVC write–restart–read mechanism is
   verified on `Odoo_GKE`, Group 7; it was not
   run on Prowlarr's own data.*

5. **See what the baseline provisioned:**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # prowlarr only
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.containers[0].image}{"\n"}'             # the Artifact Registry copy
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'tr "\0" " " < /proc/1/cmdline; echo'
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Expected: one container; an image under your project's Artifact Registry rather than
   `lscr.io`; PID 1 is s6-overlay's init (*not recorded in the baseline*); and two buckets,
   `gcs-$SERVICE-backups` and `gcs-$SERVICE-storage`. With the PVC on, nothing mounts the
   `storage` bucket — it is the fallback the module would mount at `/config` if you turned the
   PVC off, which you must not do (Lab 7).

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `Prowlarr - GKE Dashboard (…)`. Google sends a verification email to new notification addresses.

*Verified on `App_GKE`, Group 2; not re-run on Prowlarr.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/ping" >/dev/null; done`) to see request and CPU panels move.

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

**You will:** set a display name and description and find where they surface · understand why `application_name` is fixed · see what `application_version` does on a prebuilt, mirrored image.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"prowlarr"` | **No** | Application name used in resource naming. Must start with a letter and contain only lowercase letters, numbers, and hyphens (1-20 characters). (e.g., "prowlarr") |
| `application_version` | `"latest"` | Yes | Prowlarr release to run, as an exact tag of its image. 'latest' means the tested release '3.2.1.5871-ls174', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |
| `description` | see `variables.tf` | Yes | Brief description of the Prowlarr deployment's purpose. Populates the GKE workload description and platform documentation. (e.g., 'Prowlarr indexer manager') |
| `application_display_name` | `"Prowlarr"` | Yes | Human-readable application name for display purposes. (e.g., "Prowlarr") |

#### Step 1 — Configure

```hcl
application_display_name = "Lab Prowlarr"              # shows up in the dashboard title
description              = "Prowlarr lab deployment"   # the foundation's application description
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Prowlarr"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Verified on `App_GKE`, Group 3; not re-run on Prowlarr.*

#### Explore further

- **Version bump:** set `application_version` to a specific LinuxServer Prowlarr tag (check it exists at `lscr.io/linuxserver/prowlarr` first — the mirror step fails on a missing tag). There is no Cloud Build build for a prebuilt image: the module copies the tag into Artifact Registry and the StatefulSet is updated to the new reference. Confirm it with `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Prowlarr migrates its database on the next start, so snapshot the disk first (Lab 17). *The prebuilt mirror path is verified on Homepage_GKE (2026-11-18 representative run).*
- **Description:** `description` is the form's name for the application description. The wrapper passes it into the Prowlarr configuration and to the foundation; it changes no resource name and nothing inside Prowlarr. Its default is the catalogue text describing Prowlarr. *Code only.*

#### Watch out for

- The default `application_version = "latest"` means the tested release `3.2.1.5871-ls174`, so the image you get does not depend on when the mirror step ran. A moving tag can still be set by hand but is not recommended.
- Prowlarr is a single-replica StatefulSet, so a version rollout has a brief outage while `$SERVICE-0` is stopped and replaced.

#### Revert

```hcl
application_display_name = "Prowlarr"
description              = "<the default shown on the form>"
application_version      = "latest"     # only if you pinned a tag
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** understand why Prowlarr runs exactly one replica, which of the sizing fields on its form are live, and which runtime settings take effect only at creation.

**You will:** read the replica and resource settings off the live pod · change `cpu_limit` and see the pod replaced · set the load-balancer timeout · see the VPA option.
**Time:** 20 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created without deploying the actual GKE workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. VPA automatically optimizes resource requests. (e.g., false) |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas to keep running at all times. For Prowlarr, set to at least 1 to avoid cold starts during index loading. Must be less than or equal to max_instance_count. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed to run concurrently. For Prowlarr without distributed mode, 1 is typical. Must be greater than or equal to min_instance_count. (e.g., 1, 3) |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). Maximum time a request can take. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod. Prowlarr does not use Cloud SQL — this should remain false unless you are running a custom sidecar alongside Prowlarr. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the Prowlarr container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `container_image_source` | `"prebuilt"` | **No** | Determines how the container image is sourced. Use 'prebuilt' to deploy the official lscr.io/linuxserver/prowlarr image directly, or 'custom' to build the image from source. Defaults to 'prebuilt' — Prowlarr only supports the official image. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Cloud SQL Auth Proxy image tag. Not applicable — Prowlarr has no Cloud SQL database. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to the Prowlarr container. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to the Prowlarr container. Prowlarr is lightweight; 512Mi is typically sufficient. (e.g., '1Gi', '4Gi') |

**What applies here.** Prowlarr keeps its SQLite databases on a per-pod disk, so it must run
**one** replica: a second StatefulSet pod gets its own, empty disk and its own databases, and
users would see different indexers depending on which pod answered. Keep `min_instance_count =
max_instance_count = 1`. The container's size comes from the visible **`cpu_limit`** and
**`memory_limit`** fields: the wrapper passes them into the Prowlarr configuration, which builds
the container's resources from them. The hidden `container_resources` field is **not** passed on
by this wrapper, so it does nothing here. Changing `cpu_limit` or `memory_limit` replaces the pod
with the new size. `cloud_sql_proxy_version` and
`enable_cloudsql_volume` concern a database Prowlarr does not have — leave the proxy off.
`container_image_source` must stay `prebuilt`: the Prowlarr configuration ships no Dockerfile.

#### Step 1 — Configure

```hcl
timeout_seconds = 600        # load-balancer backend timeout
cpu_limit       = "2000m"    # the pod is replaced with this size (see Verify)
```

#### Step 2 — Apply

**Update**. The Gateway backend policy is updated, and the pod is replaced with the new size: the old pod stops before the new one starts, so expect a short gap. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
# CPU_LIM 2   MEM_LIM 1Gi (Autopilot can round a size up to one it allows)
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.timeoutSec}{"\n"}'   # 600
kubectl get hpa -n "$NS"                     # min 1, max 1
```

*The backend timeout is verified on `App_GKE` (Group
4); not re-run on Prowlarr. That `cpu_limit` and `memory_limit` (not `container_resources`) feed the
container, and that a change replaces the pod, is code only: read from `Prowlarr_GKE/main.tf`,
`Prowlarr_Common/main.tf` and `App_GKE/container_sizes.tf`.*

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true`. With
  `min_instance_count = 1` it applies: `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa` and the HPA
  is removed. With a single replica, the VPA's recommendations are the useful output; read them
  with `kubectl describe vpa -n "$NS"`.
- Try `container_image_source = "custom"`: the Prowlarr configuration has no Dockerfile, so the
  plan or the build fails. *Code only.*

#### Watch out for

- **Do not raise `max_instance_count` above 1.** Each extra pod gets its own disk and databases.
- `service_annotations` and `service_labels` are **create-time only** on a running StatefulSet:
  green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.

#### Revert

```hcl
timeout_seconds                 = 300
cpu_limit                       = "1000m"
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
| `environment_variables` | `{}` | Yes | Static environment variables for the Prowlarr container as key-value pairs. (e.g., &#123; QDRANT__LOG_LEVEL = "INFO" }) |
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)"      # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting.

*Verified on `App_GKE`, Group 5; not re-run on Prowlarr.*

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- **The LinuxServer variables are yours to set.** The Prowlarr configuration injects no environment of its own, so `TZ`, `PUID` and `PGID` set here reach the image's s6 init unchanged (for example `TZ = "Europe/London"` for log timestamps). Changing `PUID`/`PGID` on a running deployment makes the init re-own `/config` on the next start. *Code only; not run on Prowlarr.*
- Prowlarr itself reads none of the `LAB_*` values; they demonstrate delivery only.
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

> **Objective:** shape how Prowlarr is exposed inside the cluster and how it rolls out, and isolate the namespace with a NetworkPolicy without cutting off the traffic Prowlarr depends on.

**You will:** set the grace period and rollout timeout · enable network segmentation and prove Prowlarr still serves through the Gateway · see which of Prowlarr's outbound connections the policy allows · learn which settings in this group change nothing while the Gateway is on.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** service mesh requires Cloud Service Mesh on the cluster and is not available in RAD-managed projects; the `prereq_*` CIDRs only apply to an inline cluster (not this lab's foundation path).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. Use 'LoadBalancer' for external access to the Prowlarr web UI (the default — Prowlarr is an interactive app, not a database workload), 'ClusterIP' for internal-only cluster access, or 'NodePort'. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Use 'StatefulSet' (recommended for Prowlarr) for stable pod identity and orderly restarts, or 'Deployment' for stateless operation with GCS-backed storage. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating. Increase to allow Prowlarr to flush in-flight writes. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation. (e.g., false) |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment. Leave empty to auto-generate from application_name and tenant_id. (e.g., 'prowlarr-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. (e.g., 'None' or 'ClientIP') |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target GKE cluster. (e.g., 'primary') Not shown in the form: this setting has no effect; the platform finds the cluster by itself. |
| `prereq_subnet_cidr_override` | `""` | **No** | Override for the inline VPC primary subnet CIDR. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Override for the inline GKE pod secondary range CIDR. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Override for the inline GKE service secondary range CIDR. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

**What applies here.** Unlike most single-container apps, Prowlarr's job is **outbound**: it
queries your indexers over the internet and pushes indexer definitions to Sonarr, Radarr and the
other apps you connect. It needs no database and no Redis. The module defaults
`termination_grace_period_seconds` to 60 so Prowlarr can finish SQLite writes on shutdown.
`service_type` does not apply while the Gateway is on (the Service is `ClusterIP`).
`deployment_strategy` applies only to Deployments; Prowlarr is a StatefulSet. (Its description
still says it is not referenced, but since November 2026 the wrapper forwards it.)

#### Step 1 — Configure

```hcl
termination_grace_period_seconds = 90
deployment_timeout               = 2400
enable_network_segmentation      = true    # default-deny with explicit allow rules
```

#### Step 2 — Apply

**Update** (warning: `enable_network_segmentation` is not update-safe). A NetworkPolicy is
created and the pod template change replaces `$SERVICE-0`. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.terminationGracePeriodSeconds}{"\n"}'   # 90

# The policy did not cut off the Gateway path
curl -s "$URL/ping"                                                  # {"status":"OK"}
```

The NetworkPolicy allows the load balancer and health-check ranges, traffic inside the namespace,
DNS, and outbound **TCP 443 to any destination**. *Verified on `App_GKE`
(Group 6); not re-run on Prowlarr.*

#### Explore further

- Start a throwaway pod in another namespace and try to reach Prowlarr directly — it should time
  out: `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/ping`.
- In Prowlarr, use **Test** on an HTTPS indexer: it should still pass. An indexer or an *arr app
  reached over plain HTTP or on another port (Sonarr's 8989, Radarr's 7878) is **blocked** — the
  policy's only general egress rule is TCP 443. *Code only: read from `App_GKE/network_policy.tf`.*

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app — a new namespace means a new StatefulSet and a **new, empty disk**: your Prowlarr indexers
  and settings do not follow. Pin them only to the values you see today (`$CLUSTER`, `$NS`).
- `configure_service_mesh = true` in a RAD-managed project fails at apply with
  `RESOURCE_USAGE_RESTRICTION_VIOLATED`.
- Do not lower `termination_grace_period_seconds` below the default; a SQLite write cut off by
  `SIGKILL` is what the grace period exists to prevent.
- Leave segmentation off if Prowlarr must reach *arr apps on non-443 ports.

#### Revert

```hcl
termination_grace_period_seconds = 60
deployment_timeout               = 1800
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** prove that Prowlarr's SQLite data survives a pod deletion on the per-pod disk the baseline already has, and read the StatefulSet's settings.

**You will:** read the disk, class and fsGroup off the live StatefulSet · repeat the inode test across a pod deletion · tune the pod management and update policies · learn which settings must not change.
**Time:** 20 min · **Cost:** the baseline's 20 GiB HDD disk (already there) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Enable Persistent Volume Claim for StatefulSet. Defaults to true for Prowlarr: its embedded SQLite database at /config needs a block PVC (not GCS FUSE) for correct file locking. When true without explicit workload_type, automatically resolves to 'StatefulSet'. (e.g., true) |
| `stateful_pvc_size` | `"20Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Size the PVC to hold all Prowlarr collections plus overhead. (e.g., '20Gi', '50Gi') |
| `stateful_pvc_mount_path` | `"/config"` | **No** | Filesystem path inside the Prowlarr container where the per-pod PVC is mounted. Prowlarr keeps its embedded SQLite database here. (e.g., '/config') |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **No** | Kubernetes StorageClass for the StatefulSet PVCs. Defaults to 'rad-hdd-rwo' (HDD pd-standard; a class the module makes, because a disk of GKE's own 'standard' class cannot take the snapshot the backup needs) — Prowlarr's config/SQLite state is small with no high-IOPS need, and HDD draws from the much larger DISKS_TOTAL_GB quota instead of the tight SSD_TOTAL_GB quota. Use 'standard-rwo' (Balanced PD/SSD) or 'premium-rwo' only if you need higher IOPS. (e.g., 'rad-hdd-rwo', 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. (e.g., true) |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created and deleted. 'OrderedReady' is required for safe Prowlarr restarts. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Use 'RollingUpdate' for zero-downtime updates. (e.g., 'RollingUpdate' or 'OnDelete') |
| `stateful_fs_group` | `3000` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Prowlarr runs as UID 1000/GID 2000; fsGroup 3000 (Prowlarr Helm chart default) ensures the PVC is group-writable. Set to 0 to leave fsGroup unset. (e.g., 3000) |

**What applies here.** Prowlarr starts as a StatefulSet: `stateful_pvc_enabled` defaults to
`true` and the disk is mounted at **`/config`**, where the LinuxServer image keeps everything. The
class defaults to `rad-hdd-rwo` (HDD), which draws on the large `DISKS_TOTAL_GB` quota rather than
the small `SSD_TOTAL_GB` one. The pod's `fsGroup` defaults to `3000`; the image's s6 init re-owns
`/config` to its own `abc` user on every start, so Prowlarr can write the disk regardless. Two
descriptions in this table are copied from another module: `stateful_pvc_size` mentions
"collections" and `stateful_fs_group` claims Prowlarr runs as UID 1000/GID 2000 from a "Prowlarr
Helm chart" — neither is true of the LinuxServer image this module runs.

#### Step 1 — Configure

The persistence test needs no change. To exercise the settings that are safe on a running
StatefulSet:

```hcl
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
```

#### Step 2 — Apply

**Update**. The StatefulSet is updated in place. ~5 minutes. A StatefulSet update occasionally
fails with *"Missing Resource Identity After Update"* (a provider bug, hit once in the Prowlarr
test record); the change has usually landed — run **Update** again unchanged.

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                 # sts/$SERVICE 1/1; data-$SERVICE-0 Bound 20Gi
kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.storageClassName}{"\n"}'   # rad-hdd-rwo
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 3000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /config; ls -ln /config'
# a block-device ext4 filesystem holding prowlarr.db, logs.db and config.xml

kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- stat -c '%i %s' /config/prowlarr.db
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- stat -c '%i %s' /config/prowlarr.db   # same inode
```

*The StatefulSet + HDD PVC write–restart–read is verified on `Odoo_GKE`, Group 7; not re-run on Prowlarr. On Prowlarr the
2026-08-12 test record observed the replacement pod waiting about two minutes for the old pod
to release the disk (Multi-Attach) before it became Ready. The file names under `/config` are the
upstream image's layout and were not recorded.*

#### Explore further

- Look at what lives on the disk: `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -la /config`
  — the databases, `config.xml`, logs and Prowlarr's own scheduled backups (under **System →
  Backup** in the UI).

#### Watch out for

- **Never turn the PVC off.** With `stateful_pvc_enabled = false` the module mounts the `storage`
  bucket at `/config` through GCS FUSE instead. SQLite needs byte-range locking that object
  storage does not provide; on other LinuxServer SQLite apps in this catalogue that mount
  corrupted the database. The switch would also start Prowlarr on an empty bucket. *Code only on
  Prowlarr.*
- **Never change `stateful_pvc_mount_path`.** Anywhere other than `/config` the disk mounts, nothing
  writes to it, and the databases sit on the container layer and are lost on the next restart.
- `stateful_fs_group` is create-time only on a StatefulSet; changing
  `stateful_pvc_storage_class` or `stateful_pvc_size` later affects only **new** PVCs.
- Deleting the deployment does not delete the PVC; see Task 6.

#### Revert

```hcl
stateful_pod_management_policy = null
stateful_update_strategy       = null
```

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

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Expected: `Used` shows the single Prowlarr pod (there is no proxy sidecar) well under `Hard`.

*Verified on `App_GKE`, Group 8; not re-run on Prowlarr.*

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

> **Objective:** see why a single-replica SQLite app gets no PodDisruptionBudget, and what that means during node upgrades.

**You will:** confirm no PDB exists at one replica, whatever the PDB settings say · plan for the short outage a node drain causes.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1') |
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit pod unavailability during voluntary disruptions. |

**What applies here.** `enable_pod_disruption_budget` defaults to `true`, but the module creates
the PDB only when `max_instance_count` is above 1 — a PDB requiring one available pod out of one
would block every node drain and GKE upgrade. Prowlarr must run one replica (Lab 4), so it has no
PDB, and a node drain or Autopilot upgrade restarts it with a short outage. That is the right
trade for a single-writer database.

#### Step 1 — Configure

```hcl
pdb_min_available = "2"      # more than max_instance_count = 1
```

#### Step 2 — Apply

**Update**. The plan accepts it: the foundation's check that `pdb_min_available` is below
`max_instance_count` is skipped when `max_instance_count` is 1, because no PDB is created at all.
Nothing changes.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                       # No resources found
kubectl get sts "$SERVICE" -n "$NS" -o jsonpath='{.spec.replicas}{"\n"}'   # 1
```

*Code only: read from `App_GKE/pdb.tf` and `App_GKE/validation.tf`; the PDB itself is verified on `App_GKE` (Group 9) with two replicas.*

#### Watch out for

- Do not raise the replica count to get a PDB: two Prowlarr pods mean two separate databases.
- Plan disruptive maintenance (upgrades, version bumps) for a quiet time; the outage is the pod's
  restart time, usually under a minute.

#### Revert

```hcl
pdb_min_available = "1"
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** confirm Prowlarr's probe path satisfies the Gateway health check, tune the probes, and add an uptime check and a custom alert.

**You will:** test `/ping` the way the load balancer does · read the probes and the HealthCheckPolicy off the cluster · tune the probe timing · create an uptime check · add an alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe. Uses /ping (Prowlarr's dedicated liveness endpoint). Example: &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe. Prowlarr exposes /ping. Example: &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability. Example: &#123; enabled = true, path = "/ping", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. Prowlarr answers GET /ping with 200 (&#123;"status":"OK"}) once ready — a plain unauthenticated aliveness check, confirmed via local container testing. Example: &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Uses GET /ping (Prowlarr's public, unauthenticated health endpoint returning 200). Example: &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**What applies here.** On Prowlarr, **`startup_probe` and `liveness_probe` are the live
settings**: the wrapper passes them into the Prowlarr configuration, which the foundation reads for
the startup probe and for the liveness/readiness probes, and mirrors into the Gateway's health
check. `startup_probe_config` and `health_check_config` are forwarded too, but the foundation
ignores them when the application supplies its own probes. Both live probes default to
**`/ping`**, Prowlarr's unauthenticated aliveness endpoint: startup every 10 s after 15 s, up to 10
failures; liveness every 30 s after 30 s, 3 failures. Kubernetes accepts any `2xx` or `3xx` from a
probe, but the Gateway health check needs a **literal 200** — `/ping` returns one, so nothing
needs moving. The uptime check also defaults to `/ping`.

#### Step 1 — Configure

First measure `/ping` the way the load balancer sees it (no redirects followed):

```bash
POD_IP=$(kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.status.podIP}')
kubectl run probe-test -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  curl -s -o /dev/null -w '/ping %{http_code}\n' "http://$POD_IP:9696/ping"
curl -s -o /dev/null -w "gateway %{http_code}\n" "$URL/ping"
```

Then lengthen the startup budget (useful after a version change, when Prowlarr migrates its
database before it answers) and add monitoring:

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/ping"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 30
}
uptime_check_config = {
  enabled        = true
  path           = "/ping"       # a real endpoint that returns 200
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

**Update**. The pod template changes (`$SERVICE-0` is replaced), and an uptime check and an alert
policy are created. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe.failureThreshold}{" "}{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"\n"}'   # 30 /ping
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /ping
curl -s -o /dev/null -w "%{http_code}\n" "$URL/ping"                         # 200
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

*`/ping` returning 200 at the Service and through the Gateway was observed in the 2026-08-12
test record. The probe-to-HealthCheckPolicy mirroring, the
uptime check and the alert policy are verified on `App_GKE`
(Group 10); not re-run on Prowlarr.*

#### Explore further

- Set `health_check_config.path = "/nope"` and apply: the pod's probes do not change — proof that
  the field is ignored on this module.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host; with the Gateway on
  it probes the `nip.io` name.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped
  without an error and the default is used.
- `/ping` proves the process is up, not that your indexers work. Prowlarr's own **System →
  Status** page and its indexer tests are the functional check.

#### Revert

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/ping"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10
}
uptime_check_config = { enabled = false, path = "/ping" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (Prowlarr has no default init job) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. Prowlarr requires no default initialization; only provide jobs for custom data loading or migration tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy alongside Prowlarr (e.g., for collection snapshots or maintenance tasks). |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside Prowlarr (e.g., sidecars, helper services). Removing an entry that has a persistent_volume deletes that disk with its data. |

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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'wget -q -O - "$NGINX_URL" | head -c 60; echo'
# <!DOCTYPE html>...      (uses the image's busybox wget; not verified on the Prowlarr image)
```

*Verified on `App_GKE`, Group 11; not re-run on Prowlarr.*

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Prowlarr ships no init jobs (it creates and migrates its databases itself on start), so your list is all there is; nothing needs restating.
- A job cannot share Prowlarr's `/config` disk: a `ReadWriteOnce` disk already mounted by the running pod cannot be mounted by a Job pod as well. Load data through Prowlarr's API (`/api/v1/…` with the `X-Api-Key` header from Task 2) instead.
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

*Verified on `App_GKE`, Group 12; not re-run on Prowlarr. The 2026-08-12 test record exercised Group 12 on Prowlarr itself and saw the Cloud Build trigger created.*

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

> **Objective:** mount the shared NFS share into Prowlarr beside `/config`, prove files on it survive a pod replacement, and understand why Prowlarr's database must stay on its own disk.

**You will:** enable NFS at the default `/mnt/nfs` · write–restart–read through it · see why moving `/config` to NFS is not the answer on GKE.
**Time:** 20 min · **Cost:** none if the shared NFS server already exists; otherwise the platform provisions it · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod as a shared persistent volume. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**What applies here.** `enable_nfs` is off by default and Prowlarr does not need it: the per-pod
disk is the right home for a SQLite database, which relies on file locking that network
filesystems provide poorly. A share at `/mnt/nfs` is only useful as a drop location for files you
copy in or out; Prowlarr does not read it. Prowlarr does not use Redis, so nothing else depends on
NFS here.

#### Step 1 — Configure

```hcl
enable_nfs     = true
nfs_mount_path = "/mnt/nfs"       # never /config: the PVC owns that path
```

#### Step 2 — Apply

**Update**. The pod template gains the NFS volume and `$SERVICE-0` is replaced. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /config and /mnt/nfs
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /mnt/nfs      # an NFS filesystem
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab13-marker > /mnt/nfs/marker.txt && echo WRITE-OK'
kubectl delete pod "$SERVICE-0" -n "$NS" && kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /mnt/nfs/marker.txt   # lab13-marker
```

*The NFS mount and its write–restart–read are verified on `App_GKE`
(Group 13); not re-run on Prowlarr. The 2026-08-12 test
record lists Group 13 as passed on Prowlarr, at a time when the platform still provisioned the NFS
server for this module.* `kubectl exec` runs as root in this image; whether Prowlarr's own `abc`
user can write the share has not been measured.

#### Explore further

- Set `nfs_mount_path = "/config"`: the plan fails — the PVC and the NFS share cannot both mount
  `/config`.

#### Watch out for

- Do **not** move Prowlarr's database to NFS by turning the PVC off: you would trade a block disk
  for a network filesystem and start from an empty share.
- `nfs_instance_name` pins a specific NFS VM instead of auto-discovering the Services_GCP one;
  `nfs_volume_name` and `nfs_instance_base_name` only rename things.

#### Revert

```hcl
enable_nfs = false
```

The marker file stays on the share (`/share/<SERVICE>`); it is removed when the deployment is
deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create in addition to the Prowlarr storage bucket. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. The Prowlarr storage bucket is automatically added; use this for additional volumes. |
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
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # writable by the image's abc user (LinuxServer default 911 when PUID/PGID are unset)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=911", "gid=911", "file-mode=0664", "dir-mode=0775"]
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves it.

*Verified on `App_GKE`, Group 14; not re-run on Prowlarr. The 2026-08-12 test record lists Group 14 as passed on Prowlarr.*

#### Explore further

- `kubectl exec` runs as root in this image, so the write test proves the mount, not Prowlarr's access; the `uid`/`gid` options are what make it writable for Prowlarr's processes. The uid is the LinuxServer default, *not measured on Prowlarr* — check it with `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- id abc`.
- **Never mount a bucket at `/config`.** SQLite needs byte-range locking that GCS FUSE does not provide. A plan-time check also refuses a second volume on a path the PVC owns.
- The module's own `storage` bucket (`gcs-$SERVICE-storage`) is the one it would mount at `/config` if the PVC were off; leave it unused.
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

> **Objective:** see that the module never injects Redis for Prowlarr, so the one Redis field on its form does nothing.

**You will:** confirm there are no `REDIS_*` variables in the pod · learn why `redis_auth` is inert here.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `redis_auth` | `""` | Yes | Redis authentication password. Not applicable to Prowlarr. Forwarded to foundation module for compatibility. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**What applies here.** Prowlarr does not use Redis. The wrapper passes `enable_redis = false` to
the foundation unconditionally, and the other Redis fields are hidden, so the only one on the form,
`redis_auth`, has nothing to authenticate: setting it changes nothing.

#### Step 1 — Configure

Nothing to change.

#### Step 2 — Apply

None.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c '^REDIS_'   # 0
```

*Code only: read from `Prowlarr_GKE/main.tf`. The Redis injection itself is verified on `App_GKE`
(Group 15).*

#### Watch out for

- A value in `redis_auth` is stored in the deployment's settings but never reaches a resource.

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand Prowlarr's "no database" configuration and which fields in this group do nothing.

**You will:** confirm there is no Cloud SQL database, user or proxy · learn why every field in this group is inert on Prowlarr · see that the foundation's guards do not protect you here.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — Prowlarr has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_mysql_plugins` | `false` | Yes | Enable MySQL plugins. Not referenced — Prowlarr has no SQL database. (e.g., false) |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not referenced — Prowlarr has no SQL database. |
| `enable_auto_password_rotation` | `false` | Yes | Enable automated database password rotation. Not applicable — Prowlarr has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation event. Not applicable — Prowlarr has no SQL database. |
| `db_password_env_var_name` | `""` | Yes | Additional env var to expose the database password. Not applicable — Prowlarr has no SQL database. |
| `db_name` | `"prowlarrdb"` | Yes | Not referenced — Prowlarr has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"prowlarruser"` | Yes | Not referenced — Prowlarr has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** Prowlarr's databases are SQLite files on `/config`, and the Prowlarr
configuration fixes the foundation's database type to `NONE`. The foundation therefore creates no
Cloud SQL database, no user, no password secret, no proxy sidecar and no database jobs. Every field
in this group — `db_name` (`prowlarrdb`), `db_user` (`prowlarruser`), `database_password_length`,
the MySQL plugin pair, rotation and the `db_*_env_var_name` aliases — has nothing to act on. The
wrapper does forward `db_name` and `db_user` to the foundation, but only as names for a database
that is never created.

#### Step 1 — Configure

Nothing to change. Do **not** turn on `enable_auto_password_rotation` (or, in Group 4,
`enable_cloudsql_volume`) to see a plan error: on other "no database" modules the foundation
refuses them at plan time, but on Prowlarr those checks do not fire.

#### Step 2 — Apply

None.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # prowlarr only — no cloud-sql-proxy
kubectl get jobs -n "$NS"                                                                        # no db-* jobs
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"          # no db-password secret
```

*A single `1/1` container was observed in the 2026-08-12 test record. The "no database" path itself is verified on Homepage_GKE (2026-11-18 representative
run).* *Code only: `Prowlarr_GKE` does not pass `database_type` to the foundation, so the
foundation's plan-time "not NONE" checks compare against its own default and do not fire here.*

#### Watch out for

- The settings are accepted and stored but do nothing. Ignore this group on Prowlarr.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see how the foundation backs up Prowlarr's disk without a database, and protect `/config` with a disk snapshot of your own as well.

**You will:** find the `files-export` CronJob · set how long its archives are kept · snapshot the
`/config` disk. **Time:** 15 min · **Cost:** a disk snapshot (pennies per GB-month) ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated backups (e.g., '0 2 * * *' for daily at 2am). Leave empty to disable. |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Enable automatic import of a backup during deployment. (e.g., false) |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"tar"` | Yes | Backup file format. (e.g., 'tar') |
| `backup_file` | `"backup.tar"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What applies here.** Prowlarr has no Cloud SQL database, so the foundation creates no `db-export`
CronJob. In its place it creates the CronJob `$SERVICE-files-export`, on `backup_schedule`. Each run
takes a snapshot of the disk behind `/config` (`data-$SERVICE-0`) while Prowlarr runs, makes a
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
Prowlarr starts, never unpacks over files and does its work once. Do not turn it on for a site that
is in use: the step stops with an error on a disk that already holds files, and the pod does not
start. It reads from the backups bucket only (`backup_source = "gcs"`); `backup_format` is not read
by it, and `backup_uri` is declared on this module's form but never passed to the foundation.

The disk of this module is of the storage class `rad-hdd-rwo` by default: a hard disk
(`pd-standard`) in a class the foundation makes, because a disk of GKE's own class `standard` cannot
take the snapshot. A site made before this change keeps its `standard` disk, and its backup job
fails with a message that ends "THIS SITE HAS NO BACKUP"; see the [module
guide](../modules/Prowlarr_GKE.md). The snapshot backup of a new `rad-hdd-rwo` disk was run on
Radicale, not on Prowlarr; look at the first scheduled run: `kubectl get jobs -n "$NS" -l
job-type=files-export`.

*Read from the foundation's code (the [App_GKE guide](../modules/App_GKE.md), Group 17, describes
it); not run on Prowlarr.*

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

**Protecting Prowlarr.** The scheduled backup above already puts this disk into the backups bucket;
what follows is a second copy at a moment you choose. Prowlarr makes its own scheduled backups (zip
files under `/config`, listed in **System → Backup**), but they sit on the same disk. Snapshot the
disk that holds `/config` — databases, `config.xml` and those backups together:

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "prowlarr-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
gcloud compute snapshots list --project="$PROJECT" --filter="name~prowlarr-lab"
```

A snapshot of a running SQLite database is crash-consistent. For a clean copy, stop Prowlarr
first (`kubectl scale sts "$SERVICE" -n "$NS" --replicas=0`), snapshot, then scale back to 1. You
can also download a backup zip from **System → Backup** in the UI and keep it off the cluster.
*Code only.*

#### Watch out for

- The backups bucket is deleted with the deployment, and the scheduled archives with it: copy the
  ones you want to keep somewhere else first.
- Snapshots are **not** deleted with the deployment — delete them yourself (Task 6).
- A manual `kubectl scale` is undone by the next **Update**, which restores one replica.

#### Revert

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** see why custom SQL scripts cannot run on Prowlarr.

**You will:** learn why every field in this group is inert on Prowlarr.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. Not applicable to Prowlarr (no SQL database). (e.g., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts. Not applicable to Prowlarr. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. Not applicable to Prowlarr. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user. Not applicable to Prowlarr. (e.g., false) |

**What applies here.** The custom-SQL job runs `.sql` files against the app's Cloud SQL database.
Prowlarr has none — its data is in SQLite files inside the pod — so the foundation creates no job
whatever these fields say. *Code only: `Prowlarr_GKE` does not pass `database_type` to the
foundation, so the foundation's plan-time "not NONE" checks compare against its own default and do
not fire here.*

#### Step 1 — Configure

Nothing to change. To change Prowlarr's data, use its UI or its REST API (the API key is under
**Settings → General**).

#### Step 2 — Apply

None.

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS" | grep -c custom-sql      # 0
```

#### Watch out for

- Never point a SQL tool at `/config/prowlarr.db` while Prowlarr is running; SQLite's locking only
  protects processes that use it correctly, and a half-applied change has no rollback here.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** understand the Gateway API global load balancer Prowlarr is published through by default — its `nip.io` certificate, health check and static IP — and move it to your own domain.

**You will:** read back the Gateway the baseline already created · confirm its health check gets a 200 · add your own domain · learn what renaming the static IP and turning the Gateway off do.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes. The 'nfsserver' tag is required when enable_nfs is true. (e.g., ['allow-ingress', 'nfsserver']) Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Enable custom domain configuration via Kubernetes Gateway API with SSL certificates. (e.g., false) |
| `application_domains` | `[]` | **No** | List of custom domains for the application (e.g., ['prowlarr.example.com']). |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP. Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate. |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only relevant when enable_cloud_deploy is true. (e.g., 'dev') |

**What applies here.** The baseline already has the Gateway on (`enable_custom_domain = true`,
`application_domains = []`, `reserve_static_ip = true`), and the 2026-08-12 test record saw
the Gateway answer `200` with the `/ping` health check. `network_tags` is computed by the foundation but no resource reads it, so it
changes nothing; despite its description, NFS does not need the `nfsserver` tag.

#### Step 1 — Configure

To add your own domain:

```hcl
enable_custom_domain = true
application_domains  = ["prowlarr.example.com"]   # your domain
reserve_static_ip    = true
```

#### Step 2 — Apply

**Update**. A Certificate Manager certificate for your domain is added to the Gateway's
certificate map; the Gateway IP does not change. After the apply, create an `A` record for the
domain pointing at the Gateway IP (`$GW_IP`). Prowlarr needs no base-URL setting for this; it
serves whichever host you use. *Code only.*

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath = the liveness path
curl -s "https://$HOST/ping"                                           # {"status":"OK"}
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports
`PROGRAMMED`, and the certificate typically takes 10–60 minutes. A Gateway that keeps answering
`503` while the pod is Ready is the health check failing — see Lab 10. *Custom domains and
static-IP renaming are verified on `App_GKE` (Group 19); not
re-run on Prowlarr.*

#### Explore further

- **Turn the Gateway off** (`enable_custom_domain = false`): the Gateway, certificate and global IP are deleted, a regional `$SERVICE-lb-ip` is reserved,
  and the Service becomes an L4 `LoadBalancer` on plain HTTP port 80. Read the address with
  `kubectl get svc "$SERVICE" -n "$NS"`; Prowlarr passwords and the API key then cross the
  internet unencrypted.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the
  Gateway — new IP, new `nip.io` host, new certificate.

#### Watch out for

- Switching the Gateway on or off changes the public address; update bookmarks and the Prowlarr
  server address configured in any *arr app or script that calls it.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no
  certificate.
- `gateway_backend_stage` matters only with Cloud Deploy (Lab 12).

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Remove any DNS record you created.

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

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Prowlarr's own login page, so users sign in twice. A user not on the list sees an IAP access-denied page.

*Verified on `App_GKE`, Group 20; not re-run on Prowlarr.*

#### Explore further

- Sonarr, Radarr and other apps that call Prowlarr's API through the public address cannot complete a Google sign-in. With IAP on they stop working unless they reach Prowlarr inside the cluster or send IAP credentials. *Code only.*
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

`curl` to `https://$HOST/ping` returns `{"status":"OK"}` again. Delete the OAuth client in the Console if you no longer need it.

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

**Update** (warning: `enable_cloud_armor` is not update-safe). The Gateway is already active in the baseline, so the policy is attached to its backend. ~10 minutes.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/ping"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

*Verified on `App_GKE`, Group 21; not re-run on Prowlarr.*

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/ping"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- Prowlarr's own API traffic (from *arr apps calling the public address) counts towards the rate-based rule; an app that syncs often from one IP can be throttled. *Code only.*
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. If you turn the Gateway off (Lab 19 *Explore further*), the L4 Service IP is not protected.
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

kubectl rollout restart "$WL" -n "$NS"   # the restarted pod reads its secrets again, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

If you also requested VPC-SC, the apply log contains a warning when the perimeter is skipped, and the platform's outputs report `vpc_sc_enabled = false` with no perimeter name — the module states what happened rather than what you asked for. Where it is created: `gcloud access-context-manager perimeters list --policy=<policy-id>` and dry-run violations under `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Verified on `App_GKE`, Group 22; not re-run on Prowlarr.*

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

2. **Keep one replica.** Prowlarr is a single-writer SQLite app on a per-pod disk, so leave `min_instance_count = max_instance_count = 1` (Lab 4). Other modules **scale** by changing `min_instance_count` / `max_instance_count` and clicking **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; the new tag is copied into Artifact Registry (no build) and `$SERVICE-0` is replaced (a short gap). Prowlarr migrates its database on start; snapshot the disk first (Lab 17). Prowlarr's own in-app updater is not the way to upgrade a container — the next pod start runs the image's version again.

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # the files-export CronJob, and jobs you added (Lab 11)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Inspect the database** — Prowlarr's databases are SQLite files on the disk:

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'ls -l /config/*.db; df -h /config'
   ```

   Watch the disk's free space; an update with a larger `stateful_pvc_size` grows it. It cannot shrink.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # s6 init lines, then Prowlarr's own log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="prowlarr"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → Prowlarr - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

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

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path returns a literal 200 at the pod (Lab 10, Step 1).
- **Data disappeared after a restart:** check `kubectl exec … -- df -h /config` shows a block device and `stateful_pvc_mount_path` is `/config` (Lab 7).
- **The new pod sits at `0/1` after a restart or update:** `kubectl describe pod` shows `Multi-Attach error` while the old pod still holds the `ReadWriteOnce` disk. Wait; the 2026-08-12 test record saw it clear by itself in about two minutes.
- **Indexer tests fail but `/ping` is fine:** Prowlarr is up and the problem is outbound — check `enable_network_segmentation` (Lab 6 allows only TCP 443 out), Cloud NAT, or the indexer itself.
- **Trying Prowlarr on Cloud Run:** there is no `Prowlarr_CloudRun` module. Its exclusion was recorded under Cloud Run's gen1 (gVisor) sandbox, where the image's s6 init produced no output; every Cloud Run module now defaults to gen2, where a sibling LinuxServer image boots, and Prowlarr has not been re-tested there. Use this GKE module.
- **The pod restarts with `terminated Completed exit 0`:** s6 traps the probe's SIGTERM and exits cleanly, so a probe kill looks like a normal exit; read the probe path and Lab 10.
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
and namespace, the StatefulSet, any Secret Manager secrets, GCS buckets, Kubernetes Jobs,
the Gateway and static IPs, the Cloud Armor policy, and monitoring objects. Prowlarr has no Cloud
SQL database, so there is no database or user to drop. Resources owned by **Services_GCP**
(the VPC, GKE cluster, shared Cloud SQL, NFS server, registry) are managed separately and are
not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Job `lab-cron-manual` | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 17 | Disk snapshots `prowlarr-lab-*` | `gcloud compute snapshots delete <name> --project="$PROJECT"` |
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

**Prowlarr-specific teardown notes.** Prowlarr's indexers, app connections, API key and history
exist only on the disk `data-$SERVICE-0`. Download a backup from **System → Backup** or snapshot
the disk (Lab 17) before you delete anything, and delete your `prowlarr-lab-*` snapshots when you
no longer need them. Remove the Prowlarr connection from any *arr app that pointed at this
deployment.

- **First administrator.** Sign in as `admin` (Task 2). A site that already has a sign-in is not
  changed. A site that had none gets this one at its next start.
- **The generated password does not sign in:** it is the *first* password. The deployment
  never changes an existing account, and the secret does not follow a password you choose in
  Prowlarr.


## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. (e.g., "Prowlarr GKE: Deploy Prowlarr indexer manager on GKE Autopilot.") |
| `module_documentation` | see `variables.tf` | **No** | The URL to the module documentation. |
| `module_dependency` | `["Services_GCP"]` | **No** | Specify the names of the modules this module depends on in the order in which they should be deployed. (e.g., ["Services_GCP"]) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Specify the module services. |
| `credit_cost` | `40` | **No** | Specify the module cost. (e.g., 50) |
| `require_credit_purchases` | `false` | **No** | Set to true to require credit purchases to deploy this module. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Set to true to enable the module to be available to all platform users. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | The Service Account used by terraform to create resources in the destination project. (e.g., "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image` | `""` | Yes | Image URI. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_port` | `9696` | Yes | TCP port that the Prowlarr container listens on. For Prowlarr this is always 9696 (set via Prowlarr_Common); this variable is not forwarded to App_GKE and has no effect. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits for the Prowlarr container. When set, overrides cpu_limit and memory_limit. Example: &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Not referenced — setting this variable has no effect on deployment in this application module. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not referenced — Prowlarr has no Cloud SQL database. |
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
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — Prowlarr has no SQL database; the database_type is fixed to NONE by Prowlarr_Common. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance. Not referenced — Prowlarr has no SQL database. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced — Prowlarr has no SQL database. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_database_name` | `"prowlarrdb"` | Yes | Database name for Cloud SQL. Not referenced — Prowlarr has no SQL database. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"prowlarruser"` | Yes | Database user for Cloud SQL. Not referenced — Prowlarr has no SQL database. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `enable_postgres_extensions` | `false` | Yes | Enable PostgreSQL extensions. Not referenced — Prowlarr has no SQL database. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not referenced — Prowlarr has no SQL database. |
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
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Understand why Prowlarr runs exactly one replica, which sizing fields are live, and which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic |
| Lab 7 — StatefulSet / PVC | Prove Prowlarr's SQLite data survives a pod deletion on the default per-pod disk, and read the StatefulSet's settings |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | See why a single-replica SQLite app gets no PodDisruptionBudget, and what the spread settings do with one pod |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share beside `/config`, prove files survive a restart, and see why Prowlarr's database must not move there |
| Lab 14 — Cloud Storage | Mount a bucket into the Prowlarr pod with GCS Fuse, write to it, and see why `/config` must never be on a bucket |
| Lab 15 — Redis Cache | See that the module never injects Redis for Prowlarr, so `redis_auth` does nothing |
| Lab 16 — Database Backend | Understand Prowlarr's "no database" configuration and which fields in this group do nothing |
| Lab 17 — Backup & Maintenance | See how the foundation backs up Prowlarr's disk without a database, and protect `/config` with a disk snapshot of your own as well |
| Lab 18 — Custom SQL Scripts | See why custom SQL scripts cannot run on Prowlarr, which has no SQL database |
| Lab 19 — Access & Networking | Read back the Gateway load balancer Prowlarr is published through by default (`nip.io` certificate, health check, static IP) and move it to your own domain |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
