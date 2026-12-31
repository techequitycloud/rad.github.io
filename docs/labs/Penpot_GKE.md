---
title: "Penpot on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Penpot on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Penpot on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Penpot_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 8–9 hours.

Penpot is an open-source design and prototyping platform — vector design, interactive prototypes
and shared component libraries, edited in the browser and collaboratively in real time. The
**Penpot on GKE Autopilot** module deploys Penpot's three components as three Deployments in one
namespace:

- **The backend** — the module's main workload (`$SERVICE`), `penpotapp/backend:<application_version>`,
  the Java API on port 6060, with a Cloud SQL Auth Proxy sidecar. A start-up wrapper builds
  `PENPOT_DATABASE_URI` from the injected database variables and `PENPOT_REDIS_URI` from
  `REDIS_HOST`, then runs Penpot's own start script; Penpot applies its database migrations
  itself.
- **The frontend** — `$SERVICE-frontend`, `penpotapp/frontend`, nginx on 8080 serving the web
  app and proxying `/api` and `/ws` to the backend's in-cluster Service. It has **its own
  `LoadBalancer` Service on a reserved regional IP** (`$SERVICE-frontend-ip`), port 80, plain
  HTTP. **This is the address you open Penpot on.**
- **The exporter** — `$SERVICE-exporter`, `penpotapp/exporter`, headless Chromium on 6061 for
  PDF/PNG/SVG exports, reachable only inside the cluster.

Penpot's public address (`PENPOT_PUBLIC_URI`) starts as `http://<frontend IP>` and becomes the https
address of the Gateway when the site moves to https (Lab 19); `public_uri` overrides it. The shared
Penpot configuration adds a `db-init` Job (database role and database), a `penpot-first-admin` Job
that makes the first account, a generated `PENPOT_SECRET_KEY`, and an `assets` bucket that Penpot
does not use. Uploaded images and fonts go to the shared network disk (NFS), which the backend writes
and the frontend reads. Redis is mandatory (real-time collaboration); with `redis_host` empty it is
on the same `Services_GCP` NFS server VM. So `enable_nfs` defaults to `true`. Everything else — the
cluster, secrets sync, jobs, backups, security, monitoring — comes from the App_GKE foundation.

**One default to understand early: the Gateway.** `enable_custom_domain` defaults to `true`, so
the foundation also builds a Gateway with a global IP and a managed `nip.io` certificate in front of
the frontend. A new site starts on plain http and moves to https with the first Update after the
certificate is ready (Lab 19).

This lab is about operating the **GKE module and the Google Cloud platform**, not Penpot's design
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
| Task 1 | 1 | Deploy Penpot with defaults, sign in with the first account on the frontend address, and find every resource it created | 35–45 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see, pin the Penpot release for all three images, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size and scale the Penpot backend with the HPA, add a disruption budget, and resize a running pod | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 8](#lab-8--module-settings-group-8) | 8 | Give Penpot an SMTP server for invitations and password resets, and supply the password it needs | 15–20 min | No | **A mail provider account** |
| [Lab 10](#lab-10--observability-group-10) | 10 | See which probe settings are live, and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Move the shared NFS mount, prove files survive a restart, and see the two things NFS does for Penpot | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | See where Penpot keeps uploads, add a bucket and a GCS Fuse mount, and encrypt the buckets with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Find Penpot's database and credentials, add env-var aliases for them, and run an automatic password rotation end to end | 30–40 min | Small (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see which file a restore actually reads | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the app database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the Gateway the module builds by default, see the site move to https, and control its static IP | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Turn on IAP for Penpot's web app and API | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See the Redis variables Penpot depends on and how a Redis password reaches the backend; read what Cloud Armor would cover | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Penpot from the RAD platform, sign in with the first account on the frontend address, and
  locate every resource it provisions, including its three Deployments.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use, and the address the site is served on.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL, the NFS
  server VM that also runs Redis, Artifact Registry, and shared service accounts
  this module depends on). You do not need to deploy this yourself first — the
  platform automatically detects whether it already exists in the target project
  and provisions it before this module if not (see Task 1).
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
export APP="penpot"             # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # backend Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # the backend; becomes sts/$SERVICE in Lab 7
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~${SERVICE}$" --format="value(name)" --limit=1)
export FRONT="http://$(gcloud compute addresses describe "$SERVICE-frontend-ip" --region="$REGION" \
  --project="$PROJECT" --format="value(address)")"     # Penpot's web app; after the move to https use "https://$HOST"
echo "Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE  Penpot=$FRONT"
```

`NS`, `SERVICE`, `PREFIX`, `DB_SECRET` and `FRONT` are empty until the first deploy has
finished; re-run the block after Task 1. Task 1 adds `HOST` and `URL`, the Gateway's HTTPS
address. Once the site has moved to https (Lab 19), `$FRONT` only answers with a redirect: set
`export FRONT="$URL"` then.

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

What the defaults give you: the backend (2 vCPU / 2 GiB, JVM heap 512 MB–1 GB) autoscaled from 1
to 3 pods by an HPA, with a Cloud SQL Auth Proxy sidecar so Penpot reaches PostgreSQL on
`127.0.0.1`; the frontend (1 vCPU / 512 MiB) on its reserved-IP `LoadBalancer`; the exporter
(2 vCPU / 2 GiB, always one pod); TCP startup and liveness probes on the backend's port 6060;
the NFS share at `/mnt/nfs` and therefore the `Recreate` update strategy; a Gateway with a global
IP and a `<ip-with-dashes>.nip.io` certificate in front of the frontend; a PostgreSQL database and
user named after the service; the database password and `PENPOT_SECRET_KEY` in Secret Manager;
the `assets` bucket and the foundation's `gcs-<service>-backups`; a nightly database-export
CronJob; and Redis on the shared NFS VM. All three images are prebuilt and mirrored into Artifact
Registry; nothing is built.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Penpot (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then mirrors the
   images, reserves the frontend IP, creates the secrets, the bucket, the namespace and the
   Kubernetes Secrets synced from Secret Manager, runs the foundation's `nfs-setup` and
   `db-create` Jobs and Penpot's `db-init` and `penpot-first-admin`, and creates the three Deployments
   and the Gateway. The
   backend creates Penpot's schema on its first start. A first deploy takes roughly **25–40
   minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites**, then
   list what is in the namespace and find both addresses:

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   # deploy: $SERVICE (backend), $SERVICE-frontend, $SERVICE-exporter
   # svc:    $SERVICE ClusterIP, $SERVICE-frontend LoadBalancer (EXTERNAL-IP = the frontend IP), $SERVICE-exporter ClusterIP
   kubectl get gateway,httproute,healthcheckpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"
   export URL="https://${HOST}"      # the Gateway: Penpot over https once the certificate is ready
   echo "Penpot web app: $FRONT     over https (Lab 19): $URL"
   ```

   The backend Service is `ClusterIP` because the Gateway is on. A fresh Gateway can return
   `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the `nip.io`
   certificate typically takes 10–60 minutes to become `ACTIVE`.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm Penpot's web app answers on the frontend address:

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$FRONT/"     # 200 and the web app's size
   kubectl get pods -n "$NS"     # backend 2/2 (app + cloud-sql-proxy), frontend 1/1, exporter 1/1
   ```

   In the 2026-09-08 record this address served the Penpot web app (268666 bytes, identical to
   the Cloud Run control). The size differs between Penpot releases.

2. Check what each component was told about the others:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo PUBLIC=$PENPOT_PUBLIC_URI EXPORTER=$PENPOT_EXPORTER_URI; echo DB_IP=$DB_IP REDIS=$REDIS_HOST NFS=$NFS_SERVER_IP; echo UPLOADS=$PENPOT_OBJECTS_STORAGE_FS_DIRECTORY'
   kubectl exec -n "$NS" deploy/"$SERVICE"-frontend -- sh -c 'echo PUBLIC=$PENPOT_PUBLIC_URI BACKEND=$PENPOT_BACKEND_URI'
   ```

   Expect `PENPOT_PUBLIC_URI` = `$FRONT` on both, the frontend's `PENPOT_BACKEND_URI` pointing at
   `http://$SERVICE.$NS.svc.cluster.local:80`, the database on `127.0.0.1` (the proxy sidecar),
   `REDIS` equal to `NFS`, and `UPLOADS` = `/mnt/nfs/assets` on the shared disk.

3. Check the backend at the pod, the way kubelet does. Its probes are TCP on 6060, so a listening
   port is all they require:

   ```bash
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe.tcpSocket}{" "}{.spec.template.spec.containers[0].livenessProbe.tcpSocket}{"\n"}'
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i -E "migrat|started|exception" | tail -10
   ```

4. Open `$FRONT` in a browser and sign in with `admin@example.com` (or your
   `admin_email`). Registration is closed, so the Job `penpot-first-admin` made this first account before
   the site opened; there is no setup wizard. Its password is in the secret
   `secret-<prefix>-penpot-admin-password`, which the output `admin_password_secret` names:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~penpot-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --project="$PROJECT" --secret="$ADMIN_SECRET"
   ```

   **Until the site is on https (Lab 19)** your password crosses the network unencrypted, so it is
   better to finish the move first. If you signed in before, change the password in Penpot afterwards.

5. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~penpot" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE" --format="table(name,address,addressType,region)"
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$URL/"     # the Gateway: 200 once the certificate is ACTIVE
   ```

   **Never rotate `PENPOT_SECRET_KEY` casually**: it signs Penpot's sessions and tokens, and
   replacing it signs everyone out.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Identity (Group 2)

> **Objective:** Send monitoring alerts to named people and apply cost-attribution labels to every resource the module creates.

**You will:** add `support_users` and see the notification channels, default alerts and GKE dashboard appear · add `resource_labels` and confirm they land on an **already existing** namespace, Deployment and bucket.
**Time:** 15 min · **Cost:** none beyond alert/dashboard objects · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access and monitoring alert notifications. |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources. |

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
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$FRONT/" >/dev/null; done`) to see request and CPU panels move.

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

> **Objective:** change what operators see without disturbing any resource name, move Penpot to a pinned release, and know which identity field must never change.

**You will:** set a display name and description and find where they surface · pin
`application_version` and watch all three images move · understand why `application_name` is
fixed.
**Time:** 10–15 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's
`support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"penpot"` | **No** | Internal identifier for the application. Must be lowercase with no spaces. (e.g., 'penpot') |
| `display_name` | `"Penpot - Open Source Design Tool"` | Yes | Human-readable name shown in the platform UI. |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. |
| `application_version` | `"latest"` | Yes | Version tag applied to the container images. (e.g., 'latest', '2.3.0') |

**What each setting really does in this module.**

- `display_name` becomes the foundation's application display name: the monitoring dashboard's
  title and the static IP's description.
- `description` becomes the application description (documentation only).
- `application_version` is the tag of **all three** images — `penpotapp/backend`,
  `penpotapp/frontend` and `penpotapp/exporter`. They are prebuilt and mirrored, not built.

#### Step 1 — Configure

```hcl
display_name        = "Penpot (lab)"
description         = "Penpot lab deployment"
application_version = "<a Penpot release tag>"   # 2.20.0 or newer; published for penpotapp/backend, frontend and exporter
```

#### Step 2 — Apply

**Update**. The images are mirrored and the three Deployments roll; the backend is replaced with
`Recreate` (NFS is mounted), so Penpot is briefly unavailable, and applies any new migrations on
start. ~8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; prebuilt-image handling is *verified on `Homepage`* (2026-11-18 representative run). This step was not re-run on this module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Penpot (lab)"
for d in "$SERVICE" "$SERVICE-frontend" "$SERVICE-exporter"; do
  kubectl get deploy "$d" -n "$NS" -o jsonpath='{.metadata.name}{"\t"}{.spec.template.spec.containers[0].image}{"\n"}'
done                                                    # three images on your tag
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT/"       # 200
```

Your projects and files survive: they live in Cloud SQL and on the shared disk, not in the pods.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded
  in every resource name; a change creates a new namespace, database, bucket, frontend IP and
  `PENPOT_SECRET_KEY`, and orphans the old ones.
- Penpot's migrations do not run backwards; take a backup (Lab 17) before changing the version.
- `latest` installs **2.20.0**, the release the module was tested with, not Penpot's newest one.

#### Revert

```hcl
display_name        = "Penpot - Open Source Design Tool"
description         = "Penpot - Open-source design and prototyping tool for teams"
application_version = "latest"   # 2.20.0. If you installed a newer release, keep that tag instead
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** control how many backend pods run and how big they are, add a disruption budget, and resize the running backend.

**You will:** raise the HPA floor and ceiling · add a PodDisruptionBudget · resize the running
backend · see the plan refuse VPA with a minimum above 1.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application. When false, only shared resources are created. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled. |
| `min_instance_count` | `1` | Yes | Minimum number of backend pod replicas. Set to 1 or more. |
| `max_instance_count` | `3` | Yes | Maximum number of backend pod replicas. Must be >= min_instance_count. |
| `timeout_seconds` | `3600` | Yes | Request timeout in seconds (0-3600). Increase for large export operations. |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar into the GKE pod. |
| `enable_image_mirroring` | `true` | **No** | Mirrors container images into Artifact Registry. Recommended to avoid Docker Hub rate limits. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit for the Penpot backend container. (e.g., '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit for the Penpot backend container. (e.g., '2Gi') |
| `container_port` | `6060` | Yes | TCP port the Penpot backend listens on inside the container. Defaults to 6060. |
| `enable_pod_disruption_budget` | `false` | Yes | Creates a PodDisruptionBudget to ensure minimum pod availability during maintenance. |
| `pdb_min_available` | `1` | Yes | Minimum pods available during disruptions. Only used when enable_pod_disruption_budget is true. |

**What sizes what on this module.** `cpu_limit` and `memory_limit` size the **backend** container
(defaults 2 vCPU / 2 GiB); the frontend (1 vCPU / 512 MiB) and exporter (2 vCPU / 2 GiB) are fixed
by the module. `container_resources` is not on this module's form. A new size reaches a running
backend with the next **Update**, which replaces its pods.
`min_instance_count` and `max_instance_count` drive the backend's HPA and are also passed to the
frontend; the exporter always keeps one pod. Keep `jvm_max_heap` (Lab 5) inside `memory_limit`.
`container_port` must stay 6060: Penpot's backend is configured to listen there.

#### Step 1 — Configure

```hcl
min_instance_count           = 2      # HPA floor: a second backend pod starts
max_instance_count           = 4
enable_pod_disruption_budget = true
pdb_min_available            = 1
memory_limit                 = "4Gi"  # resizes the backend: its pods are replaced
```

#### Step 2 — Apply

**Update**. The HPA is updated in place, a PDB is created, and the backend's pods are replaced with the
new size (`Recreate`, so Penpot is briefly unavailable). ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get hpa,pdb -n "$NS"                                   # backend HPA MINPODS 2 MAXPODS 4; PDB MIN AVAILABLE 1
kubectl get pods -n "$NS"                                      # two backend pods 2/2
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].resources}{"\n"}'
```

Expected: two backend pods, a PDB, and a memory limit of 4Gi on the backend (Autopilot may adjust the
numbers a little). Open Penpot in
two browsers and edit one file from both; changes from one should appear in the other, because
both backend pods share Redis (multi-pod collaboration has not been tested on this module).

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` while `min_instance_count = 2`; the update fails at plan.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on the running Service: green
  apply, no diff, no change.
- `max_instance_count` × the DB connections per backend pod must stay under Cloud SQL's
  `max_connections`.

#### Revert

```hcl
min_instance_count           = 1
max_instance_count           = 3
enable_pod_disruption_budget = false
memory_limit                 = "2Gi"
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `penpot_flags` | see `variables.tf` | Yes | Space-separated Penpot feature flags. (e.g., 'disable-registration enable-login disable-demo-users') |
| `public_uri` | `""` | Yes | Browser-reachable public URL of the Penpot frontend (e.g. 'http://&lt;frontend-lb-ip>'). The SPA calls /api against this host, so it must be the EXTERNAL LoadBalancer URL, not the cluster-internal DNS. The frontend LB IP is only assigned after the first apply — set this and redeploy. Leave empty to fall back to the cluster DNS (not browser-usable). |
| `jvm_max_heap` | `"1g"` | Yes | JVM maximum heap size for the Penpot backend. (e.g., '1g') |
| `jvm_min_heap` | `"512m"` | Yes | JVM initial heap size for the Penpot backend. (e.g., '512m') |
| `environment_variables` | `{}` | Yes | Static environment variables for the Penpot backend. |
| `secret_environment_variables` | `{}` | Yes | Environment variables from Secret Manager. Map env var name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for Secret Manager secrets. (e.g., '2592000s') |

**Penpot's own settings in this group.**

- `penpot_flags` becomes `PENPOT_FLAGS` on the backend, the frontend and the exporter (default
  `disable-registration enable-login disable-demo-users`). A registration flag
  here is ignored: `registration_open` decides whether visitors can create an account.
- `jvm_max_heap` / `jvm_min_heap` become `JVM_OPTS = "-Xmx<max> -Xms<min>"` on the backend; keep
  the heap inside `memory_limit` (Lab 4).
- `public_uri` overrides `PENPOT_PUBLIC_URI` on the backend and frontend. Empty (the default)
  means the site's own address: `http://<frontend IP>`, and the Gateway's https address after the move
  (Lab 19). Leave it empty unless something else of yours serves the frontend.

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)"      # sentinel replaced with the service (Gateway) URL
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
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting.

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.
- Set `registration_open = true` and `jvm_max_heap = "1536m"`,
  then read them back: `kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $PENPOT_FLAGS; echo $JVM_OPTS'`.
  The **Create an account** link appears on `$FRONT`; set it back to `false` afterwards.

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

> **Objective:** Shape how the workload is exposed inside the cluster and how it rolls out, and isolate the namespace with a NetworkPolicy without cutting off real traffic.

**You will:** add a second Service port · switch session affinity · set the grace period and rollout timeout · enable network segmentation and prove the app still serves and still reaches its database and Redis.
**Time:** 30 min · **Cost:** none · **Prerequisites / external setup:** service mesh requires Cloud Service Mesh on the cluster and is not available in RAD-managed projects; the `prereq_*` CIDRs only apply to an inline cluster (not this lab's foundation path).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type: 'ClusterIP', 'LoadBalancer', or 'NodePort'. |
| `workload_type` | `null` | **No** | Kubernetes workload type: 'Deployment' or 'StatefulSet'. |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating the container. Valid range: 0–3600. |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster. Leave empty to auto-discover a Services_GCP-managed cluster. |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment resources. Leave empty to auto-generate. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | Session affinity mode: 'ClientIP' or 'None'. ClientIP is recommended for Penpot WebSocket stability. |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

**On this module:** the Service shaped here is the **backend's**, which the frontend's nginx calls
in-cluster on port 80; `session_affinity = "ClientIP"` (the default) keeps one client — here, a
frontend pod — on one backend pod, which suits Penpot's WebSockets. `deployment_strategy` is
forwarded to the foundation although its description says "Not referenced"; left at `null`, the
foundation picks `Recreate` because NFS is mounted. `extra_service_ports` is not on this module's
form and is not forwarded.

#### Step 1 — Configure

```hcl
session_affinity                 = "None"   # spread requests across backend pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Step 2 — Apply

**Update**. The Service is updated in place, a NetworkPolicy is created, and the pod template change triggers a rollout. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->6060/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy must not cut Penpot off: the web app, its API calls, the database and Redis
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT/"                  # 200
kubectl logs -n "$NS" "$WL" -c "$APP" --since=10m | grep -i -E "redis|connection refused|timeout" | tail -5
```

Then sign in on `$FRONT` and open a file: sign-in goes frontend → backend → database, and live
editing uses Redis. If either fails, the policy is blocking a path Penpot needs (not tested on
this module).

#### Explore further

- Set `deployment_strategy = "RollingUpdate"` and change a version: two backend pods briefly
  overlap. With NFS mounted that is what the inferred `Recreate` avoids.
- `service_type = "ClusterIP"` changes nothing visible while the Gateway is on (the backend is
  already `ClusterIP`).

#### Watch out for

- Enable segmentation only after mapping the app's real traffic. The module covers DB, Redis, DNS, Google APIs and the LB; Penpot's frontend → backend and backend → exporter calls stay inside the namespace.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Give each replica its own persistent block disk by switching the workload to a StatefulSet, and prove the data survives a pod replacement.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD PVC · add a headless Service · write a marker file, delete the pod, and read the marker back from the replacement.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk per replica (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Enable Persistent Volume Claim for StatefulSet. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Container path where the per-pod PVC is mounted. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for PVCs. (e.g., 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet. |
| `stateful_pod_management_policy` | `null` | Yes | Pod management policy for the StatefulSet: 'OrderedReady' or 'Parallel'. |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet: 'RollingUpdate' or 'OnDelete'. |
| `stateful_fs_group` | `null` | Yes | fsGroup for the StatefulSet pod security context. |

**On this module the StatefulSet is the backend**, and the backend keeps nothing on a disk of its own —
uploads go to the shared disk and everything else to Cloud SQL — so a PVC gives Penpot nothing to
persist. This lab shows the mechanism; there is no Penpot reason to keep it.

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
stateful_fs_group              = 1000            # any non-zero GID makes the PVC writable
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /mnt/nfs   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT/"   # 200: the frontend still reaches the backend
```

#### Explore further

- Try `stateful_pvc_mount_path = "/mnt/nfs"` (the NFS path): the plan fails — *"A container cannot mount two volumes at one path."*
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- Raise `min_instance_count` to 2: a second pod `$SERVICE-1` starts only after `-0` is Ready (`OrderedReady`) and gets its **own** PVC `data-$SERVICE-1` — per-pod storage is not shared storage (use NFS, Lab 13, for that).

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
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
stateful_fs_group              = null
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`). **PVCs are not deleted with the StatefulSet** — remove them to stop paying: `kubectl delete pvc -n "$NS" -l app="$APP"` (or `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 8 — Module settings (Group 8)

Give Penpot an SMTP server for invitations, password resets and notifications, and supply the password it needs.

**You will:** turn SMTP on · deliver the SMTP password as a secret · read the mail settings back
from the backend pod · send a test mail through Penpot.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** **an account with a
mail provider** (host, port, user name and password). Not tested on this module.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `smtp_enabled` | `false` | Yes | Enable SMTP email sending for invitations and notifications. |
| `smtp_from` | `""` | Yes | Default sender email address. |
| `smtp_reply_to` | `""` | Yes | Default reply-to email address. |
| `smtp_host` | `""` | Yes | SMTP server hostname. |
| `smtp_port` | `587` | Yes | SMTP server port. (e.g., 587 for STARTTLS) |
| `smtp_username` | `""` | Yes | SMTP authentication username. |
| `smtp_use_tls` | `true` | Yes | Enable STARTTLS for SMTP. |
| `smtp_use_ssl` | `false` | Yes | Enable SSL/TLS for SMTP. |

**What each setting really does.** With `smtp_enabled = false` (the default) the backend receives
only `PENPOT_SMTP_ENABLED = "false"`. With it `true`, the backend also receives
`PENPOT_SMTP_DEFAULT_FROM`, `PENPOT_SMTP_DEFAULT_REPLY_TO`, `PENPOT_SMTP_HOST`, `PENPOT_SMTP_PORT`,
`PENPOT_SMTP_USERNAME`, `PENPOT_SMTP_USE_TLS` and `PENPOT_SMTP_USE_SSL`. **There is no SMTP
password variable**: supply `PENPOT_SMTP_PASSWORD` through `secret_environment_variables`
(Lab 5), as below.

#### Step 1 — Configure

Store the password in Secret Manager first, pinned to your region:

```bash
printf '%s' '<smtp-password>' | gcloud secrets create penpot-smtp-password --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
smtp_enabled  = true
smtp_host     = "smtp.<your-provider>"
smtp_port     = 587
smtp_username = "<smtp-user>"
smtp_use_tls  = true      # STARTTLS on 587
smtp_use_ssl  = false     # true (with port 465) for implicit TLS
smtp_from     = "penpot@<your-domain>"
smtp_reply_to = "penpot@<your-domain>"
secret_environment_variables = { PENPOT_SMTP_PASSWORD = "penpot-smtp-password" }
```

#### Step 2 — Apply

**Update**. The Secret Manager sync gains the password and the backend rolls (`Recreate`). ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`* for how plain and secret values reach a pod; Penpot's mail delivery was not exercised on this module.

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'env | grep ^PENPOT_SMTP_ | sed "s/^PENPOT_SMTP_PASSWORD=.*/PENPOT_SMTP_PASSWORD=<set>/"'
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep SMTP_PASSWORD
```

Expect the `PENPOT_SMTP_*` values, `PENPOT_SMTP_PASSWORD=<set>`, and the password delivered from
a Kubernetes Secret. Then use **Forgot password** on Penpot's sign-in page for your account and
check the mailbox, or invite a colleague to your team.

#### Watch out for

- Port and TLS mode must match: 587 with `smtp_use_tls = true`, or 465 with `smtp_use_ssl = true`.
- With network segmentation on (Lab 6), outbound SMTP on 587/465 is not in the allowed egress list.

#### Revert

```hcl
smtp_enabled                 = false
smtp_host                    = ""
smtp_username                = ""
smtp_from                    = ""
smtp_reply_to                = ""
secret_environment_variables = {}
```

Then delete the secret: `gcloud secrets delete penpot-smtp-password --project="$PROJECT" --quiet`.

---

### Lab 10 — Observability (Group 10)

> **Objective:** see which probe settings are live on this module, and add synthetic and metric-based monitoring.

**You will:** read the backend's live probes · see the two inert probe variables in this group ·
create an uptime check against the Gateway host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Kubernetes liveness probe configuration. |
| `startup_probe_config` | see `variables.tf` | Yes | Kubernetes startup probe configuration. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**Which probe settings are live.** `health_check_config` and `startup_probe_config` in this group
are **not used**. The backend's probes come from `startup_probe` and `liveness_probe`, which the
form shows in **Group 14** (Lab 14): both are TCP on port 6060, and the liveness probe also drives
the readiness probe. Their type's own defaults say HTTP
`/api/health`, but the module's comment records that the backend has no such endpoint (it 404s)
— keep them TCP.

**Where an uptime check points.** With the Gateway on, the check probes the Gateway host, which leads to
the frontend. `uptime_check_config`'s default path `/api/health` does not exist in Penpot; use `/`,
which the frontend answers with the web app.

#### Step 1 — Configure

First check the path through the Gateway (after the certificate is `ACTIVE`):

```bash
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"      # 200
```

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/"           # the web app, served by the frontend
  check_interval = "60s"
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

**Update**. An uptime check and an alert policy are created; no workload change. ~3–5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe}{"\n"}{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}'
# tcpSocket port 6060 on all three
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check's result from several regions.

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the probes on the pod do not change —
  confirming the variable is inert here.
- The uptime check watches the web app only: `/` answers although the backend may be down. Watch the
  backend through its pods and its log (Task 4).

#### Watch out for

- An uptime check whose path returns 404 alerts forever while Penpot is healthy; check the path
  first, as above.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped
  without an error and the default is used.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (with an equal replacement of the default `db-init`) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. Penpot runs its own DB migrations on startup. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | CronJobs to deploy alongside Penpot. |
| `additional_services` | `[]` | **No** | Additional Kubernetes services to deploy alongside Penpot. The frontend and exporter are already included; use this for any extra services. Removing an entry that has a persistent_volume deletes that disk with its data. |

**On this module** two Jobs always run: Penpot's `db-init` (`postgres:15-alpine`), which creates the
database role and database, and `penpot-first-admin`, which runs after it and makes the first account on
a site that has none. Jobs you list are added to these; one with the same name replaces the built-in
one. A relative `script_path` is resolved from the foundation's directory (`modules/App_GKE`). Your
sibling services are added after Penpot's own frontend and exporter, which stay.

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
kubectl run lab-curl -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.11.1 -- \
  curl -s -o /dev/null -w "%{http_code}\n" "http://$SERVICE-nginx:80"
# 200
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- A job of yours named `db-init` or `penpot-first-admin` **replaces** the built-in one. Without Penpot's
  own `db-init` a fresh deployment has no database user, and the backend cannot start.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []     # your jobs go; Penpot's own stay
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
| `enable_cicd_trigger` | `false` | Yes | Enable automated Cloud Build trigger for CI/CD. |
| `github_repository_url` | `""` | Yes | GitHub repository URL for automated CI/CD. |
| `github_token` | `""` | Yes | GitHub Personal Access Token. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | GitHub App installation ID. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Cloud Build trigger configuration. |
| `enable_cloud_deploy` | `false` | **No** | Enable Google Cloud Deploy for managed pipeline. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of Cloud Deploy pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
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

> **Objective:** Mount the shared NFS share where the app writes, prove files survive a pod replacement, and recognise that the NFS VM also provides Redis.

**You will:** move the mount to a new path and volume name · write, restart, read · compare `NFS_SERVER_IP` with `REDIS_HOST` · set the Job deadline.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS). Required when no external redis_host is provided. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Container path for the NFS mount. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. |
| `nfs_instance_name` | `""` | **No** | Existing NFS GCE VM name. Leave empty to auto-discover or create one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the NFS GCE VM when auto-creating. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**What NFS does for Penpot.** The backend writes uploaded images and fonts to `<nfs_mount_path>/assets`,
and the frontend sends them from the same share, mounted there read-only at `/opt/data`. The NFS server
VM is also Penpot's default Redis host; Step 3 shows `NFS_SERVER_IP` equal to `REDIS_HOST`. Moving the
mount only changes the path inside the backend: the files stay on the share.

#### Step 1 — Configure

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Step 2 — Apply

**Update**. The pod template changes and the pod is recreated (Recreate strategy). ~5 minutes.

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

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Explore further

- Set `enable_nfs = false` while `enable_redis = true` and no `redis_host`: the plan fails, because the default Redis host **is** the NFS server. Equal `NFS_SERVER_IP` and `REDIS_HOST` values show that NFS carries Redis as well as the uploads.
- With `enable_nfs = false` (and Redis off or pointed elsewhere) the inferred strategy becomes `RollingUpdate` — check `.spec.strategy.type`.

#### Watch out for

- Mount the share where the app **actually writes**. A mount at the wrong path gives you a healthy, empty share while the data stays on the pod's ephemeral disk — only a write–restart–read proves it.
- Lock-based stores (SQLite, LevelDB, bbolt, LMDB) misbehave on NFS; use a per-pod disk (Lab 7) for those.

#### Revert

```hcl
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

The marker file stays on the share (`/share/<SERVICE>`); it is removed when the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** see where Penpot keeps uploads, add a bucket and a GCS Fuse mount, and encrypt the module's buckets with a customer-managed key.

**You will:** read where Penpot is told to store uploads · add a
`media` bucket and mount it at `/srv/gcs` as Penpot's own user · encrypt the buckets with CMEK.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. |
| `manage_storage_kms_iam` | `false` | **No** | Creates a CMEK KMS keyring and enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | Enables CMEK encryption of container images in Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Maximum container images to keep in Artifact Registry. 0 to disable. |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. 0 to disable.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration for the Penpot backend. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration for the Penpot backend. |

**Where Penpot keeps uploads.** Penpot's backend stores uploaded images and fonts as files on the shared
disk (`PENPOT_OBJECTS_STORAGE_BACKEND = "fs"`, `PENPOT_OBJECTS_STORAGE_FS_DIRECTORY =
/mnt/nfs/assets`, Lab 13), not in a bucket. The module still creates the bucket
`gcs-<service>-assets`, but Penpot does not write to it. Read from the code; uploads were not exercised
in the 2026-09-08 test.

`startup_probe` and `liveness_probe` also sit in this group on the form; they are the backend's
live probes (TCP on 6060) and Lab 10 covers them.

#### Step 1 — Configure

Find the user Penpot's backend runs as, for the mount options:

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- id        # note uid and gid
```

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "media"         # -> gs://gcs-<SERVICE>-media; do NOT reuse "assets"
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "media"                 # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them; uid/gid from the id output above
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket and possibly a KMS key are created, and the backend is recreated with the Fuse sidecar. ~8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Where Penpot keeps uploads, and which buckets exist
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'env | grep ^PENPOT_OBJECTS_STORAGE'   # fs, /mnt/nfs/assets
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"

# Upload an image in Penpot (drag one onto a file's canvas), then look for files
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'find /mnt/nfs/assets -type f | head'

# The new mount
gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="yaml(versioning,default_kms_key)"
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-media/probe.txt"                         # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves
it.

#### Explore further

- Remove the `uid`/`gid`/mode options and write again: on a Deployment the mount is then owned by
  root, and a non-root process typically gets `Permission denied`.
- The backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless of `storage_buckets`.

#### Watch out for

- **Do not add `assets` to `storage_buckets`.** Your entry would replace the module's own.
- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**.
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-media and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** find Penpot's database identity, expose it under extra env-var names, and rotate its password without breaking Penpot.

**You will:** read the variables the backend builds its connection from · add `PENPOT_DB_*`
aliases · see that `db_name` and `db_user` name nothing · enable automatic rotation and run one
rotation end to end.
**Time:** 30–40 min · **Cost:** small (a Cloud Run job and Eventarc trigger for rotation) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the generated database password. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `db_name` | `"penpot"` | Yes | Name of the PostgreSQL database to create. (e.g., 'penpot') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"penpot"` | Yes | Database user for Penpot. (e.g., 'penpot') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_mysql_plugins` | `false` | Yes | Enable automatic installation of MySQL plugins. Not applicable for Penpot (PostgreSQL only). |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not applicable for Penpot. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation event before restarting pods. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**How Penpot reaches its database.** The foundation creates the database and user under names
derived from the service name and injects `DB_NAME`, `DB_USER`, `DB_PASSWORD` and `DB_IP`
(`127.0.0.1`, the proxy sidecar). The backend's start-up wrapper builds
`PENPOT_DATABASE_URI = postgresql://$DB_IP:5432/$DB_NAME` plus the user name and password from
those. **`db_name` and `db_user` do not name anything**, whatever their descriptions say. The five
`db_*_env_var_name` settings are live: each adds one more variable carrying the same value.
Penpot needs no PostgreSQL extensions.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "PENPOT_DB_HOST_ALIAS"
db_port_env_var_name           = "PENPOT_DB_PORT_ALIAS"
db_user_env_var_name           = "PENPOT_DB_USER_ALIAS"
db_password_env_var_name       = "PENPOT_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "PENPOT_DB_NAME_ALIAS"
db_name                        = "labdb"                  # to prove it is inert
```

#### Step 2 — Apply

Creates the rotation job `<service>-pw-rotator` and the Eventarc trigger
`<service>-pw-rot-trigger`, and restarts the backend with the alias variables. 8–15 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Aliases equal the standard variables; DB_NAME is still the service-derived name, not labdb
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$PENPOT_DB_HOST_ALIAS $DB_NAME=$PENPOT_DB_NAME_ALIAS $DB_USER=$PENPOT_DB_USER_ALIAS"'
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labdb   # 0
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Now run one rotation end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart the backend so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
kubectl logs -n "$NS" "$WL" -c "$APP" --since=10m | grep -i -E "password authentication|PSQLException" || echo "no DB auth errors"
```

Then sign in on `$FRONT` and open your projects list, which reads the database.

#### Watch out for

- **Restart after a rotation.** The running backend keeps the password it started with; once the
  old password is disabled, new database connections from that pod can fail until it restarts.
- **Do not change `database_password_length` on a running deployment.** It writes a new password
  to Secret Manager while the database keeps the old one; connections fail until the database
  setup job is re-run (Task 3). Rotation is the supported way to change the password.

#### Revert

`enable_auto_password_rotation = false` (the job and trigger are deleted; the current password
stays valid), all five `db_*_env_var_name` back to `""`, `db_name = "penpot"`.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** schedule the database export, take a backup on demand, and understand what this module lets you restore.

**You will:** move the backup CronJob schedule and retention · run an export now and find the
file in the backup bucket · see which file a restore actually reads.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated database backups. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Days to retain backup files. |
| `enable_backup_import` | `false` | **No** | Enable automatic import of database backup during deployment. |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"sql"` | Yes | Backup file format. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**`backup_file` is the file a restore reads**, as a bare file name in `gs://gcs-$SERVICE-backups/`
(default `backup.sql`). Nothing stages that file for Penpot, so a restore needs your own dump
uploaded under that name first. The backup covers the database, the shared disk with Penpot's uploaded
images and fonts, and the module's buckets (`backup_include_buckets`, on by default).

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. The CronJob schedule and the backup job's retention setting are updated. ~3 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Explore further

- **Restoring through the module (not run on this module).** Upload a PostgreSQL dump as
  `gs://gcs-$SERVICE-backups/backup.sql`, set `enable_backup_import = true` (with
  `backup_source = "gcs"`, `backup_format = "sql"`) and apply, then set it back to `false`. A restore
  only goes into a database without tables, so use it on a new site.
- Try `enable_backup_import = true` with `backup_file = ""`: the plan fails.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- A dump of the database alone does not hold the uploaded images; the archive that the backup job writes does.
- `backup_file` is a filename, not a `gs://` URI.
- Delete your manual Job afterwards: `kubectl delete job lab-export-now -n "$NS"`.

#### Revert

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** Run your own SQL scripts, in a guaranteed order, against the Penpot database during deployment.

**You will:** stage two scripts whose order matters · run them as the app user · read the Job log proving the order.
**Time:** 20 min · **Cost:** negligible · **Prerequisites / external setup:** a GCS bucket you create (Step 1). The module grants the workload service account read access to it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing custom SQL scripts. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as database root user. |

#### Step 1 — Configure

Stage two scripts where `02` fails if it runs before `01`:

```bash
export SQL_BUCKET="<your-bucket>"            # globally unique, e.g. $PROJECT-lab-sql
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
printf 'CREATE TABLE IF NOT EXISTS lab_order_check (id int);\n' > 01-create.sql
printf 'INSERT INTO lab_order_check VALUES (1);\n' > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-bucket>"   # the bucket you just created
custom_sql_scripts_path     = "sql"             # every .sql under sql/ runs, sorted by name
custom_sql_scripts_use_root = false             # run as the app's own DB user
```

#### Step 2 — Apply

**Update** (warning on `enable_custom_sql_scripts`). A bucket IAM grant and the scripts Job are created. ~5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Explore further

- Add `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) and change any script so the Job is re-created; the count grows on each run because `02` is not idempotent — design real scripts to be safe to re-run.
- `custom_sql_scripts_use_root = true` and a `CREATE EXTENSION IF NOT EXISTS pg_trgm;` script shows when root is needed.

#### Watch out for

- Scripts run in **filename** order; prefix them `01-`, `02-`…
- Do not edit Penpot's own tables this way: its migrations own that schema.
- Scripts must exist before the update; a missing prefix makes the Job find nothing.

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Then delete the staged bucket (Task 6 lists it too): `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** inspect the Gateway this module builds by default, see what it actually serves, and control its static IP.

**You will:** read the Gateway, route and certificate · see the site answer over https and the old
address redirect to it · see what turning the Gateway off changes.
**Time:** 30–40 min · **Cost:** the Gateway (a global external Application Load Balancer and a global static IP) is already billing in the baseline · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes. The 'nfsserver' tag is required for NFS connectivity. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Enable custom domain via Kubernetes Gateway API with SSL certificates. |
| `application_domains` | `[]` | **No** | Custom domain names for the application. (e.g., ['penpot.example.com']) |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP for predictable endpoint configuration. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate. |

**What the default Gateway fronts.** `enable_custom_domain = true` is the default, so the Gateway
exists from the first deploy. It leads to the frontend, whose nginx passes `/api`, `/assets` and the
WebSocket on to the backend inside the cluster.

**When the switch to https happens.** The certificate is only issued after the first deploy, so a new
site starts on its plain http address. The first **Update** after the certificate is ACTIVE moves the
site: its public address becomes `https://$HOST`, and the old address answers every request with a
308 redirect to it. A site that was installed before this feature needs two Updates, some ten
minutes apart: the first leads https to the pages, the second moves the site. If an Update stops with an
error during the move, run it again; the old address keeps working until then. The `https_status` output says why a site is, or is not yet, on https. With your
own domain the switch waits until the domain points to the Gateway. With `enable_cloud_deploy = true`
the pages stay on the plain address, because the Gateway then leads to one stage of the backend.

**Do not sign in while the site is on http:** the password travels unencrypted. Wait until `https_status` says
`https answers`.

**Changing the domain of a site that is already on https** interrupts it for the length of the Update: the old name
stops at once. If that Update fails, run it again; until then the site cannot be reached. Afterwards the site is on http
until the new certificate is ready, and the next Update moves it to https.

#### Step 1 — Configure

Nothing to change for the first part: inspect the baseline.

#### Step 2 — Apply

None.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gateway,httproute,healthcheckpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE
kubectl get healthcheckpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.config}{"\n"}'     # TCP, mirroring the liveness probe

OLD="http://$(kubectl get svc "$SERVICE-frontend" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')"

# The pages have their own Service behind the Gateway
kubectl get httproute -n "$NS" -o jsonpath='{range .items[0].spec.rules[*]}{.backendRefs[0].name}{"\n"}{end}'   # the last one: $SERVICE-frontend-pages

# After the certificate is ACTIVE and one more Update:
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$OLD/"      # 308 https://<a-b-c-d>.nip.io/
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"                  # 200: Penpot
```

Expected: the Gateway serves Penpot, and the frontend's old address only redirects to it.

#### Explore further

- **Turn the Gateway off** (`enable_custom_domain = false`, not update-safe): the Gateway,
  certificate and global IP are deleted. The backend Service then follows `service_type`
  (`LoadBalancer`) with a reserved regional IP of its own — a second public address for the API.
  Set `service_type = "ClusterIP"` at the same time if you do not want that. The web app goes back to
  its plain http address.
- `static_ip_name` renames the Gateway's IP (new address, new `nip.io` host, new certificate).
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes.

#### Watch out for

- A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports
  `PROGRAMMED`, and the certificate typically takes 10–60 minutes.

#### Revert

```hcl
enable_custom_domain = true
service_type         = "LoadBalancer"
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enable Identity-Aware Proxy for authentication via Kubernetes Gateway. |
| `iap_authorized_users` | `[]` | Yes | User emails authorized to access via IAP. |
| `iap_authorized_groups` | `[]` | Yes | Google Groups authorized to access via IAP. |
| `iap_oauth_client_id` | `""` | Yes | OAuth client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth client secret for IAP. Required when enable_iap is true. |

**What it covers.** IAP sits on the Gateway, in front of the pages and the API. The frontend's old
http address only redirects while IAP is on, also before https is ready. The Google sign-in itself was
not tested on this module.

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

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Penpot. A user not on the list sees an IAP access-denied page.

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

`curl` to `https://$HOST/` returns 200 again. Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** Point the app at a Redis server and understand exactly which variables the module injects, with and without a password.

**You will:** set `redis_auth` and see `REDIS_URL` disappear and `REDIS_AUTH` appear as a secret.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. |
| `admin_ip_ranges` | `[]` | Yes | IP CIDR ranges permitted for administrative access. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the load balancer. |
| `enable_redis` | `true` | Yes | Enables Redis as the Penpot WebSocket pub/sub event bus. Mandatory for real-time collaboration. |
| `redis_host` | `""` | Yes | Hostname or IP of the Redis server. Leave blank to use the NFS server IP. |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty for unauthenticated instances. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**Redis is mandatory for Penpot** — real-time collaboration and the exporter use it. The start-up
wrappers of the backend and the exporter set `PENPOT_REDIS_URI`: when the tenant's shared Redis has a
password, from the platform's address, which holds it; with `redis_auth` set, from the secret the
module builds with your password; otherwise as `redis://$REDIS_HOST:$REDIS_PORT/<database>` without a
password. `redis_auth` describes a Redis server of your own: set it together with `redis_host`. This was
read from the code, not tested. With the made-up password of Step 1 Penpot cannot use Redis: read the
variables, then revert.

**Cloud Armor and CDN** (`enable_cloud_armor`, `admin_ip_ranges`, `enable_cdn`) are in this
group too. They attach to the Gateway, in front of the pages and the API; the old http address only
redirects while Cloud Armor is on. `cloud_armor_policy_name` is not used. To see the mechanics, set
`enable_cloud_armor = true` with your range in `admin_ip_ranges` and read the policy back with
`gcloud compute security-policies list --project="$PROJECT"`. A rule takes a few minutes to apply.

#### Step 1 — Configure

```hcl
enable_redis = true
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Step 2 — Apply

**Update**. The explicit-secrets Secret is updated and the pod rolls. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6379
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Compare with the baseline, where `REDIS_URL` was present and `REDIS_AUTH` absent.

#### Explore further

- Do not set `enable_redis = false`: Penpot's backend then falls back to the NFS server's IP
  for Redis anyway, and collaboration depends on it.
- Point `redis_host` at a Memorystore instance's private IP (`gcloud redis instances list --region="$REGION"`) for a managed Redis.

#### Watch out for

- An app that reads `REDIS_URL` must build it itself once `redis_auth` is set, because the module stops composing a URL rather than embed the password in it.
- Pointing `redis_host` at a non-existent address deploys fine and fails only inside the app. With network segmentation (Lab 6) on, the NetworkPolicy allows egress to the configured Redis host.

#### Revert

```hcl
redis_auth = ""
```

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** Turn on detailed Cloud Audit Logs for the project, and understand how the module builds — or honestly declines to build — a VPC Service Controls perimeter.

**You will:** enable data-access audit logs and read them back · request a VPC-SC perimeter in dry-run and read the module's own report of whether it was created.
**Time:** 15 min · **Cost:** increased Cloud Logging volume · **Prerequisites / external setup:** **[External setup required for VPC-SC]** the project must belong to an **organisation**, the deployer needs Access Context Manager admin at organisation scope, `admin_ip_ranges` must be non-empty, and a folder-nested project needs `organization_id`. In a RAD-managed project the VPC-SC fields are hidden. Audit logging needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all GCP services in the project. |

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

curl -s "$FRONT/" >/dev/null           # generate a secret read on the next pod start, or wait a few minutes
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

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and the pods are replaced (Recreate while NFS is mounted, so expect a short gap).

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export, your cron jobs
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
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i -E "migrat|PSQLException|password authentication" | tail -5
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Penpot backend (JVM) log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="penpot"` for the app only, or `severity>=ERROR` for failures.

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
- **Penpot's web app loads but sign-in or editing fails, or the backend log shows database errors:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (a namespace ResourceQuota; this module does not create one), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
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
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 8 | Secret `penpot-smtp-password` you created | `gcloud secrets delete penpot-smtp-password --project="$PROJECT"` |
| Lab 11 / Lab 17 | Manual Jobs (`lab-cron-manual`, `lab-export-now`) | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 18 | Your staged SQL bucket | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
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

### Penpot-specific notes for Tasks 3–6

- **Which address to open.** `$FRONT` until the site is on https, then the Gateway's address
  `https://$HOST`; the old address redirects to it (Lab 19).
- **Upgrading Penpot.** Pin `application_version` (Lab 3); all three images move together and the
  backend applies its migrations on start. Take a backup first (Lab 17).
- **Backend not Ready.** Read its log: a database error means the proxy sidecar or `db-init`; a
  Redis error means the NFS/Redis VM is down or `redis_host` is wrong (Lab 21); a container killed
  for memory means `jvm_max_heap` does not fit `memory_limit` (Labs 4–5).
- **Exports fail.** Check `$SERVICE-exporter` is running and the backend's `PENPOT_EXPORTER_URI`
  points at it (Task 2).
- **Uploads fail.** Check that the shared disk is mounted in the backend at `/mnt/nfs` and in the
  frontend at `/opt/data` (Lab 13).
- **Tear-down.** Deleting the deployment drops the Penpot database, its folder on the shared disk with
  the uploads, its buckets (the backups included) and the frontend IP. Take a backup (Lab 17) and copy it
  out of the project first.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `175` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `application_database_name` | `"gkeappdb"` | Yes | **Inert**: the database is always named after `SERVICE`. |
| `application_database_user` | `"gkeappuser"` | Yes | **Inert**: the user is always named after `SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Free-text description for the platform and documentation. |
| `application_display_name` | `"App_GKE Application"` | Yes | Human-readable name used in the monitoring dashboard title and the static IP description. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Socket path setting. On GKE the proxy listens on TCP loopback and this path is not mounted into the app container, so it has no visible effect. |
| `container_build_config` | see `variables.tf` | Yes | Cloud Build settings: `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `container_image` | `""` | Yes | Image URI for `prebuilt`, or the source image when mirroring. |
| `container_image_source` | `"custom"` | Yes | `custom` builds with Cloud Build; `prebuilt` deploys `container_image` as-is (plan fails if it is empty). |
| `container_protocol` | `"http1"` | Yes | `h2c` advertises `appProtocol: kubernetes.io/h2c` on the Service port so Gateway backends speak HTTP/2 cleartext (gRPC). |
| `container_resources` | see `variables.tf` | Yes | Limits plus optional `cpu_request`, `mem_request` (note: `mem_request`, not `memory_request`), `ephemeral_storage_limit`, `ephemeral_storage_request`. Requests default to the limits. |
| `database_type` | `"POSTGRES"` | **No** | `POSTGRES`, `MYSQL`, a pinned version such as `POSTGRES_17`, or `NONE`. `NONE` also requires `enable_cloudsql_volume = false` (plan-time check). Changing the engine later points the app at a different, empty database. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Only applies when database_type is a PostgreSQL variant (e.g., 'POSTGRES', 'POSTGRES_17'). Not referenced in deployment resources — used for input validation only (validates that database_type is a PostgreSQL variant when true). The extension list and enabled flag are injected from the application module configuration when this foundation module is called from a wrapper such as Django_GKE; setting this variable when deploying App_GKE standalone has no effect. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `network_name` | `""` | Yes | VPC to use; required only when several Services_GCP networks exist. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_GKE standalone has no effect on deployment. |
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
| Lab 3 — Application Identity | Rename what operators see, pin the Penpot release for all three images, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size and scale the Penpot backend with the HPA, add a disruption budget, and resize a running pod |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic |
| Lab 7 — StatefulSet / PVC | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read |
| Lab 8 — Module settings | Give Penpot an SMTP server for invitations and password resets, and supply the password it needs |
| Lab 10 — Observability | See which probe settings are live, and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Move the shared NFS mount, prove files survive a restart, and see the two things NFS does for Penpot |
| Lab 14 — Cloud Storage | See where Penpot keeps uploads, add a bucket and a GCS Fuse mount, and encrypt the buckets with CMEK |
| Lab 16 — Database Backend | Find Penpot's database and credentials, add env-var aliases for them, and run an automatic password rotation end to end |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see which file a restore actually reads |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the app database |
| Lab 19 — Access & Networking | Inspect the Gateway the module builds by default, see the site move to https, and control its static IP |
| Lab 20 — Identity-Aware Proxy | Turn on IAP for Penpot's web app and API |
| Lab 21 — Redis Cache | See the Redis variables Penpot depends on and how a Redis password reaches the backend; read what Cloud Armor would cover |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
