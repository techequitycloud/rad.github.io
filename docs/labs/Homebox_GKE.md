---
title: "Homebox on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Homebox on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Homebox on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Homebox_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the first
deploy and the `nip.io` certificate; each feature lab 15–40 minutes; every lab end to end about
9–10 hours.

Homebox is an open-source home-inventory system: you record items, locations, labels, warranties
and receipts, and attach photos and documents to them. The **Homebox on GKE Autopilot** module
runs it as a Kubernetes Deployment on the shared GKE Autopilot cluster, listening on port 7745,
with a Cloud SQL Auth Proxy sidecar to Cloud SQL for PostgreSQL 15 and, by default, a Gateway API
load balancer with a Google-managed `nip.io` certificate in front. It is a thin wrapper. The
Homebox-specific pieces come from the shared Homebox application configuration: the official
prebuilt image `ghcr.io/sysadminsmedia/homebox` (mirrored into Artifact Registry, no build);
`HBOX_DATABASE_DRIVER = "postgres"` (Homebox otherwise uses an embedded SQLite file); the
`gcs-<service>-data` bucket mounted at `/data` with the GCS Fuse CSI driver for photos and
attachments; the `db-init` job that creates the database role and database; and one generated
secret, `HBOX_AUTH_API_KEY_PEPPER`. The GKE wrapper adds `HBOX_DATABASE_SSL_MODE = "disable"`
(the proxy sidecar serves plain PostgreSQL on loopback) and maps the platform's database variables
onto Homebox's own names (`HBOX_DATABASE_HOST`, `_PORT`, `_USERNAME`, `_PASSWORD`, `_DATABASE`).
Everything else — networking, secrets, jobs, backups, security and monitoring — comes from the
App_GKE foundation.

**Where the state lives, and why the SQLite locking rules do not apply.** Homebox's records live in
PostgreSQL. Only photos and attachments land on `/data` — the GCS Fuse bucket by default, or a
per-pod disk if you switch to a StatefulSet (Lab 7). They are whole-file writes, which object
storage handles well; the byte-range locking that SQLite and similar stores need over network
storage never arises. The first account of a new site is created before the site is public.

This lab is about operating the **GKE module and the Google Cloud platform**, not Homebox's own
features. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert.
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
| Task 1 | 1 | Deploy Homebox with defaults, sign in, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see, pin the Homebox version, and understand which identity fields are immutable | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Set Homebox's own environment variables and secrets, isolate the namespace with a NetworkPolicy, and tune shutdown and rollout timing | 30 min | No | None |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Move Homebox's `/data` from the bucket to a per-pod disk on a StatefulSet and **prove** a photo survives a pod replacement | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Keep Homebox available during node upgrades with a PodDisruptionBudget, spread replicas across zones, and run your own SQL scripts | 30 min | Yes (a second pod) | You stage one bucket (SQL scripts only) |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune Homebox's `/api/v1/status` probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Chain your own Jobs after Homebox's `db-init`, add a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Turn on the shared NFS mount (which Homebox does not need) and prove files on it survive a restart | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Add a bucket and a GCS Fuse mount without losing Homebox's `/data` photo mount, prove a photo reaches the bucket, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Turn Redis on and see exactly which variables reach the pod — and that Homebox reads none of them | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | See the `HBOX_DATABASE_*` aliases Homebox depends on, add an extension, and run a real password rotation | 40 min | Small (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the backup CronJob, run a backup on demand, see what it holds besides the database, and see which file a restore actually reads | 25 min | Small (backup bucket) | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the Gateway API load balancer Homebox already runs behind, move it to your own domain, and control its static IP | 30 min | Yes (global LB + IP, already in the baseline) | Own domain optional (DNS record) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Homebox from the RAD platform, sign in, and locate every resource the
  module provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed Kubernetes object, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use, and the ones that apply only when
  the workload is created.
- Operate, observe, troubleshoot and tear down the deployment.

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
export APP="homebox"            # application_name (Group 3) — change if you chose another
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
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` and `DB_SECRET` are empty until the first deploy has finished; re-run the
block after Task 1. Task 1 adds `HOST` and `URL` (the public HTTPS address). Several labs below
were written for the foundation's generic form and refer to `LB_IP`; on this module the
equivalent is the Gateway address, so Task 1 also sets `LB_IP` to it.

The Homebox image has no `curl` or `python3`. For HTTP checks from inside the cluster, these labs
use a throwaway `curlimages/curl` pod; the app container's own BusyBox `wget` also works for a
quick look.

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

What the defaults give you: one Homebox pod (1 vCPU / 512 MiB) under an HPA with
`max_instance_count = 1` (`min_instance_count = 0` still runs one pod — the foundation never
schedules fewer than one); a Deployment (`workload_type = "Deployment"`) with the `RollingUpdate`
strategy, because no NFS is mounted; a Cloud SQL Auth Proxy sidecar, so Homebox reaches
PostgreSQL on `127.0.0.1` without TLS; the `gcs-<service>-data` bucket mounted at `/data` through
the GCS Fuse sidecar; a Gateway with a reserved global IP, a Google-managed certificate and a
`<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); a PostgreSQL database
and user named after the service; the database-password and `HBOX_AUTH_API_KEY_PEPPER` secrets in
Secret Manager; the foundation's `gcs-<service>-backups` bucket; and a nightly database-export
CronJob, which also copies the `data` bucket (Lab 17). NFS and Redis are off.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Homebox (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, mirrors the Homebox
   image into Artifact Registry (there is no build), creates the secrets, the namespace, the
   Kubernetes Secrets synced from Secret Manager and the buckets, and runs the one-shot jobs: the
   foundation's `db-create`, then Homebox's `db-init` (role and database). Finally it creates the
   Deployment and the Gateway. Homebox creates its own tables on first start. A first deploy takes
   roughly **20–35 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites** so
   `NS`, `SERVICE`, `PREFIX` and `DB_SECRET` are populated, then list what is in the namespace and
   find the public address:

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   Expect a Deployment `$SERVICE` whose pod has the `homebox` and `cloud-sql-proxy` containers
   and the GCS Fuse sidecar Ready (3/3 in the tested round), a completed `…-db-init` job, a
   CronJob `…-db-export`, and a Gateway `${PREFIX}-gateway`. The Gateway is the only public entry
   point: with it on, the Homebox Service is created as `ClusterIP` even though `service_type`
   defaults to `LoadBalancer`. A fresh Gateway can return `404`/`502` or refuse TLS for
   5–15 minutes after it reports `PROGRAMMED`, and the `nip.io` certificate typically takes
   10–60 minutes to become `ACTIVE`; wait before diagnosing anything. One pod restart in the first
   minute is the known proxy start-up race, not a fault.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Check the probe path the way kubelet and the Gateway call it.** The liveness probe (which
   also becomes the Gateway health check) is `/api/v1/status`, a public endpoint. The Gateway needs
   a **literal 200** there, so ask the pod directly first, then through the Gateway:

   ```bash
   POD_IP=$(kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].status.podIP}')
   kubectl run hb-probe -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.11.1 -- \
     curl -s -o /dev/null -w '%{http_code}\n' "http://$POD_IP:7745/api/v1/status"     # 200
   curl -s "$URL/api/v1/status"; echo                                                 # JSON with the version
   ```

   *In the 2026-09-11 record `/api/v1/status` returned version `v0.26.2` over an L4 `LoadBalancer`;
   the Gateway path was not measured.* If the Gateway answers **503** while the pod is Ready, read
   Lab 10.

2. **Sign in** with the address `admin@example.com` with the generated password, then change it:

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~homebox.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Strangers cannot create an account. People can still join with an invitation link.

3. **Check how Homebox reaches its database and where photos go.**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'echo DRIVER=$HBOX_DATABASE_DRIVER HOST=$HBOX_DATABASE_HOST PORT=$HBOX_DATABASE_PORT SSL=$HBOX_DATABASE_SSL_MODE DB=$HBOX_DATABASE_DATABASE'
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'mount | grep " /data "'
   ```

   Expect `DRIVER=postgres`, `HOST=127.0.0.1` (the proxy sidecar), `SSL=disable`, and a database
   named after the service; `/data` is a `fuse` mount of the `data` bucket.

4. **Prove a photo reaches the bucket.** Create a location and an item, attach a photo, then:

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-data/" | tail -5
   ```

   The attachment appears as an object. *Not run in the reused records.*

5. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$APP" --format="value(name)"
   # the DB password plus secret-<tenant-prefix>-homebox-api-key-pepper
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   # gcs-$SERVICE-data and gcs-$SERVICE-backups
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Do not rotate `HBOX_AUTH_API_KEY_PEPPER`.** Homebox peppers stored API keys with it; a new
   value invalidates every key already issued.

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
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. (e.g., &#123; environment = "dev", team = "platform" }) |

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
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
```

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `App_GKE Application - GKE Dashboard (…)`. Google sends a verification email to new notification addresses.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/api/v1/status" >/dev/null; done`) to see request and CPU panels move.

#### Watch out for

- Labels must be lowercase keys/values (GCP label rules). An invalid label fails the apply on the first GCP resource that rejects it.
- `support_users` is for Google Cloud alerting only. It creates no Homebox account; access to the app is controlled by IAP (Lab 5) and Homebox's own sign-in.

#### Revert

```hcl
support_users   = []
resource_labels = {}
```

Reverting deletes the channels, alerts and dashboard (unless another monitoring feature — an uptime check or `alert_policies` — keeps monitoring switched on).

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** Change what operators see about the application without disturbing any resource name, and know which identity field must never change.

**You will:** set a display name and description and find where they surface · understand why `application_name` is fixed · pin `application_version` to a Homebox release.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"homebox"` | **No** | Internal identifier for the application. (e.g., 'homebox', 'homebox-analytics') |
| `application_display_name` | `"Homebox"` | Yes | Human-readable name for the application. (e.g., 'Homebox', 'Homebox Analytics') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Homebox on GKE') |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image (e.g., 'latest', '2.1.0'). Homebox publishes a genuine 'latest' tag. |

#### Step 1 — Configure

```hcl
application_display_name = "Lab Homebox"                       # shows up in the dashboard title
application_description  = "Homebox lab deployment"            # documentation only
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab GKE App"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

The display name is not passed to Homebox itself; the Homebox web UI is unchanged.

#### Explore further

- **Version pin:** set `application_version = "<a Homebox release tag>"` (a tag published for `ghcr.io/sysadminsmedia/homebox`; the default is `latest`). There is no build: the image is mirrored and the pod rolls. Confirm with `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'` and `curl -s "$URL/api/v1/status"`, which reports the running version. *Prebuilt delivery verified on Homepage (2026-11-18 representative run).*

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded
  in every resource name; a change creates a new namespace, database, bucket and secrets and
  orphans the old ones, photos included.
- Homebox migrates its schema when it starts, so a new version changes the database. Take a
  backup (Lab 17) and a copy of the `data` bucket first; moving back to an older version is not
  guaranteed to work.
- The baseline uses `RollingUpdate`, so the new pod starts before the old one stops; both briefly
  share the database and the bucket.

#### Revert

```hcl
application_display_name = "Homebox"
application_description  = "<the module default from variables.tf>"
application_version      = "latest"     # or keep your pinned tag
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many pods run and how big they are, choose between horizontal (HPA) and vertical (VPA) autoscaling, and learn which runtime settings are applied only when the workload is created.

**You will:** raise the HPA floor and ceiling and watch a second pod appear · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see the plan refuse VPA with a minimum above 1.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false to provision supporting infrastructure only. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA). Recommended for GKE Autopilot clusters to reduce cost. |
| `container_image_source` | `"custom"` | **No** | `custom` adds the start script that creates the first account of a new site. `prebuilt` runs the official image without it: anybody can then register. |
| `min_instance_count` | `0` | Yes | Minimum number of pod replicas. Sets the HPA minReplicas field. (e.g., 1, 2) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed. Sets the HPA maxReplicas field. (e.g., 10, 20) |
| `container_image` | `""` | Yes | Image URI deployed to GKE. (e.g., 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `7745` | Yes | TCP port that the application listens on inside the container. Homebox defaults to 7745. |
| `container_resources` | see `variables.tf` | Yes | CPU/Mem limits for the Homebox container. Example: &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds the load balancer waits for a backend pod response. Valid range: 0–3600. (e.g., 300) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Dockerfile/Context for custom builds. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. Recommended to avoid registry rate limits. |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod for secure Unix socket connections to Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |
| `workload_type` | `"Deployment"` | **No** | Kubernetes workload controller type. Use 'Deployment' for stateless workloads (default for Homebox). |

#### Step 1 — Configure

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Step 2 — Apply

**Update**. The HPA is updated in place and scales the Deployment to 2 pods within a minute or two. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: the HPA shows `2/5` and two pods run. The resource columns show the sizes you set (Autopilot can round a size up to one it allows): the pods are replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`); the linked record is older.*

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` while `min_instance_count = 2`. The update fails at plan with *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Then try `min_instance_count = 1` with VPA on: it applies, `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`, and `kubectl get hpa -n "$NS"` shows **No resources found**.
- **Prebuilt image:** this module already runs the prebuilt Homebox image
  (`container_image_source = "prebuilt"`); leave `container_image` empty to use it at the
  `application_version` tag. `container_build_config` is used only with `custom`, and the Homebox
  configuration ships no Dockerfile, so do not switch to `custom`. *Prebuilt delivery verified on
  Homepage (2026-11-18 representative run).*

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `max_instance_count` × the DB connections per pod must stay under Cloud SQL's `max_connections`.
- Several Homebox pods share the database and the `data` bucket, so two replicas are safe in
  principle; that was not tested on this module. On a StatefulSet (Lab 7) each pod gets its **own**
  disk, so photos would split between pods — keep one replica there.
- `container_port` must stay `7745`, where Homebox listens.

#### Revert

```hcl
min_instance_count = 0
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

The HPA scales back to one pod.

#### Also in this group — `workload_type`

`workload_type` chooses the Kubernetes controller: `"Deployment"` (the module default — one shared
`/data` bucket for every pod) or `"StatefulSet"` (a per-pod disk, Lab 7). It is not update-safe:
changing it deletes the workload and creates the other kind. Leave it at `"Deployment"` here; Lab 7
sets it together with `stateful_pvc_enabled`, because setting the disk without it fails the plan.

---

### Lab 5 — Identity-Aware Proxy (Group 5)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (`enable_custom_domain = true`, which is this module's default); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access Homebox. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. (e.g., ['group:engineering@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. Required when enable_iap is true. |
| `iap_support_email` | `""` | Yes | Support email shown on the IAP consent screen. Required when enable_iap is true. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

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

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Homebox's own sign-in page. A user not on the list sees an IAP access-denied page.

#### Explore further

- IAP sits in front of everything, including Homebox's API. Homebox's mobile apps and scripts using Homebox API keys have no Google identity, so they get the IAP redirect instead of an answer.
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

### Lab 6 — GKE Backend & Cluster (Group 6)

> **Objective:** give Homebox its own settings and secrets, isolate its namespace with a NetworkPolicy, and tune shutdown and rollout timing, while keeping the load balancer path working.

**You will:** close the registration · enable network segmentation; prove Homebox still reaches Cloud SQL and the bucket and the internet path still works · tune grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh — both optional and not required for this lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the pod at runtime. Use for non-sensitive Homebox configuration (e.g., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. Valid range: 0–300. (e.g., 30) |
| `gke_cluster_name` | `""` | **No** | Name of the target GKE Autopilot cluster. Leave empty to auto-discover a Services_GCP-managed cluster. |
| `namespace_name` | `""` | **No** | Kubernetes namespace in which the Homebox workload is deployed. Leave empty to auto-generate from application_name and tenant_id. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Yes | Kubernetes Service session affinity. Use 'None' for stateless or 'ClientIP' to pin requests to the same pod. |
| `enable_multi_cluster_service` | `false` | Yes | Registers the service with GKE Multi Cluster Services for cross-cluster routing. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Injects Anthos Service Mesh (Istio) sidecar proxies into the pod. |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits for the pod to terminate before force-killing. (e.g., 30) |
| `deployment_timeout` | `1800` | Yes | Maximum seconds to wait for the GKE deployment to reach a healthy state before reporting failure. (e.g., 600) |
| `network_tags` | `[]` | Yes | GCE network tags applied to GKE nodes in the cluster. Used for firewall rules. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_network_segmentation` | `false` | **No** | Applies Kubernetes NetworkPolicy rules to restrict pod-to-pod traffic within the namespace. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

**Environment and secrets in this group.** `environment_variables` and
`secret_environment_variables` are how Homebox is configured — its settings are `HBOX_*`
environment variables. The module's own values (`HBOX_DATABASE_DRIVER`, `HBOX_DATABASE_SSL_MODE`
and the `HBOX_DATABASE_*` aliases) are set for you; do not override them. With
`protect_sensitive_environment_variables = true` (the default), a plain value whose name ends in
`PASSWORD`, `SECRET`, `TOKEN`, `API_KEY` and the like is moved into the Kubernetes Secret
`<PREFIX>-explicit-secrets`. `secret_rotation_period` sets the rotation reminder on the module's
secrets, and `secret_propagation_delay` is how long the apply waits after creating a secret.
`network_tags` is not applied to anything on this module; leave it empty.

```hcl
registration                     = "closed"   # also on a site from an older module version
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Step 2 — Apply

Creates one NetworkPolicy; the pod template changes (grace period and the new variable), so Homebox rolls. 5–10 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The LB path still works, and the new setting reached the pod
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/status"                       # 200
kubectl logs -n "$NS" "$WL" -c "$APP" | grep first-account   # registration is closed.
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

Then sign in and open an item with a photo: the page reads the database through the proxy and the
photo through the GCS Fuse mount. The **Register** link no longer creates accounts.

```bash
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges, DNS, the Cloud SQL instance's private IP, the NFS server and Redis.

#### Explore further

- Start a throwaway pod in another namespace and try to reach Homebox directly — it should time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/api/v1/status`.
- Read the egress rules and note the Cloud SQL rule targets the instance's real private IP.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy` **is** passed to the foundation by this wrapper, although its description says "Not referenced". With NFS off the inferred value is `RollingUpdate`; set `"Recreate"` if you want the old pod stopped before the new one starts. Check with `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`. *Code only on this module.*
- The NetworkPolicy's Google-APIs rule is what lets the GCS Fuse sidecar reach the bucket. If photos stop loading with segmentation on, read the sidecar's log (`kubectl logs -n "$NS" <pod> -c gke-gcsfuse-sidecar`).
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`, `session_affinity = "None"`. Set `registration` back to `auto`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** move Homebox's `/data` from the shared bucket to a per-pod block disk on a StatefulSet, and prove a photo survives a pod replacement.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD disk at `/data` · see the bucket mount and its sidecar disappear · upload a photo, delete the pod, and see the photo again.
**Time:** 35 min · **Cost:** one 10 GiB HDD persistent disk per replica (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup job. Leave empty to disable. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7, 30) |
| `stateful_pvc_enabled` | `null` | **No** | Enables PersistentVolumeClaim templates in the StatefulSet spec. Not needed for Homebox (stateless). |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Only used when stateful_pvc_enabled is true. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Filesystem path inside each pod container where the per-pod PVC is mounted. (e.g., '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service alongside the StatefulSet. |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created, updated, and deleted in the StatefulSet. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update Strategy for StatefulSet. 'RollingUpdate' vs 'OnDelete'. |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave fsGroup unset. |

**`/data` has exactly one owner.** By default the Homebox configuration mounts the `data` bucket
at `/data`. `stateful_pvc_mount_path` also defaults to `/data`, so the module drops the bucket mount
whenever `stateful_pvc_enabled = true`. Before that guard, the plan passed and the apply failed with
`mountPath: Invalid value: "/data": must be unique` (2026-09-11 record). **Photos already in the
bucket are not copied to the disk**: after the switch Homebox shows items whose photos it cannot
find. Copy them across first (see *Explore further*), or do this lab on a fresh deployment. The
bucket itself is kept.

`backup_schedule` and `backup_retention_days` are also in this group; they control the backup and
are covered in Lab 17. The disk does not hold the database. Once the disk is on, the backup changes:
the CronJob `$SERVICE-files-export` takes over the schedule, backs up the database first and then
archives a snapshot of this disk, and `$SERVICE-db-export` is suspended (Lab 17). That needs a disk
that can take a snapshot: GKE's own HDD class `standard` cannot, so this lab uses `rad-hdd-rwo`, an
HDD class the foundation makes (`standard-rwo` and `premium-rwo`, SSD, can as well).

#### Step 1 — Configure

```hcl
workload_type                  = "StatefulSet"   # required: the module default is "Deployment"
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"         # where Homebox writes photos; replaces the bucket mount
stateful_pvc_storage_class     = "rad-hdd-rwo"   # HDD that can take the backup's snapshot; keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 0               # Homebox runs as root, so no fsGroup is needed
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
kubectl get pod "$SERVICE-0" -n "$NS"            # 2/2: the GCS Fuse sidecar is gone
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data   # a real block device (ext4), not fuse

# Persistence: upload a photo to an item in the web UI, then replace the pod
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'ls -R /data | tail -5'   # the new attachment
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'ls -R /data | tail -5'   # still there
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/status"   # 200: still serving
```

Reload the item: the photo still displays. *In the 2026-09-11 record the pod ran 2/2 with a bound
10 GiB disk mounted at `/data` as ext4 and exactly one mount there; a photo upload was not
exercised. That record used the class `standard` and predates the disk backup; `rad-hdd-rwo` and
the backup of the disk were not run on Homebox.*

#### Explore further

- **Copy existing photos onto the disk.** With the StatefulSet running, stream the bucket's
  contents into the pod: `gcloud storage cp -r "gs://gcs-$SERVICE-data/*" ./hb-data/` then
  `kubectl cp ./hb-data/. "$NS/$SERVICE-0:/data" -c "$APP"`. Reverse the direction before going back.
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails before
  anything changes.
- Raise `min_instance_count` to 2: a second pod `$SERVICE-1` gets its **own** disk
  `data-$SERVICE-1`, so a photo uploaded through one pod is missing on the other. Per-pod storage is
  not shared storage; keep one replica on a StatefulSet.

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- The `stateful_pvc_enabled` description says it is "Not needed for Homebox (stateless)". Homebox is not stateless — its photos live on `/data` — but the bucket mount already makes them durable, so the disk is a choice, not a requirement.
- Changing `stateful_pvc_storage_class` later affects only new PVCs; existing disks keep their class with no plan diff.
- The default class is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on lab projects; scaling to zero **keeps** PVCs.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a provider bug). The change has usually landed: run **Update** again unchanged; it completes.

#### Revert

```hcl
workload_type                  = "Deployment"       # back to Deployment
stateful_pvc_enabled           = null
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = 0
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`) and the bucket mount
returns at `/data`. **Photos uploaded while the disk was in use are on the disk, not in the
bucket**: copy them out (`kubectl cp "$NS/$SERVICE-0:/data" ./hb-data -c "$APP"`, then
`gcloud storage cp -r ./hb-data/* "gs://gcs-$SERVICE-data/"`) **before** reverting. **PVCs are not
deleted with the StatefulSet** — remove them to stop paying: `kubectl delete pvc -n "$NS" -l app="$APP"` (or `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, sized so normal rollouts still fit.

**You will:** create a ResourceQuota with headroom · read live usage against it · see the plan reject a bare-integer memory value.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed across all pods in the namespace. Leave empty for no quota. (e.g., '4', '4000m') |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed across all pods in the namespace. Leave empty for no quota. (e.g., '8', '8000m') |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods in the namespace. Must use binary unit suffixes (e.g., '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods in the namespace. Must use binary unit suffixes (e.g., '8Gi', '16384Mi'). |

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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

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

> **Objective:** Keep Homebox serving through voluntary disruptions such as Autopilot node upgrades, spread replicas across failure domains, and run your own SQL scripts against its database.

**You will:** run two replicas with a PDB that allows exactly one eviction · add topology spread constraints and see them on the pod spec · learn which PDB values block drains forever.
**Time:** 20 min · **Cost:** a second pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes the custom SQL scripts as the root database user. |
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget (PDB) that limits how many pods can be simultaneously unavailable during voluntary disruptions. |
| `pdb_min_available` | `"1"` | Yes | Minimum number or percentage of pods that must remain available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds Kubernetes TopologySpreadConstraints to distribute pods evenly across GKE node zones. |
| `topology_spread_strict` | `false` | Yes | Controls the whenUnsatisfiable behaviour of the topology spread constraint. When true, pods are rejected if the spread constraint cannot be satisfied. |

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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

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
- Two replicas need the default bucket-backed `/data`. On a StatefulSet (Lab 7) each replica has its own disk.

#### Revert

```hcl
min_instance_count     = 0
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

#### Also in this group — custom SQL scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path` and
`custom_sql_scripts_use_root` run every `.sql` file under a bucket prefix against the Homebox
database, in name order, as a Job. Use your own table; Homebox's migrations own its schema. Do not
use `gcs-$SERVICE-data`, which holds Homebox's photos.

```bash
export SQL_BUCKET="$SERVICE-lab-sql"
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION"
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<service>-lab-sql"   # the real name, $SERVICE expanded
custom_sql_scripts_path     = "sqlscripts/"
custom_sql_scripts_use_root = false                 # run as the Homebox database user
```

```bash
kubectl get jobs -n "$NS" | grep -i sql
kubectl logs -n "$NS" job/"$(kubectl get jobs -n "$NS" -o name | grep -i sql | head -1 | cut -d/ -f2)" --all-containers | tail -20
# CREATE TABLE then INSERT 0 1, in that order
```

*Verified on `Odoo_GKE`, which calls the same
Foundation code; this step was not re-run on this module.* Revert with
`enable_custom_sql_scripts = false` and delete the bucket (`gcloud storage rm -r "gs://$SQL_BUCKET"`);
the `lab_order` table stays and is harmless.

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when Homebox is started, alive and ready — which also drive the Gateway health check — and add synthetic and metric-based monitoring.

**You will:** set probe timings and see them on the live pod · create an uptime check against the default `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness Probe config. Homebox exposes /health for health checks. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup Probe config. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime Check config. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**Which probe settings are live on this module.** Unlike most GKE modules, Homebox_GKE passes
`startup_probe_config` and `health_check_config` to the Homebox configuration as its startup and
liveness probes, so **these two are the live ones** here. `health_check_config` drives kubelet's
liveness *and* readiness probes and, because the foundation mirrors it into the Gateway's
`HealthCheckPolicy`, the load-balancer health check as well — which needs a **literal 200**. Both
default to `/api/v1/status` on port 7745 (startup: 30 s delay, every 10 s, up to 30 failures;
liveness: 30 s delay, every 30 s, 3 failures). `/api/v1/status` is public and returned Homebox's
JSON status in the tested round; its answer through the Gateway was not measured. The descriptions'
examples mention `/health`; Homebox's path is `/api/v1/status`.

#### Step 1 — Configure

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/v1/status"
  initial_delay_seconds = 10
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 30      # up to ~5 min for a first start that creates the schema
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/v1/status"   # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/v1/status"     # the module default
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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: path /api/v1/status, initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            path /api/v1/status, initialDelaySeconds 10, timeoutSeconds 5, periodSeconds 10, failureThreshold 30
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/v1/status

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/v1/status   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.

#### Explore further

- Break the liveness probe on purpose (`health_check_config.path = "/nope"`): kubelet restarts the container every `failure_threshold × period_seconds`, `kubectl get pods` shows restarts climbing, and the Gateway starts answering 503. Revert promptly.
- `uptime_check_config` is flagged not update-safe: changing it replaces the check rather than editing it.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check (which needs a literal 200). Homebox's web UI root is not a safe probe path for that reason; keep `/api/v1/status`.
- `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; the HTTP response through the Gateway is the signal.

#### Revert

```hcl
startup_probe_config = { enabled = true, type = "HTTP", path = "/api/v1/status", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }
health_check_config  = { enabled = true, type = "HTTP", path = "/api/v1/status", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/api/v1/status" }
alert_policies       = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** chain your own Jobs after Homebox's `db-init`, run a scheduled CronJob, and add a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (with an equal replacement of the default `db-init`) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.

**The module's own job.** The Homebox configuration always supplies one job, `db-init` (`postgres:15-alpine`, script
`Homebox_Common/scripts/create-db-and-user.sh`), which creates the role and the database; Homebox
creates its own tables on start. Your jobs run alongside it; a job with
the same name replaces it. A relative
`script_path` is resolved from the App_GKE foundation's directory, hence the `../` below.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Init Jobs. Kubernetes Jobs to run before app starts. Homebox initialises its schema automatically at startup; this list is used for the db-init job that pre-creates the database and user. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. (e.g., '0 2 * * *') |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services. Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create Homebox Database and User"
    image            = "postgres:15-alpine"
    script_path      = "../Homebox_Common/scripts/create-db-and-user.sh"
    secret_env_vars  = { DB_PASSWORD = "DB_PASSWORD", ROOT_PASSWORD = "ROOT_PASSWORD" }
    timeout_seconds  = 600
    execute_on_apply = true
  },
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'wget -qO- "$NGINX_URL" | head -c 60'
# <!DOCTYPE html>...   (Homebox itself makes no use of NGINX_URL)
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []           # back to the module's own db-init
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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger that automatically builds and deploys the application when code is pushed to the configured GitHub repository. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT) used to authenticate Cloud Build to the GitHub repository. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Preferred for organisation-level repositories. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. Only used when enable_cicd_trigger is true. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger to be true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Cloud Deploy Stages. Defines promotion pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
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

> **Objective:** Turn on the shared NFS mount, prove files on it survive a pod replacement, and recognise that the NFS VM also provides Redis.

**You will:** move the mount to a new path and volume name · write, restart, read · compare `NFS_SERVER_IP` with `REDIS_HOST` · set the Job deadline.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. The deployment ID is appended to ensure uniqueness. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**Homebox does not use the share.** Its records are in PostgreSQL and its photos on `/data`. NFS
is off by default; this lab turns it on only to show the mechanism. Do not point `nfs_mount_path`
at `/data`: two volumes on one path are refused. The marker file below is yours.

#### Step 1 — Configure

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Step 2 — Apply

**Update**. The pod template changes and, now that NFS is mounted, the inferred strategy becomes `Recreate`. ~5 minutes.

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

# NFS would also carry Redis (empty REDIS_HOST unless Lab 15 turned Redis on)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Explore further

- Set `enable_nfs = false` while `enable_redis = true` and no `redis_host`: the plan fails, because the default Redis host **is** the NFS server. Equal `NFS_SERVER_IP` and `REDIS_HOST` values mean NFS is load-bearing even if the share is empty.
- With `enable_nfs = false` (the module default) the inferred strategy is `RollingUpdate` — check `.spec.strategy.type` before and after.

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

> **Objective:** add a bucket and a second GCS Fuse mount without breaking Homebox's own `/data` mount, prove writes reach the bucket, and encrypt the buckets with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` beside Homebox's `/data` mount · write a file from the pod and find it in the bucket · enable CMEK on the buckets.

**Where Homebox's bucket comes from.** `gcs-$SERVICE-data` and its `/data` mount are supplied by
the Homebox configuration, not by `storage_buckets` (which defaults to `[]` here — its description's
"Homebox does not require file storage" is wrong about this module). Your `gcs_volumes`
entries are added to this mount; only an entry named `data` replaces it, so do not use that name.
Homebox runs as root, so
the module mounts `/data` with `uid=0,gid=0`.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage bucket configurations. Homebox does not require file storage; leave as default unless you need additional buckets. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse Volumes. Mounts GCS buckets via CSI. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the Cloud KMS encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from Artifact Registry. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [
  { # a new mount; bucket_name derived from storage_buckets entry "assets"
    name       = "assets"
    mount_path = "/srv/gcs"
    readonly   = false
    # mount_options REPLACES the defaults, so restate them; uid/gid set the owner of the
    # mounted files — 0 matches the Homebox process
    mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                     "uid=0", "gid=0", "file-mode=0664", "dir-mode=0775"]
  },
]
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'mount | grep -E " /data | /srv/gcs "'      # both fuse
```

Then attach a photo to an item and confirm it appears in `gcs-$SERVICE-data` — proof that the
module's own `/data` mount still works.

The write must reach the **bucket**, not just succeed in the container — the last command proves it.

#### Explore further

- The GKE Fuse driver does not default to a writable owner for non-root users. Homebox runs as root, so it is not affected; an app running as another uid needs that uid in `mount_options`.
- Upload a file from your shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) and list it from the pod after the stat cache expires (60 s).
- Note the backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless of `storage_buckets`.

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**.
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.
- A GCS mount path must not equal the PVC mount path (plan-time check). The module's own `/data` mount is dropped automatically when the Lab 7 disk is on; an entry of your own at `/data` is not, so never add one.

#### Revert

```hcl
gcs_volumes            = []        # back to the module's own /data mount
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** Point the app at a Redis server and understand exactly which variables the module injects, with and without a password.

**You will:** turn Redis on · change the Redis port · read exactly what is injected.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** `enable_nfs = true` (Lab 13) or a `redis_host`, because the default Redis host is the NFS server and NFS is off on this module.

**Homebox reads none of these variables.** It has no Redis integration, which is why
`enable_redis` defaults to `false`. `redis_auth` is a platform-wiring variable on this module
(Appendix) and is **not passed to the foundation by this wrapper**, so setting it injects nothing
and does not withdraw `REDIS_URL`. This lab only reads the foundation's injected configuration.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Injects `REDIS_HOST`, `REDIS_PORT` and (without a password) `REDIS_URL`. Requires a host: `redis_host`, or NFS (plan-time check). Set `false` for apps that do not use Redis. |
| `redis_host` | `""` | Yes | Redis host; empty = the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM). |
| `redis_port` | `"6379"` | Yes | Port; validated as a number at plan time. |

#### Step 1 — Configure

```hcl
enable_nfs   = true                        # the default Redis host is the NFS server
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
```

#### Step 2 — Apply

**Update**. The pod rolls with the new variables. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_URL   redis://10.x.x.x:6380
```

Compare with the baseline, where Redis is off and no `REDIS_*` variable is present. Homebox
behaves exactly as before.

#### Explore further

- Set `enable_redis = false`: all `REDIS_*` variables disappear. This is the right setting for Homebox.
- Point `redis_host` at a Memorystore instance's private IP (`gcloud redis instances list --region="$REGION"`) for a managed Redis.

#### Watch out for

- An app that reads `REDIS_URL` must build it itself once `redis_auth` is set, because the module stops composing a URL rather than embed the password in it.
- Pointing `redis_host` at a non-existent address deploys fine and fails only inside the app. With network segmentation (Lab 6) on, the NetworkPolicy allows egress to the configured Redis host.

#### Revert

```hcl
enable_redis = false
redis_port   = "6379"
enable_nfs   = false
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** see the `HBOX_DATABASE_*` aliases Homebox depends on, add an extension, and rotate its password without breaking Homebox.

**You will:** read the aliases and the variables they mirror; install `pg_trgm`; enable automatic rotation and run one rotation end to end.
**Time:** 40 min · **Cost:** small (a Cloud Run job and Eventarc trigger for rotation) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine to provision. Homebox requires PostgreSQL; leave the default. (e.g., 'POSTGRES_15') |
| `application_database_name` | `"homebox"` | Yes | Name of the database to create within the Cloud SQL instance. (e.g., 'homebox') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"homebox"` | Yes | Username of the database user created for the application. (e.g., 'homebox') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database. (e.g., ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Not applicable to Homebox (PostgreSQL only). |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins. Not applicable to Homebox (PostgreSQL only). |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of the database user password. |
| `rotation_propagation_delay_sec` | `90` | Yes | Time in seconds to wait after a new database password is written to Secret Manager before restarting GKE pods. (e.g., 90) |
| `db_host_env_var_name` | `"HBOX_DATABASE_HOST"` | Yes | Additional environment variable name to expose the database host alongside the standard DB_HOST. Homebox reads its Postgres host from HBOX_DATABASE_HOST. (e.g., 'DB_HOSTNAME') |
| `db_name_env_var_name` | `"HBOX_DATABASE_DATABASE"` | Yes | Additional environment variable name to expose the database name alongside the standard DB_NAME. Homebox reads its Postgres database name from HBOX_DATABASE_DATABASE. (e.g., 'DB_DATABASE') |
| `db_password_env_var_name` | `"HBOX_DATABASE_PASSWORD"` | Yes | Additional env var name to expose the database password secret alongside the standard DB_PASSWORD. Homebox reads its Postgres password from HBOX_DATABASE_PASSWORD. (e.g., 'WORDPRESS_DB_PASSWORD') |
| `db_port_env_var_name` | `"HBOX_DATABASE_PORT"` | Yes | Additional environment variable name to expose the database port alongside the standard DB_PORT. Homebox reads its Postgres port from HBOX_DATABASE_PORT. (e.g., 'DB_PORT_NUMBER') |
| `db_user_env_var_name` | `"HBOX_DATABASE_USERNAME"` | Yes | Additional environment variable name to expose the database user alongside the standard DB_USER. Homebox reads its Postgres user from HBOX_DATABASE_USERNAME. (e.g., 'DB_USERNAME') |

**Homebox-specific notes.**

- **The aliases are load-bearing.** Homebox reads only its own names, so the five
  `db_*_env_var_name` defaults are `HBOX_DATABASE_HOST`, `_PORT`, `_USERNAME`, `_PASSWORD` and
  `_DATABASE`. **Leave them as they are**: changing or clearing any of them disconnects Homebox
  from its database.
- `application_database_name` and `application_database_user` are inert, as their own
  descriptions say: the database and user are always named after the service.
- `database_type` defaults to `"POSTGRES_15"`. **Do not change it**: Homebox is configured for
  PostgreSQL.
- Homebox needs no PostgreSQL extensions; `pg_trgm` below is harmless and only shows the
  extensions job. `enable_mysql_plugins` and `mysql_plugins` do not apply.

#### Step 1 — Configure

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]     # harmless; Homebox does not need it
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Step 2 — Apply

Creates the extensions job, the rotation job `<service>-pw-rotator` and the Eventarc trigger
`<service>-pw-rot-trigger`. 8–15 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Extensions: the image has no psql, so read the extensions job's log
kubectl get jobs -n "$NS" | grep -i ext
kubectl logs -n "$NS" job/"$(kubectl get jobs -n "$NS" -o name | grep -i ext | head -1 | cut -d/ -f2)" --all-containers | tail -10
# Aliases equal the standard variables
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$HBOX_DATABASE_HOST $DB_NAME=$HBOX_DATABASE_DATABASE $DB_USER=$HBOX_DATABASE_USERNAME"'
# 127.0.0.1=127.0.0.1 <db>=<db> <user>=<user>
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Now run one rotation end to end:

```bash
echo "$DB_SECRET"     # set in Prerequisites — the DB password, not the API-key pepper
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart Homebox so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/status"                       # 200
```

Homebox reads `HBOX_DATABASE_PASSWORD` once, when the process starts. After the restart, sign in
and open an item: that reads the database with the rotated password.

#### Explore further

- Watch the restarted pod's log for database errors with
  `kubectl logs -n "$NS" "$WL" -c "$APP" | grep -i -E "database|password|connect" | head`.
- Try `postgres_extensions = ["not_a_real_ext"]` and read the extensions job's log to see a failure
  reported clearly.

#### Watch out for

- **Restart after a rotation.** The running pod keeps the password it started with; once the old
  password is disabled, new database connections from that pod can fail until it restarts.
- **Do not change `database_password_length` on a running deployment.** It writes a new password to
  Secret Manager while the database keeps the old one, and the old secret version is destroyed —
  database connections fail until the database setup job is re-run. Rotation (above) is the
  supported way to change the password.
- `application_database_name` / `application_database_user` change nothing; the database and user
  are always named after the service (`printenv DB_NAME` shows the real name).
- `database_type = "NONE"` would also require `enable_cloudsql_volume = false` (a plan-time rule),
  and Homebox would then need its SQLite mode, which this module does not configure.

#### Revert

`enable_postgres_extensions = false`, `postgres_extensions = []` (installed extensions stay in the
database — harmless), `enable_auto_password_rotation = false` (the job and trigger are deleted;
the current password stays valid). The `db_*_env_var_name` fields were not changed.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the backup, take one on demand, see what it holds besides the database, and see which file a restore reads.

**You will:** move the backup CronJob schedule and retention (Group 7 settings) · run a backup now and find what it wrote in the backup bucket · see which file a restore reads.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none. Nothing stages a sample backup for Homebox.

**What a backup holds.** Attachments are not in PostgreSQL: they live in `gcs-$SERVICE-data`, or on
the disk if you did Lab 7.

- **Baseline (the bucket).** The CronJob `$SERVICE-db-export` runs on the schedule. It writes the
  database archive `backups/backup-<time>.tar.gz` and then copies the files of the `data` bucket
  into `files/data/` of the backups bucket (`backup_include_buckets`, on by default). That copy is
  kept up to date by every run and is never pruned.
- **With the Lab 7 disk.** The site then has a SQL database and a disk of its own, and one schedule:
  the CronJob `$SERVICE-files-export`. Each run backs up the database first (a job
  `$SERVICE-files-database`, made from the `db-export` template) and then archives a snapshot of
  the disk. The two archives have the same name: `backups/backup-<time>.tar.gz` and
  `disk-backups/backup-<time>.tar.gz`. `$SERVICE-db-export` stays, suspended; a job made from it by
  hand backs up the database only. A disk of the class `standard` cannot take a snapshot: the
  database archive is made, and the run ends failed with "THE DISK IS NOT IN IT".

Either way the job removes its own archives older than `backup_retention_days` after a new one is
complete and keeps the newest three; a disk archive goes when its database archive has gone. All of
this is deleted with the deployment, so keep a copy outside it, for example
`gcloud storage cp -r "gs://gcs-$SERVICE-data/*" "gs://<your-archive-bucket>/homebox-data/"`. See
the [App_GKE guide](../modules/App_GKE.md), Group 17. *Read from the foundation's code; the disk
backup was run on Vaultwarden, not on Homebox.*

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to import. |
| `backup_format` | `"sql"` | Yes | Backup file format. (e.g., 'sql', 'tar', 'gz', 'auto') |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

`backup_file` is a path inside `gs://gcs-$SERVICE-backups/` (for a backup of this site
`backups/backup-<time>.tar.gz`), and this wrapper does forward it to the import Job. Nothing stages a `backup.sql` for Homebox; see *Explore further* for a restore.

#### Step 2 — Apply

**Update**. The CronJob schedule and the backup job's retention setting are updated. ~3 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)


# Take a backup now (baseline: no disk of its own)
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # backup-<time>.tar.gz: the database
gcloud storage ls "gs://gcs-$SERVICE-backups/files/data/"    # the copy of the data bucket (no objects until a photo is uploaded)
```

If you kept the Lab 7 disk, the schedule is on `$SERVICE-files-export` and `$SERVICE-db-export`
shows `SUSPEND True`. Back up from `files-export` instead; a job from `db-export` would leave the
disk out:

```bash
kubectl get cronjob -n "$NS"                                     # …-files-export; …-db-export SUSPEND True
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-files-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=900s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"        # backup-<time>.tar.gz: the database
gcloud storage ls -l "gs://gcs-$SERVICE-backups/disk-backups/"   # backup-<time>.tar.gz, same time: the disk
```

#### Explore further

- Download the archive you just made (`gcloud storage cp gs://gcs-$SERVICE-backups/backups/<file> .`) and look inside — it is the dump you would restore with `backup_file = "backups/<file>"`.
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`. Restore the matching copy of `/data` too, or items point at missing photos.
- **Restoring a site that has the Lab 7 disk (not run on this module).** Restore into a new site:
  deploy it with `deploy_application = false` and the same disk settings, copy
  `backups/backup-<time>.tar.gz` and `disk-backups/backup-<time>.tar.gz` into its backups bucket,
  then set `deploy_application = true`, `enable_backup_import = true`,
  `backup_format = "auto"` and `backup_file = "backups/backup-<time>.tar.gz"`. The pod's first step `files-import` restores the
  disk from the archive of the same name. If it is missing the pod does not start and the step
  says so; an empty object `disk-backups/backup-<time>.none` lets it go on without the disk on
  purpose. On a site in use the step stops, because it never unpacks over files. The restore reads the backups
  bucket only, not Google Drive.
- Try `enable_backup_import = true` with `backup_file = ""`: the plan fails.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- `backup_file` is a path inside the backups bucket, not a `gs://` URI.
- Delete your manual Job afterwards: `kubectl delete job lab-export-now -n "$NS"`.

#### Revert

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** understand the Gateway API load balancer Homebox already runs behind, move it to your own domain if you have one, and control its static IP.

**You will:** inspect the Gateway, certificate and health check the baseline created · optionally switch to your own domain · see what switching the Gateway off (the tested configuration) or renaming the static IP does.
**Time:** 30 min · **Cost:** a global external Application Load Balancer and a global static IP — already part of the baseline · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress resource to route traffic using the hostnames specified in application_domains. |
| `application_domains` | `[]` | **No** | Custom domain names to associate with the application Ingress. Only used when enable_custom_domain is true. (e.g., ['analytics.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisions a global static external IP address for the load balancer. Recommended for production deployments. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to automatically generate. |

#### Step 1 — Configure

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**These are Homebox's defaults: the baseline already runs behind the Gateway** (Task 1, step 3),
so applying them changes nothing. Use this lab to inspect the Gateway, then either move it to your
own domain (`application_domains = ["homebox.example.com"]`, then an `A` record pointing at the
Gateway IP) or, under *Explore further*, switch it off. The `enable_custom_domain` description
mentions an Ingress; the module builds a Gateway API Gateway.

#### Step 2 — Apply

Only if you set a domain: **Update** (warning: `enable_custom_domain` is not update-safe). The
Gateway `$PREFIX-gateway`, HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` and global IP
`$SERVICE-gateway-ip` already exist; a certificate for your domain is added. ~10 minutes, then up
to an hour for the certificate.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors health_check_config (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/status

curl -s "https://$HOST/api/v1/status"; echo            # Homebox's JSON status
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

Homebox builds its links from the request it receives, so it needs no public-URL setting.

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Switch the Gateway off** with `enable_custom_domain = false`. This is the shape the 2026-09-11 test used (with `reserve_static_ip = false`): the Service becomes a real L4 `LoadBalancer` and Homebox is served on `http://<ip>:80` with no TLS. Passwords then cross the internet in clear text, so keep the Gateway for real use.
- With the Gateway active, `uptime_check_config = { enabled = true, path = "/api/v1/status" }` (Lab 10) probes `https://<a-b-c-d>.nip.io`.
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
network_tags         = []
```

This is the baseline. If you switched the Gateway off, switching it back on creates a new global
IP, `nip.io` host and certificate: re-run Task 1, step 3 to refresh `HOST`, `URL` and `LB_IP`.
Remove any DNS record you created.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. |
| `admin_ip_ranges` | `[]` | Yes | Admin CIDR ranges. IPs allowed for privileged access. (e.g., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the GKE Ingress backend. Only applies when enable_custom_domain is true. |

#### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 5) is OFF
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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/api/v1/status"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/api/v1/status?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/api/v1/status?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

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

The policy is detached and deleted; if no other Group 19–21 feature keeps the Gateway, it is removed and a regional LB IP is reserved again (re-read `LB_IP`).

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** Turn on detailed Cloud Audit Logs for the project, and understand how the module builds — or honestly declines to build — a VPC Service Controls perimeter.

**You will:** enable data-access audit logs and read them back · request a VPC-SC perimeter in dry-run and read the module's own report of whether it was created.
**Time:** 15 min · **Cost:** increased Cloud Logging volume · **Prerequisites / external setup:** **[External setup required for VPC-SC]** the project must belong to an **organisation**, the deployer needs Access Context Manager admin at organisation scope, `admin_ip_ranges` must be non-empty, and a folder-nested project needs `organization_id`. In a RAD-managed project the VPC-SC fields are hidden. Audit logging needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enforces VPC Service Controls perimeters around the GCP APIs used by this module. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. Auto-discovered when empty. (e.g., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. Auto-discovered from the project when empty. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all supported GCP services in the project. |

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

curl -s "$URL/api/v1/status" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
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

2. **Scale** by changing `min_instance_count` / `max_instance_count` and clicking **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; the Homebox image at that tag is mirrored (no build) and the pod is replaced (`RollingUpdate`, since NFS is off). Take an export and a copy of `/data` first; Homebox migrates its schema on start.

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export (with the Lab 7 disk: files-export, and db-export suspended), your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Re-run a database setup job** (for example after a manual password change) by re-creating it from its definition:

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspect the database** — the shared instance uses private IP, so check it from the app's own view rather than connecting from your workstation:

   ```bash
   curl -s "$URL/api/v1/status"; echo      # Homebox answering through the Gateway
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Homebox's request and error log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="homebox"` for the app only, or `severity>=ERROR` for failures.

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
- **Homebox will not start or pages return 500:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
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
and namespace, the database and user, Secret Manager secrets, GCS buckets,
Kubernetes Jobs, the Gateway and static IPs, the Cloud Armor policy, and monitoring objects. Resources owned by **Services_GCP**
(the VPC, GKE cluster, shared Cloud SQL, NFS server, registry) are managed separately and are
not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 7 / Lab 9 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Manual Jobs (`lab-cron-manual`, `lab-export-now`) | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 9 | Your staged SQL bucket | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | DNS `A` records for your own domain | Delete them at your DNS provider |
| Lab 5 | OAuth client and consent screen | **APIs & Services → Credentials** |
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

### Homebox-specific notes for Tasks 3–6

- **Pod not Ready or crash-looping.** Read the app log for database errors. A TLS error means
  `HBOX_DATABASE_SSL_MODE` was overridden; a connection error usually means an `HBOX_DATABASE_*`
  alias was changed (Lab 16). One restart in the first minute is the proxy start-up race.
- **Pod Ready but the Gateway serves 503.** The liveness path must answer a literal 200; keep
  `health_check_config.path = "/api/v1/status"` (Lab 10).
- **Photos missing.** Check what owns `/data` (`mount | grep " /data "` in the pod): the bucket
  on a Deployment, the disk on a StatefulSet (Lab 7). A `gcs_volumes` entry of your own named
  `data` with another path (Lab 14) replaces the mount, and every new upload is lost on the next
  pod replacement.
- **Upgrading Homebox.** Pin a release tag in `application_version` (Lab 3); Homebox migrates its
  schema on start, so take an export and a copy of `/data` first (Lab 17).
- **Tear-down.** Deleting the deployment drops the Homebox database and deletes the
  `gcs-$SERVICE-data` bucket with every photo. Export both first if you may need them.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose and capabilities. Used for documentation and UI display. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `40` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Metadata only. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance to use. Leave empty to auto-discover. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. |
| `resource_creator_identity` | see `variables.tf` | Yes | Creator SA. IAM bindings. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `network_name` | `""` | Yes | Name of the VPC network to use. Leave empty to auto-discover. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target cluster. Not referenced. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Not referenced. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced. |
| `scripts_dir` | `""` | Yes | Path to the directory containing initialisation and utility scripts. Not referenced. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see, pin the Homebox version, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation |
| Lab 5 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 6 — GKE Backend & Cluster | Set Homebox's own environment variables and secrets, isolate the namespace with a NetworkPolicy, and tune shutdown and rollout timing |
| Lab 7 — StatefulSet / PVC | Move Homebox's `/data` from the bucket to a per-pod disk on a StatefulSet and **prove** a photo survives a pod replacement |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | Keep Homebox available during node upgrades with a PodDisruptionBudget, spread replicas across zones, and run your own SQL scripts |
| Lab 10 — Observability | Tune Homebox's `/api/v1/status` probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Chain your own Jobs after Homebox's `db-init`, add a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Turn on the shared NFS mount (which Homebox does not need) and prove files on it survive a restart |
| Lab 14 — Cloud Storage | Add a bucket and a GCS Fuse mount without losing Homebox's `/data` photo mount, prove a photo reaches the bucket, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Turn Redis on and see exactly which variables reach the pod — and that Homebox reads none of them |
| Lab 16 — Database Backend | See the `HBOX_DATABASE_*` aliases Homebox depends on, add an extension, and run a real password rotation |
| Lab 17 — Backup & Maintenance | Schedule the backup CronJob, run a backup on demand, see what it holds besides the database, and see which file a restore actually reads |
| Lab 19 — Access & Networking | Inspect the Gateway API load balancer Homebox already runs behind, move it to your own domain, and control its static IP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
