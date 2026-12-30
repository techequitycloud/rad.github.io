---
title: "PeerTube on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy PeerTube on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# PeerTube on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/PeerTube_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the first
deploy and the certificate; each feature lab 15–40 minutes; every lab end to end about 9–10 hours.

PeerTube is an open-source video hosting platform that federates over ActivityPub: channels,
videos and comments on one instance can be followed and watched from other PeerTube instances.
The **PeerTube on GKE** module deploys it as a Kubernetes Deployment on the shared GKE Autopilot
cluster, listening on port 9000 and backed by Cloud SQL for PostgreSQL 15 through a Cloud SQL
Auth Proxy sidecar. It is a thin wrapper: the PeerTube-specific pieces come from the shared
PeerTube application configuration —

- a **custom image** built from `chocobozzz/peertube` (tag `v9.0.1` when `application_version`
  is `latest`). Its entrypoint copies the platform's `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` into
  PeerTube's own `PEERTUBE_REDIS_*` names, derives PeerTube's public hostname from
  `GKE_SERVICE_URL` when `host` is empty, waits for PostgreSQL, and then hands over to the image's
  own entrypoint, which starts PeerTube as the `peertube` user (uid 999). PeerTube creates its
  schema and the `root` administrator itself on first boot;
- the **`db-init` job**, which creates the database role and database and the two extensions
  PeerTube needs, `pg_trgm` and `unaccent`;
- **four generated secrets** — `PEERTUBE_SECRET`, the `root` password `PT_INITIAL_ROOT_PASSWORD`,
  and an HMAC access key and secret for a dedicated storage service account (`pt-store-…`);
- **two buckets**: `gcs-$SERVICE-videos`, which PeerTube writes through its S3-compatible
  object-storage client and which is **public** so browsers fetch video files straight from it;
  and `gcs-$SERVICE-data`, mounted with the GCS Fuse CSI driver at `/data` for PeerTube's local
  state (plugins, logs).

Everything else — the Gateway, secrets sync, jobs, backups, security and monitoring — comes from
the App_GKE foundation. Three things matter throughout the lab:

- **PeerTube is served through the Gateway by default** (`enable_custom_domain = true`): a global
  HTTPS load balancer with a Google-managed certificate for a `<ip-with-dashes>.nip.io` host. That
  host is also the one PeerTube writes into every federated object.
- **Redis is mandatory.** PeerTube's job queue (transcoding, federation delivery, notifications)
  runs on Redis. With `redis_host` empty the foundation points `REDIS_HOST` at the `Services_GCP`
  NFS server VM, which also runs Redis — which is why `enable_nfs` defaults to `true` even though
  PeerTube writes nothing to the NFS share.
- **The database is reached through the proxy on `127.0.0.1`**, without TLS
  (`PEERTUBE_DB_SSL = "false"`); the proxy encrypts the connection to Cloud SQL.

Live streaming is not reachable from outside: RTMP ingest uses TCP ports 1935/1936, which exist in
the pod but are not exposed by this module.

This lab is about operating the **GKE module and the Google Cloud platform**, not PeerTube's
video features. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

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
| Task 1 | 1 | Deploy PeerTube with defaults, sign in as the `root` administrator through the Gateway, and find every resource it created | 40–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Pin the PeerTube image tag and trace the new build and rollout, and decide `host` and the `root` email before real content exists | 15–20 min | No | Custom `host` only: a domain you control |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, watch credential-looking values get moved into a Kubernetes Secret, and give PeerTube an SMTP server | 20 min | Negligible | SMTP only: a mail provider |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Move PeerTube's `/data` from GCS Fuse to a per-pod persistent disk with a StatefulSet and **prove** persistence with a write–restart–read | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Keep the app available during node upgrades with a PodDisruptionBudget and spread replicas across zones | 20 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Read PeerTube's probes (which also drive the Gateway health check), and add an uptime check on `/api/v1/config` and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Move the shared NFS mount, prove files survive a restart, and see why PeerTube needs NFS for Redis although it writes nothing there | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Add a bucket and a GCS Fuse mount without losing PeerTube's `/data` mount, see where videos really go, and encrypt the buckets with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See the Redis variables PeerTube's job queue depends on, and how setting a password changes them | 15 min | No | None |
| [Lab 16](#lab-16--database-configuration-group-16) | 16 | Find PeerTube's database identity, see which settings really name it, and run a real password rotation | 40 min | Small (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see which file a restore reads | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the PeerTube database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the Gateway API load balancer PeerTube already runs behind, move it to your own domain, and control its static IP | 30 min | Already in the baseline | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of PeerTube with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy PeerTube from the RAD platform, sign in as its `root` administrator through the Gateway,
  and locate every resource it provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use.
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
- **Bringing your own project?** Before the first deploy into it, the deployment confirmation dialog asks you to prove you control it (**Get verification code**, run the commands it shows as a project Owner, then **Verify**) and to give the RAD deployment service account the **Owner** role. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="peertube"           # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$LOCATION" --project="$PROJECT"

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
  --filter="name~${SERVICE}$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` and `DB_SECRET` are empty until the first deploy has finished; re-run the
block after Task 1. Task 1 adds `HOST` and `URL` (the public HTTPS address). Several labs below
were written for the foundation's generic form and refer to `LB_IP`; on this module the
equivalent is the Gateway address, so Task 1 also sets `LB_IP` to it.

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

What the defaults give you: one PeerTube pod (2 vCPU / 2 GiB) autoscaled from 1 to 3 pods by an
HPA (`min_instance_count = 0` still runs one pod — the HPA never goes below 1); a Deployment with
the `Recreate` update strategy (because NFS is mounted at `/mnt/nfs`); a Cloud SQL Auth Proxy
sidecar, so PeerTube reaches PostgreSQL on `127.0.0.1`; `gcs-<service>-data` mounted at `/data`
through the GCS Fuse CSI driver (as uid/gid 999); a Gateway with a reserved global IP, a
Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); a PostgreSQL database and user named after the service, with
`pg_trgm` and `unaccent`; the four PeerTube secrets and the database password in Secret Manager;
the public `gcs-<service>-videos` bucket and the foundation's `gcs-<service>-backups`; a nightly
database-export CronJob; a PodDisruptionBudget; and Redis on the shared NFS VM.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **PeerTube (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

   If you already own the domain PeerTube will live on, read Labs 3 and 19 before deploying:
   PeerTube writes its hostname into every federated object the first time real content exists.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   PeerTube image with Cloud Build, creates the secrets, the storage service account and its HMAC
   key, the buckets, the namespace and the Kubernetes Secrets synced from Secret Manager, and runs
   the one-shot jobs: the foundation's `nfs-setup`, `db-create` and extension install, then
   PeerTube's `db-init`. Finally it creates the Deployment — whose first start creates PeerTube's
   schema and the `root` account — and the Gateway. In a project RAD created for you, the apply
   also lifts the folder's public-access-prevention policy for this project and waits 90 seconds
   before making the `videos` bucket public. A first deploy takes roughly **25–40 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites** so
   `NS`, `SERVICE`, `PREFIX` and `DB_SECRET` are populated, then list what is in the namespace and
   find the public address:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the PeerTube Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21). A fresh Gateway can return `404`/`502` or refuse TLS for
   5–15 minutes after it reports `PROGRAMMED`, and the `nip.io` certificate typically takes
   10–60 minutes to become `ACTIVE`; wait before diagnosing anything.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. Select an existing project on the RAD platform or enter the ID of an external GCP project. When deploying into an external project, you must grant the Owner role to the RAD GCP Project agent service account. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm PeerTube is up through the Gateway. `/api/v1/config` is public, unauthenticated, and
   is the liveness path:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/config"     # expect 200
   curl -s "$URL/api/v1/config" | head -c 400; echo                  # PeerTube's instance config as JSON
   ```

   In the 2026-08-12 record this path answered **200** from the Service and through the Gateway.

2. Check the hostname PeerTube was given. With `host` empty the entrypoint derives it from the
   injected `GKE_SERVICE_URL` and logs the result:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo GKE_SERVICE_URL=$GKE_SERVICE_URL; echo DB=$PEERTUBE_DB_HOSTNAME:$PEERTUBE_DB_PORT SSL=$PEERTUBE_DB_SSL; echo REDIS=$REDIS_HOST NFS=$NFS_SERVER_IP'
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep "derived from platform service URL"
   ```

   Expect `GKE_SERVICE_URL` = `https://<ip-with-dashes>.nip.io` (the same as `$URL`), the database
   on `127.0.0.1:5432` with `SSL=false` (the proxy sidecar), `REDIS` equal to `NFS` (the shared
   VM), and the log line `PEERTUBE_WEBSERVER_HOSTNAME not set — derived from platform service URL: <ip-with-dashes>.nip.io`.

3. Check the probe path at the pod, the way kubelet calls it. The module's image adds `curl`:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:9000/api/v1/config
   # 200 — a literal 200 is what the Gateway health check needs
   ```

4. Read the `root` password and sign in:

   ```bash
   ROOT_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~peertube-root-password" \
     --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ROOT_SECRET" --project="$PROJECT"
   ```

   Open `$URL/login` and sign in as **`root`** with that password. PeerTube reads
   `PT_INITIAL_ROOT_PASSWORD` only on the first boot, when no user exists yet; after that the
   password lives in PeerTube's database, so change it in PeerTube, not in Secret Manager. The
   account's email is `admin_email` (default `admin@example.com`; Lab 3).

5. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~peertube" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud storage managed-folders get-iam-policy "gs://gcs-$SERVICE-videos/web-videos/" --format=json | grep -A4 allUsers
   # roles/storage.legacyObjectReader for allUsers: anyone who has a file's address can read it, nobody can list
   curl -s -o /dev/null -w "%{http_code}\n" "https://storage.googleapis.com/gcs-$SERVICE-videos"   # expect 403
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.containers[*].name}{"\n"}'
   ```

   **Some folders of the `videos` bucket are public by design** (videos, playlists,
   captions, pictures, torrents): PeerTube's player fetches these files straight from it.
   Whoever learns a file's address can read it, also of a video marked private in PeerTube. Original
   uploads, data exports and unfinished uploads are private. **Never rotate `PEERTUBE_SECRET` casually**: it signs
   PeerTube's tokens, and replacing it signs everyone out.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Identity (Group 2)

> **Objective:** Send monitoring alerts to named people and apply cost-attribution labels to every resource the module creates.

**You will:** add `support_users` and see the notification channels, default alerts and GKE dashboard appear · add `resource_labels` and confirm they land on an **already existing** namespace, Deployment and bucket.
**Time:** 15 min · **Cost:** none beyond alert/dashboard objects · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access to the project and added as recipients for monitoring alerts and notifications. (e.g., ['admin@example.com', 'ops@example.com']) |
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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a GKE dashboard named after the application (`peertube`). Google sends a verification email to new notification addresses.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/api/v1/config" >/dev/null; done`) to see request and CPU panels move.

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

> **Objective:** version PeerTube deliberately, trace a version change through to a new image and
> rollout, and settle PeerTube's public identity before real content exists.

**You will:** pin `application_version` and watch a new build and rollout · see which naming
fields this module actually uses · read how `host`, `admin_email`, registration and live
streaming reach PeerTube.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** a custom `host` needs a
domain you control, routed to this deployment first (Lab 19).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"peertube"` | **No** | Application name used in resource naming. Must start with a letter and contain only lowercase letters, numbers, and hyphens (1-20 characters). (e.g., "gkeapp") |
| `application_display_name` | `"PeerTube"` | Yes | Human-readable application name for display purposes. (e.g., "GKE Application") |
| `application_version` | `"latest"` | Yes | PeerTube release to run, as an exact tag of its image. 'latest' means the tested release 'v9.0.1', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. A moving tag such as 'production' follows every new release without a test and is not recommended. |
| `description` | see `variables.tf` | Yes | Brief description of the PeerTube deployment's purpose. Populates the GKE workload description field and platform documentation. (e.g., 'PeerTube - Federated Video Hosting Platform') |
| `host` | `""` | Yes | Public domain PeerTube will be reachable on (bare hostname, no scheme — e.g. 'videos.example.com'). Baked into every local ActivityPub actor/object URI the first time the server boots with real data, and IMMUTABLE after: PeerTube detects a domain mismatch at boot and won't federate correctly until the operator runs its `update-host` maintenance script. Leave empty to let the entrypoint derive it from GKE's own predicted service URL at container start. Override with a real custom domain before production use. |
| `admin_email` | `"admin@example.com"` | Yes | Email address assigned to the auto-created 'root' administrator account on first boot. |
| `enable_open_registration` | `false` | Yes | Allow new users to sign themselves up. Defaults to false — enable deliberately for a public instance. |
| `enable_live_streaming` | `false` | Yes | Enable PeerTube's RTMP/RTMPS live-streaming ingest. RTMP ingest (ports 1935/1936) is a raw TCP protocol inherited as EXPOSEs on the image, but the extra LoadBalancer Service ports needed to actually reach them from outside the cluster are NOT wired by this module in this pass — enabling this only makes the feature available to clients that can already reach the pod directly. Defaults to false. |

**What each setting really does in this module.**

- `application_version` is the `chocobozzz/peertube` tag the image is built from (the
  `PEERTUBE_VERSION` build argument). `latest` resolves to the exact release `v9.0.1`; any other
  value is used as written.
- `application_display_name`, `application_description` and `description` are **not used**: the
  PeerTube configuration passes `application_name` as the display name and sets no description,
  so the dashboard keeps the name `peertube` whatever you enter here.
- `host` becomes `PEERTUBE_WEBSERVER_HOSTNAME`. Empty means the entrypoint derives it from
  `GKE_SERVICE_URL` (the Gateway's `nip.io` host) at every start (Task 2). PeerTube writes this
  hostname into every local ActivityPub actor and object, so **decide it before real content
  exists**: changing it later needs PeerTube's own `update-host` maintenance script. The wrapper
  always sets `PEERTUBE_WEBSERVER_HTTPS = "true"` and port 443, which matches the Gateway.
- `admin_email` becomes `PEERTUBE_ADMIN_EMAIL`, the `root` account's address, applied when PeerTube
  creates `root` on first boot.
- `enable_open_registration` becomes `PEERTUBE_SIGNUP_ENABLED`.
- `enable_live_streaming` becomes `PEERTUBE_LIVE_ENABLED`. PeerTube then offers live streams, but
  RTMP ingest on ports 1935/1936 has no Service port and no Gateway route, so encoders outside the
  cluster cannot reach it.

#### Step 1 — Configure

```hcl
application_version      = "<a PeerTube release tag>"   # a tag published for chocobozzz/peertube; was "latest"
enable_open_registration = true                          # lets visitors create accounts
# host                   = "videos.<your-domain>"        # only before real content, and once that host reaches this deployment (Lab 19)
```

#### Step 2 — Apply

**Update**. The version change runs Cloud Build, then the pod is replaced (Recreate, so a short
gap); on its first start PeerTube applies its own database migrations.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
kubectl get pods -n "$NS" -l app="$APP"                                  # a new pod, all containers Ready
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv PEERTUBE_SIGNUP_ENABLED PEERTUBE_ADMIN_EMAIL PEERTUBE_LIVE_ENABLED'
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/config"           # 200
```

Expect a new image reference, a new pod, and `true` for `PEERTUBE_SIGNUP_ENABLED`. The PeerTube
login page now shows a **Create an account** link. Your videos and channels survive: they live in
Cloud SQL and the buckets, not in the pod. The pods use `imagePullPolicy: Always` for custom
images, so a rebuilt image under a reused tag is still pulled.

#### Explore further

- Set `application_display_name = "Lab PeerTube"` and apply: the dashboard title (Lab 2) stays as
  it was — confirming the field is inert on this module.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded
  in every resource name; a change creates a new namespace, database, buckets and secrets —
  including a new `root` password and HMAC key — and orphans the old ones.
- **Set `host` only to a name that already reaches this deployment, and before real content
  exists.**
- Changing `admin_email` after the first boot changes the variable, not the `root` account.
- PeerTube's migrations do not run backwards; take a backup (Lab 17) before changing the version.

#### Revert

```hcl
application_version      = "latest"
enable_open_registration = false
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many pods run and how big they are, choose between horizontal (HPA) and vertical (VPA) autoscaling, and learn which runtime settings are applied only when the workload is created.

**You will:** raise the HPA floor and ceiling and watch a second pod appear · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see the plan refuse VPA with a minimum above 1.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created without deploying the actual GKE workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. VPA automatically optimizes resource requests. (e.g., false) |
| `min_instance_count` | `0` | Yes | Minimum number of pod replicas (0-1000). Set to 0 to scale to zero when idle (cost-effective). |
| `max_instance_count` | `3` | Yes | HPA `maxReplicas`; also the cost ceiling. Must be ≥ min (plan-time check). |
| `container_port` | `9000` | Yes | TCP port that the PeerTube application listens on inside the container. The Kubernetes Service routes incoming traffic to this port. Must match the port PeerTube binds to (PEERTUBE_LISTEN_PORT). Defaults to 9000. |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). Maximum time a request can take. (e.g., 300) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' for standard HTTP/1.1 (default for most applications), or 'h2c' for HTTP/2 cleartext (required for gRPC services). |
| `enable_image_mirroring` | `true` | Yes | Enable container image mirroring to Artifact Registry. When enabled, the image is pulled from the source and pushed to the project's Artifact Registry. Required for some applications to ensure stability and availability. (e.g., true) Not shown in the form: this setting has no effect; the module decides whether the image is copied. |
| `enable_cloudsql_volume` | `true` | Yes | Enable Cloud SQL Auth Proxy sidecar for database connections. When enabled, the Cloud SQL Auth Proxy runs as a sidecar container, allowing connections via localhost. (e.g., true) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Mount path for Cloud SQL Unix socket (e.g., '/cloudsql'). Only used when enable_cloudsql_volume is true. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. Use for advanced GKE or load balancer configuration not exposed as a first-class Terraform attribute. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. These are in addition to resource_labels and can be used for service-level cost attribution or operational grouping. (e.g., &#123; category = "production", tier = "frontend" }) |
| `cpu_limit` | `"2000m"` | Yes | CPU limit allocated to each PeerTube container instance. Specified in millicores (e.g., '1000m' = 1 vCPU) or whole numbers (e.g., '2'). PeerTube's own FAQ recommends up to 8 vCPU when transcoding runs co-located with the server — GKE Autopilot bills per-pod-request, so size to real load. (e.g., '2000m', '4000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit allocated to each PeerTube container instance. Specified in Mi or Gi (e.g., '512Mi', '2Gi'). PeerTube's own FAQ recommends up to 8Gi when transcoding runs co-located with the server. (e.g., '2Gi', '4Gi') |

**Module-specific notes.** On this module `cpu_limit` and `memory_limit` are the live size
settings (default 2 vCPU / 2 GiB); they reach the pod through the PeerTube configuration, and the
foundation's `container_resources` is ignored. Transcoding runs inside the PeerTube container, so
it is the setting to raise for heavy uploads. `container_port` must stay `9000`: the PeerTube
configuration also sets `PEERTUBE_LISTEN_PORT` from it.

#### Step 1 — Configure

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
cpu_limit          = "4000m"   # the pod is replaced with this size (see Verify)
memory_limit       = "4Gi"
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
- **Prebuilt image:** `container_image_source = "prebuilt"` with an empty `container_image` fails the plan — try it to see the message. A real prebuilt image must listen on `container_port` and answer the probe path, or the rollout never becomes Ready. On this module keep `custom`: the upstream image lacks the entrypoint that hands PeerTube its Redis host and public hostname.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `max_instance_count` × the DB connections per pod must stay under Cloud SQL's `max_connections`.
- **More than one PeerTube pod has not been tested.** The default ceiling of 3 lets the HPA add
  pods under CPU load — which transcoding produces. Each pod runs its own job-queue workers
  against the shared Redis and mounts the same `/data` bucket through GCS Fuse. If that worries
  you, set `max_instance_count = 1`.

#### Revert

```hcl
min_instance_count = 0
max_instance_count = 3
timeout_seconds    = 300
cpu_limit          = "2000m"
memory_limit       = "2Gi"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

The HPA scales back to one pod.

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Static environment variables for the application as key-value pairs (e.g., &#123;APP_ENV='production', LOG_LEVEL='info'}). |
| `secret_environment_variables` | `{}` | Yes | Environment variables from Secret Manager. Map environment variable name to Secret Manager secret name (e.g., &#123;API_KEY='my-api-key-secret'}). |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. Configures Pub/Sub notifications. (e.g., '2592000s' for 30 days, '7776000s' for 90 days) |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after creating/updating a secret before dependent steps run. |
| `smtp_host` | `""` | Yes | Hostname of the SMTP server used for outgoing email (e.g. 'smtp.sendgrid.net', 'smtp.mailgun.org'). Enables email verification, password-reset, and notification email. Leave empty to disable email functionality. |
| `smtp_port` | `587` | Yes | TCP port of the SMTP server. Use 587 for STARTTLS (recommended) or 465 for implicit TLS. Only used when smtp_host is set. |
| `smtp_user` | `""` | Yes | SMTP authentication username. Often the same as the sender email address. Only used when smtp_host is set. |
| `smtp_password` | `""` | Yes | SMTP authentication password. If left empty, an auto-generated random value is stored in Secret Manager. Supply an explicit value to use an existing SMTP credential (e.g. an API key or app password). Treated as sensitive. |
| `smtp_secure_enabled` | `false` | Yes | Enable implicit TLS on the SMTP connection. Set to true when smtp_port is 465. Leave false for port 587 (STARTTLS is negotiated automatically). |
| `mail_from` | `""` | Yes | Sender email address shown in all outgoing PeerTube emails (e.g. 'noreply@videos.example.com'). Only used when smtp_host is set; defaults to noreply@&lt;host> when left empty. |

**PeerTube's mail settings are their own variables in this group, and they are all-or-nothing on
`smtp_host`.** With `smtp_host` empty (the default) the module sets no mail variables at all. With
it set, PeerTube receives `PEERTUBE_SMTP_HOSTNAME`, `_PORT`, `_USERNAME`, `_TLS` (from
`smtp_secure_enabled`) and `_FROM` (`mail_from`, or `noreply@<host>` when empty —
`noreply@example.com` while `host` is empty), and `PEERTUBE_SMTP_PASSWORD` from a Secret Manager
secret. `smtp_password` empty does **not** mean "no password": the module then generates a random
one, which your provider will reject.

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/v1/config"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/api/v1/config / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/v1/config
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

PeerTube ignores the `LAB_*` variables; they only show the mechanism. Keys you add are merged
over the PeerTube configuration's own variables, so a key such as `PEERTUBE_SIGNUP_ENABLED` here
overrides what the module computed.

A pod whose containers are all `Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting.

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.
- **SMTP** (needs a mail provider; not tested on this module):

  ```hcl
  smtp_host           = "smtp.<your-provider>"
  smtp_port           = 587
  smtp_user           = "<smtp-user>"
  smtp_password       = "<smtp-password>"   # stored in Secret Manager, synced as PEERTUBE_SMTP_PASSWORD
  smtp_secure_enabled = false               # true for implicit TLS on port 465
  mail_from           = "noreply@<your-domain>"
  ```

  Read back `kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'env | grep ^PEERTUBE_SMTP_ | cut -d= -f1'`
  (names only), then use PeerTube's password-reset form for `root` and check the mailbox.
  Clearing `smtp_host` removes the variables and the password secret again.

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
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. When true, the module adds the 'istio-injection: enabled' label to the namespace, causing Istio to inject an Envoy sidecar into every pod. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type: 'ClusterIP' (internal only), 'LoadBalancer' (external access), or 'NodePort'. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. (e.g., 'ClusterIP' or 'LoadBalancer') |
| `workload_type` | `"Deployment"` | **No** | Kubernetes workload type: 'Deployment' (stateless) or 'StatefulSet' (stateful). (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `30` | Yes | SIGTERM → SIGKILL grace period (0–3600). |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation, restricting pod-to-pod traffic to within the same namespace. (e.g., false) |
| `gke_cluster_name` | `""` | Yes | Target cluster; empty = discover the Services_GCP cluster. |
| `namespace_name` | `""` | Yes | Explicit namespace; empty = `SERVICE`. Changing it on a running app moves every Kubernetes object to a new namespace — treat it as create-time. |
| `session_affinity` | `"ClientIP"` | Yes | `ClientIP` (sticky per client IP) or `None`. |
| `deployment_timeout` | `1800` | Yes | How long the apply waits for the rollout to finish. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
extra_service_ports = [{
  name        = "metrics"     # must be unique among the Service's ports
  port        = 9090          # TCP only: one L4 LB cannot mix TCP and UDP
  target_port = 9000          # PeerTube's HTTP port
  protocol    = "TCP"
}]
session_affinity                 = "None"   # spread requests across pods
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
# http 80->9000/TCP, metrics 9090->9000/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic through the Gateway, and Redis
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/config"     # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- bash -c 'exec 3<>/dev/tcp/$REDIS_HOST/$REDIS_PORT && echo redis reachable'
```

Then sign in to PeerTube and open **My library**: that page reads the database, so it proves the
pod still reaches Cloud SQL through the proxy. The extra port is on the Service only (the Gateway
routes port 443 to the main port).

**Not covered by the policy:** PeerTube's object storage client talks to
`https://storage.googleapis.com`, which is HTTPS to Google APIs and allowed; federation with other
instances is HTTPS to arbitrary hosts. Check `kubectl logs -n "$NS" "$WL" -c "$APP"` for
federation errors after enabling segmentation — this has not been tested on this module.

The NetworkPolicy explicitly allows the load balancer and health-check ranges, client traffic on the container port (an L4 load balancer preserves the client IP), DNS, HTTPS to Google APIs, egress to the real Cloud SQL private IP and to the Redis host.

#### Explore further

- `service_type` has no visible effect while the Gateway is on: the Service is created as `ClusterIP` anyway (Lab 19). Reach it directly with `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- `deployment_strategy` **is** forwarded to the foundation, although its description says it is not referenced. Leave it `null` here: with NFS mounted the foundation infers `Recreate`, and two PeerTube pods overlapping on one `/data` bucket has not been tested.
- `namespace_name = "lab-shared"` (on a fresh deployment) places the app in a namespace you name; `NS` and `SERVICE` then differ.

#### Watch out for

- Enable segmentation only after mapping the app's real traffic. The module covers DB, Redis, DNS, Google APIs and the LB; anything else (a third-party API on a non-443 port, another namespace) is blocked.
- `extra_service_ports` must stay TCP-only on a LoadBalancer Service — mixing UDP leaves the Service stuck permanently.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
extra_service_ports              = []
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 30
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
| `stateful_pvc_enabled` | `false` | **No** | Enable Persistent Volume Claim for StatefulSet. Only used when workload_type is 'StatefulSet'. (e.g., false) |
| `stateful_pvc_size` | `"10Gi"` | Yes | PVC size, e.g. `"10Gi"` — required when enabled (plan-time check). |
| `stateful_pvc_mount_path` | `"/data"` | Yes | Where the PVC is mounted — required when enabled; must differ from `nfs_mount_path` and any GCS mount (plan-time check). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | Yes | Kubernetes StorageClass used to provision the StatefulSet PVCs. Determines the disk type and access mode. Leave null to use the cluster's default StorageClass. For GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) is the default. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `true` | **No** | Create a headless service for the StatefulSet to enable stable network identities. (e.g., true) |
| `stateful_pod_management_policy` | `"OrderedReady"` | Yes | `OrderedReady` or `Parallel`. |
| `stateful_update_strategy` | `"RollingUpdate"` | Yes | `RollingUpdate` or `OnDelete`. |

**On this module the PVC replaces PeerTube's `/data` mount.** With `stateful_pvc_enabled = true`
the wrapper turns the GCS Fuse `/data` volume off and the foundation mounts the PVC at
`stateful_pvc_mount_path`, which defaults to `/data` — so PeerTube's local state (plugins,
saved settings, logs, temporary files) moves onto a real block device. Nothing is copied across:
files already in `gcs-$SERVICE-data` stay in the bucket and the new disk starts empty, so
plugins and saved settings go missing, and so do thumbnails and avatars made before version 9.
Videos and everything version 9 adds to them are unaffected (they live in the `videos` bucket).
Do this on a fresh deployment, or accept the loss.

#### Step 1 — Configure

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"         # PeerTube's local state; NOT /mnt/nfs — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 999             # PeerTube runs as uid/gid 999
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
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 999
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data /mnt/nfs   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /data/lab7-marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /data/lab7-marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/config"   # 200: still serving
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /data             # PeerTube recreated its directories
```

#### Explore further

- Try `stateful_pvc_mount_path = "/mnt/nfs"` (the NFS path): the plan fails — *"A container cannot mount two volumes at one path."*
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- Raise `min_instance_count` to 2: a second pod `$SERVICE-1` starts only after `-0` is Ready (`OrderedReady`) and gets its **own** PVC `data-$SERVICE-1` — per-pod storage is not shared storage, so the two PeerTube pods would each have their own local state (not tested).

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- Changing `stateful_pvc_storage_class` later affects only new PVCs; existing disks keep their class with no plan diff.
- The default class is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on lab projects; scaling to zero **keeps** PVCs.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a provider bug). The change has usually landed: run **Update** again unchanged; it completes.

#### Revert

```hcl
workload_type                  = "Deployment"       # back to Deployment
stateful_pvc_enabled           = false
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 0                  # returning to Deployment restores the GCS Fuse /data
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`). **PVCs are not deleted with the StatefulSet** — remove them to stop paying: `kubectl delete pvc -n "$NS" -l app="$APP"` (or `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 9 — Reliability (Group 9)

> **Objective:** Keep the app serving through voluntary disruptions such as Autopilot node upgrades, and spread replicas across failure domains.

**You will:** run two replicas with a PDB that allows exactly one eviction · add topology spread constraints and see them on the pod spec · learn which PDB values block drains forever.
**Time:** 20 min · **Cost:** a second pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates the PDB `<PREFIX>-pdb`. Skipped automatically when `max_instance_count` is 1. |
| `pdb_min_available` | `"1"` | Yes | Count or percentage that must stay up. A number must be strictly below `max_instance_count` (plan-time check). |
| `enable_topology_spread` | `false` | Yes | Adds zone and node `topologySpreadConstraints` to the pod spec. |
| `topology_spread_strict` | `false` | Yes | `true` = `DoNotSchedule` (pods can stay Pending); `false` = `ScheduleAnyway`. |

Two replicas means two PeerTube pods sharing Redis and the `/data` bucket, which has not been
tested on this module (Lab 4). The lab still shows the PDB and spread mechanics; revert when done.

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

#### Revert

```hcl
min_instance_count     = 0
max_instance_count     = 3
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** understand PeerTube's probes and why its liveness path decides whether the Gateway serves it, then add synthetic and metric-based monitoring.

**You will:** read the live probes and the Gateway health check · see which probe variables are
live on this module · create an uptime check against the `nip.io` host · add a custom alert
policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:**
Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness **and** readiness probes (same fields; defaults 15/5/30/3). When the Gateway is active (Labs 19–21) it also drives the load balancer's `HealthCheckPolicy`. When App_GKE is deployed directly this is the live variable. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe: `type` (`HTTP`/`TCP`), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (3). |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability and sends alerts on failures. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe, which determines when the PeerTube container is ready to receive traffic after starting. Kubernetes will not route requests to the pod until this probe succeeds. TCP by default: PeerTube's own DB/Redis migrations and first-boot admin bootstrap run in-process before the HTTP server starts accepting requests cleanly, so a TCP probe (succeeds as soon as the port is bound) is the safer gate. Example: &#123; enabled = true, type = "TCP", path = "/api/v1/config", initial_delay_seconds = 0, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe, which periodically checks whether the running PeerTube container is healthy. If the probe fails failure_threshold consecutive times, Kubernetes restarts the container. Uses PeerTube's public, unauthenticated '/api/v1/config' endpoint. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/config", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Which probe settings are live.** `startup_probe` and `liveness_probe` reach the pod through the
PeerTube configuration. `startup_probe_config` and `health_check_config` are **not used** on this
module. `liveness_probe` drives kubelet's liveness *and* readiness probes and, because the
foundation mirrors it into the Gateway's `HealthCheckPolicy`, the load balancer health check as
well. That check needs a **literal 200**:

- `startup_probe`: **TCP** on port 9000, every 15 s, up to 20 failures (about five minutes),
  because PeerTube migrates its schema and creates `root` before it serves HTTP cleanly. The
  `path` in it is ignored while the type is TCP.
- `liveness_probe`: HTTP `/api/v1/config`, initial delay 60 s, every 30 s. That endpoint is public
  and answers 200, which is what the 2026-08-12 record relied on for the Gateway.

#### Step 1 — Configure

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/api/v1/config"   # answers 200
  check_interval = "60s"              # note the field name: check_interval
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

**Update**. An uptime check and an alert policy are created; the pod is not changed. ~3–5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.tcpSocket.port}{"\n"}'
# /api/v1/config  /api/v1/config  9000
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/v1/config

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/v1/config   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.

#### Explore further

- Edit `health_check_config` and apply: the pod's probes and the `HealthCheckPolicy` do not change
  — confirming which variable is live.
- Upload a video and watch `lab-cpu-limit`: transcoding is the CPU-heavy part of PeerTube.

#### Watch out for

- **Keep `liveness_probe.path` on an endpoint that answers a literal 200.** A path that redirects
  or answers 204 keeps the pod Ready while the Gateway serves 503.
- Do not switch `startup_probe` to HTTP with a short budget: first boot runs migrations.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped
  without an error and the default is used.
- `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; the HTTP response
  through the Gateway is the signal.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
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
| `initialization_jobs` | `[]` | Yes | Init Jobs. K8s Jobs to run before app. Example: [&#123; name = "db-setup", description = "", image = null, command = ["sh", "init.sh"], args = [], env_vars = &#123;}, secret_env_vars = &#123;}, cpu_limit = "1000m", memory_limit = "512Mi", timeout_seconds = 600, max_retries = 1, task_count = 1, execution_mode = "TASK", mount_nfs = false, mount_gcs_volumes = [], depends_on_jobs = [], execute_on_apply = false, script_path = null }]. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled (cron) jobs run in the cluster on a recurring schedule. |
| `additional_services` | `[]` | Yes | Additional companion services deployed alongside the application. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create PeerTube Database, User, and required Postgres extensions (pg_trgm, unaccent)"
    image            = "postgres:15-alpine"
    script_path      = "../PeerTube_Common/scripts/peertube/db-init.sh"
    secret_env_vars  = { ROOT_PASSWORD = "ROOT_PASSWORD" }
    max_retries      = 3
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"'
# 200
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods are billed like any pod. PeerTube itself makes no use of `NGINX_URL`; it only shows the mechanism.
- The `db-init` job creates PeerTube's role, database and extensions. A list without it leaves a fresh deployment with no database user, and PeerTube cannot start.
- A relative `script_path` is resolved from the foundation's directory (`modules/App_GKE`), which is why the `db-init` in the example points at `../PeerTube_Common/…`.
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
| `enable_cicd_trigger` | `false` | Yes | Enable automated Cloud Build trigger for CI/CD. When enabled, pushes to the main branch will automatically build and deploy your application. (e.g., false) |
| `github_repository_url` | `""` | Yes | GitHub repository URL for automated CI/CD (e.g., 'https://github.com/username/repo'). Required when using Cloud Build triggers for automated deployments. |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT). Required when enable_cicd_trigger is true. To generate: https://github.com/settings/tokens -> Generate new token (classic). Scopes: repo, admin:repo_hook, workflow, read:user, user:email, read:org. |
| `github_app_installation_id` | `""` | Yes | GitHub App installation ID. To locate, visit https://github.com/settings/installations -> Configure Google Cloud Build -> Copy ID from URL (e.g., .../installations/12345678) |
| `cicd_trigger_config` | see `variables.tf` | Yes | Cloud Build trigger configuration for automated CI/CD pipeline. Configure branch patterns, included/ignored files, and build settings. Example: &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Automated build and deployment trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | Yes | Enable Google Cloud Deploy for a managed Dev → Staging → Prod promotion pipeline. When enabled, Cloud Build creates a Cloud Deploy release (deploying to dev automatically) instead of deploying directly to GKE. Promote to staging and prod via Cloud Console or 'gcloud deploy releases promote'. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | Yes | Ordered list of Cloud Deploy pipeline stages. Each stage defines a GKE namespace target and optional promotion controls. Stage names become Skaffold profile names and must be unique. Default: dev → staging → prod (prod requires approval). Example: [&#123; name = "value", target_name = "value", namespace = "value", cluster = "value", project_id = "value", region = "value", require_approval = false, auto_promote = false }]. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
binauthz_evaluation_mode    = "ALWAYS_ALLOW"   # every image runs; nothing is blocked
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
binauthz_evaluation_mode    = "ALWAYS_ALLOW"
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
| `enable_nfs` | `true` | **No** | Mounts the Services_GCP NFS share (app-scoped subtree `/share/<SERVICE>`) into the pod and Jobs that ask for it. Also makes the default Redis host available. |
| `nfs_mount_path` | `"/mnt/nfs"` | Yes | Mount path in the container. Must not equal `stateful_pvc_mount_path` (plan-time check). |
| `nfs_instance_name` | `""` | Yes | Use a specific NFS VM instead of discovering one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for an inline NFS VM (standalone deployments only). Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**PeerTube does not use the share.** It keeps its files in the two buckets and writes nothing
under `nfs_mount_path`. The share is mounted because `enable_nfs` defaults to `true` — which is
also why the Deployment uses the `Recreate` strategy — and it **is** load-bearing: the default
Redis host is this NFS server, and PeerTube's job queue cannot run without Redis. The marker file
below is yours.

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

- Set `enable_nfs = false` while `enable_redis = true` and no `redis_host`: the plan fails, because the default Redis host **is** the NFS server. Do not work around it by turning Redis off: PeerTube needs it. Equal `NFS_SERVER_IP` and `REDIS_HOST` values mean NFS is load-bearing even if the share is empty.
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

> **Objective:** add a bucket and a GCS Fuse mount without losing PeerTube's own `/data` mount, see
> where PeerTube keeps videos and local state, and encrypt the buckets with a customer-managed key.

**You will:** add an `assets` bucket with versioning · mount it at `/srv/gcs` beside the
module's `data` mount · write a file from the pod and find it in the bucket · read PeerTube's two
buckets back · enable CMEK.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Master switch for the buckets in `storage_buckets`. |
| `storage_buckets` | see `variables.tf` | **No** | Cloud Storage buckets to provision for the application — each entry sets a name suffix, location, storage class, versioning and access controls. |
| `gcs_volumes` | `[]` | Yes | GCS Fuse Volumes. Mounts GCS buckets via CSI. Example: [&#123; name = "gcs-pvc", bucket_name = "my-bucket", mount_path = "/data", readonly = false, mount_options = "value" }]. |
| `manage_storage_kms_iam` | `false` | **No** | Creates (or reuses) a KMS keyring and `storage-key`, grants the GCS service agent access, and sets CMEK as the buckets' default key. |
| `enable_artifact_registry_cmek` | `false` | **No** | Creates an Artifact Registry key; it is applied only to a registry this module creates itself, which it does not do on a Services_GCP foundation. |
| `max_images_to_retain` | `7` | Yes | Image retention guard — only for a module-created registry; no effect on the shared Services_GCP registry. |
| `delete_untagged_images` | `true` | Yes | Same scope as above. |
| `image_retention_days` | `30` | Yes | Same scope as above. |

**Where PeerTube keeps its data.** Cloud SQL holds users, channels, video metadata and federation
state. `gcs-$SERVICE-videos` holds videos, pictures and the other files, written by PeerTube's
S3-compatible client with the storage account's HMAC key, each kind in a folder of its own. The
folders that players fetch from are public, and the bucket has a CORS rule for them. `gcs-$SERVICE-data` is mounted at `/data` while
`enable_gcs_storage_volume = true` (the default) and holds PeerTube's local state; the mount sets
`uid=999,gid=999`, PeerTube's user.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },            # keep the default entry
  { name_suffix = "assets", versioning_enabled = true },   # -> gs://gcs-<SERVICE>-assets
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from the storage_buckets entry "assets".
  # mount_options REPLACES the defaults, so restate them; uid/gid make it writable by uid 999
  { name = "assets", mount_path = "/srv/gcs", readonly = false,
    mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                     "uid=999", "gid=999", "file-mode=0664", "dir-mode=0775"] },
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
```

The write must reach the **bucket**, not just succeed in the container — the last command proves it.

Then read PeerTube's own buckets:

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\n"}{end}'   # /data is still there
gcloud storage ls "gs://gcs-$SERVICE-data/"      # PeerTube's local-state directories
gcloud storage ls "gs://gcs-$SERVICE-videos/"    # empty until a video is uploaded
```

Upload a short video in PeerTube (signed in as `root`), wait for processing, and list the
`videos` bucket again: objects appear under the prefixes above. This upload has not been run on
this module; the layout is read from the module's code.

#### Explore further

- The GKE Fuse driver does not default to a writable owner for non-root users, which is what the `uid`/`gid` options are for. PeerTube runs as uid 999, so its own `data` mount needs them too.
- Upload a file from your shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) and list it from the pod after the stat cache expires (60 s).
- Note the backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless of `storage_buckets`.

#### Watch out for

- **Do not name a `gcs_volumes` entry `data`.** Your entries are added to the module's own `/data` mount, and only an entry with that name replaces it. With another path, or without the `uid`/`gid` options, PeerTube cannot keep its local state there.
- **Do not restate `videos` in `storage_buckets`.** Your entry wins over the module's, and the variable's default `public_access_prevention = "enforced"` would block the public grant PeerTube's player depends on.
- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry you added deletes the bucket **with its contents**. `data` and `videos` come from the PeerTube configuration, so leaving them out does not remove them.
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.
- A GCS mount path must not equal the PVC mount path (plan-time check).

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** Point the app at a Redis server and understand exactly which variables the module injects, with and without a password.

**You will:** change the Redis port · set `redis_auth` and see `REDIS_URL` disappear and `REDIS_AUTH` appear as a secret.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | Yes | Enables Redis as PeerTube's BullMQ job-queue backend. Redis is MANDATORY for PeerTube (transcoding, federation delivery, notifications all run through BullMQ) — PeerTube has no in-memory fallback. When true and no redis_host is provided, the module defaults to using the NFS server IP as the Redis host. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server used by PeerTube for caching and session storage. Leave blank to default to the NFS server IP when enable_redis is true. Override with an external Redis host such as a Cloud Memorystore instance. (e.g., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. Must match the port configured on the Redis instance. PeerTube uses this to connect for cache and session operations. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**Redis is mandatory for PeerTube** — transcoding, federation delivery and notifications run
through its Redis-backed queue. Keep `enable_redis = true`. PeerTube does not read `REDIS_URL`: the
entrypoint copies `REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH` into `PEERTUBE_REDIS_HOSTNAME`,
`PEERTUBE_REDIS_PORT` and `PEERTUBE_REDIS_AUTH` at start-up. The shared Redis listens on 6379 with
no password, so **both changes below break PeerTube's queue** until you revert them; apply, read
the variables, and revert straight away.

#### Step 1 — Configure

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Step 2 — Apply

**Update**. The explicit-secrets Secret is updated and the pod rolls. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Compare with the baseline, where `REDIS_URL=redis://<nfs-ip>:6379` was present and `REDIS_AUTH`
absent. PeerTube's own copies follow:

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'cat /proc/1/environ | tr "\0" "\n" | grep ^PEERTUBE_REDIS_ | cut -d= -f1'
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i redis     # connection errors while the lab values are set
```

#### Explore further

- Do **not** set `enable_redis = false` on this module: PeerTube's job queue has nowhere to go.
- Point `redis_host` at a Memorystore instance's private IP (`gcloud redis instances list --region="$REGION"`) for a managed Redis.

#### Watch out for

- An app that reads `REDIS_URL` must build it itself once `redis_auth` is set, because the module stops composing a URL rather than embed the password in it.
- Pointing `redis_host` at a non-existent address deploys fine and fails only inside the app. With network segmentation (Lab 6) on, the NetworkPolicy allows egress to the configured Redis host.

#### Revert

```hcl
redis_port = "6379"
redis_auth = ""
```

---

### Lab 16 — Database Configuration (Group 16)

> **Objective:** see how PeerTube's database connection is wired, understand which DB settings are inert or dangerous, and run a real password rotation.

**You will:** read the database settings PeerTube receives · confirm `db_name`/`db_user` rename nothing · enable automatic password rotation, trigger it, and confirm PeerTube reconnects.
**Time:** 40 min · **Cost:** small (a rotation Cloud Run Job, a dispatcher service and an Eventarc trigger) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | Yes | Database type: MYSQL, POSTGRES, SQLSERVER (or specific versions like MYSQL_8_0, POSTGRES_15). (e.g., 'MYSQL' or 'POSTGRES') |
| `database_password_length` | `32` | **No** | Length of the generated password (16–64). **Changing it on a running deployment breaks DB authentication** until the `db-create` job is re-run. |
| `enable_postgres_extensions` | `true` | Yes | Enable automatic installation of PostgreSQL extensions. Only applicable when using PostgreSQL databases. (e.g., false) |
| `postgres_extensions` | `["pg_trgm", "unaccent"]` | Yes | List of PostgreSQL extensions to install (e.g., ['pg_trgm', 'unaccent']). Common extensions: postgis, cube, earthdistance, unaccent, pg_stat_statements, uuid-ossp, pg_trgm. |
| `enable_mysql_plugins` | `false` | Yes | Enable automatic installation of MySQL plugins and components. Only applicable when using MySQL databases. (e.g., false) |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install (e.g., ['audit_log', 'validate_password']). Common plugins: validate_password, audit_log, clone, group_replication, authentication_ldap_simple. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys a rotator Cloud Run Job `<SERVICE>-pw-rotator`, a dispatcher service and an Eventarc trigger fired by the secret's rotation schedule (`secret_rotation_period`). |
| `rotation_propagation_delay_sec` | `90` | Yes | Time in seconds to wait after a new database password is written to Secret Manager before restarting the GKE pods. Allows Secret Manager global replication to complete so the new password is available to all pods before the old one is invalidated. Only used when enable_auto_password_rotation is true. (e.g., 90) |
| `sql_instance_name` | `""` | Yes | Use a specific Cloud SQL instance instead of discovering the Services_GCP one. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `db_name` | `"peertube"` | Yes | Name of the PostgreSQL database to create within the Cloud SQL instance for PeerTube. Injected into the PeerTube container as PEERTUBE_DB_NAME. — renaming requires manual data migration. (e.g., 'peertube', 'peertube_prod') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"peertube"` | Yes | Username of the PostgreSQL database user created for PeerTube. Injected into the PeerTube container as PEERTUBE_DB_USERNAME. The password is auto-generated, stored in Secret Manager, and injected as PEERTUBE_DB_PASSWORD. (e.g., 'peertube', 'peertube_svc') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_gcs_storage_volume` | `true` | Yes | Mount the 'data' GCS bucket via FUSE at /data. PeerTube's local (non-object-storage) state — plugins, logs, tmp/cache — always lives under /data regardless of whether object storage is enabled for video content. Automatically disabled when stateful_pvc_enabled is true (the block PVC takes the same mount path instead) to avoid a double-mount. |

**PeerTube-specific notes.**

- `db_name` and `db_user` are **not used for naming**. Their descriptions say they are injected as
  `PEERTUBE_DB_NAME` and `PEERTUBE_DB_USERNAME`; in fact the foundation creates the database and
  user under names derived from the service name and injects those — under PeerTube's names,
  because `main.tf` fixes the aliases to `PEERTUBE_DB_HOSTNAME`/`_PORT`/`_USERNAME`/`_NAME`/`_PASSWORD`.
  The `db_*_env_var_name` variables in the Appendix do not change them.
- `enable_postgres_extensions` and `postgres_extensions` (`pg_trgm`, `unaccent`) drive the
  foundation's extension job. PeerTube's own `db-init` creates the same two, so they exist either
  way. Keep them.
- `enable_mysql_plugins` and `mysql_plugins` do not apply: PeerTube runs on PostgreSQL only.
  **Do not change `database_type`.**
- `enable_gcs_storage_volume` (default `true`) mounts `gcs-$SERVICE-data` at `/data` (Lab 14). The
  wrapper forces it off when `stateful_pvc_enabled` is on, because the PVC takes `/data` (Lab 7).
  Turning it off on its own leaves PeerTube's local state on the pod's ephemeral disk, lost on
  every restart.

#### Step 1 — Configure

```hcl
db_name                        = "labgkedb"          # set to prove it is inert
db_user                        = "labgkeuser"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Step 2 — Apply

**Update**. The pod rolls with the new env vars; the rotation job, dispatcher and trigger are created. ~8 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# PeerTube's database settings are the foundation's values under PeerTube's names
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'for v in HOSTNAME PORT USERNAME NAME; do echo "$v: $(printenv PEERTUBE_DB_$v)"; done; echo "DB_NAME=$DB_NAME"'
# HOSTNAME: 127.0.0.1, PORT: 5432, USERNAME/NAME: the service name with underscores (not labgkedb)

# db_name/db_user created nothing
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labgkedb   # 0

# Rotation machinery
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-pw-rotator" --format="value(metadata.name)"
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"
```

Now rotate the password for real, then make PeerTube pick it up (after the restart, sign in and
open **My library**, which reads the database):

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i -E "password authentication|sequelize.*error" || echo "no DB auth errors"
```

#### Explore further

- `database_type = "NONE"` with `enable_cloudsql_volume = true` fails the plan — read the error, but do not apply a working `NONE`: PeerTube cannot run without PostgreSQL.
- `enable_postgres_extensions = true` with `database_type = "MYSQL"` fails the plan.

#### Watch out for

- **Do not change `database_password_length` on a running deployment.** It writes a new secret version while the database keeps the old password, and the old version is destroyed — every connection fails until `db-create` is re-run. Use rotation instead.
- After a rotation, pods keep the password they started with. New DB connections from an unrestarted pod fail once the old password stops working; restart the workload after the sync interval (the step above does this).
- On GKE all DB host variables, including `DB_IP` and the host alias, resolve to `127.0.0.1` (the proxy). On Cloud Run the same alias resolves to the instance's private IP — do not assume they match across platforms.

#### Revert

```hcl
db_name                       = "peertube"
db_user                       = "peertube"
enable_auto_password_rotation = false
rotation_propagation_delay_sec = 90
```

Disabling rotation removes the job, dispatcher and trigger; the current (rotated) password remains valid.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the database export, take a backup on demand, and restore a backup file into the database.

**You will:** move the backup CronJob schedule and retention · run an export now and find the file in the backup bucket · see which file a restore reads.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none. Nothing stages a sample backup for PeerTube.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated database and NFS backups (e.g., '0 2 * * *' for daily at 2am). Leave empty to disable scheduled backups. |
| `backup_retention_days` | `7` | Yes | Days the backup job keeps its archives in `gcs-<SERVICE>-backups`: after a new backup is complete it removes older ones and keeps the newest three. Not a bucket lifecycle rule. |
| `enable_backup_import` | `false` | **No** | Enable automatic import of database backup during deployment. The file is read from the backups bucket. (e.g., false) |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"sql"` | Yes | Backup file format: 'sql', 'tar', 'gz', 'tgz', 'tar.gz', 'zip', or 'auto'. The 'auto' format detects it from the file extension. (e.g., 'sql' or 'tar') |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**`backup_file` is the file a restore reads**, as a bare file name in `gs://gcs-$SERVICE-backups/`
(default `backup.sql`). Nothing stages that file for PeerTube; see *Explore further*. The backup
covers the **database only**: video files in `gcs-$SERVICE-videos` and PeerTube's local state in
`gcs-$SERVICE-data` are not in it.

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

- Download the export you just made (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) and look inside.
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`. PeerTube applies any newer migrations on its next start.
- To keep the videos too, copy the bucket: `gcloud storage cp -r "gs://gcs-$SERVICE-videos/*" gs://<your-archive-bucket>/`.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- A database restored without the matching `videos` and `data` bucket contents lists videos whose files are missing.
- `backup_file` is a filename, not a `gs://` URI.
- Delete your manual Job afterwards: `kubectl delete job lab-export-now -n "$NS"`.

#### Revert

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** Run your own SQL scripts, in a guaranteed order, against the PeerTube database during deployment.

**You will:** stage two scripts whose order matters · run them as the app user · read the Job log proving the order.
**Time:** 20 min · **Cost:** negligible · **Prerequisites / external setup:** a GCS bucket you create (Step 1). The module grants the workload service account read access to it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. Useful for seeding data, creating additional schemas, or running custom DDL. (e.g., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts (without gs:// prefix, e.g., 'my-bucket'). Only used when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts (e.g., 'scripts/init/'). Scripts will be executed in alphabetical order. Name scripts with numeric prefixes for ordering (e.g., 001_schema.sql, 002_data.sql). e.g., 'backup.sql'. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user instead of application user. Enable this for scripts that require elevated privileges (e.g., creating users, installing extensions). (e.g., false) |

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
- Do not edit PeerTube's own tables this way: its migrations own that schema.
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

> **Objective:** understand the Gateway API load balancer PeerTube already runs behind, move it to your own domain if you have one, and control its static IP.

**You will:** inspect the Gateway, certificate and health check the baseline created · optionally
switch to your own domain and point PeerTube's `host` at it · learn what renaming the static IP
does.
**Time:** 30 min · **Cost:** a global external Application Load Balancer and a global static IP —
already part of the baseline · **Prerequisites / external setup:** none for `nip.io`; a domain and
the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods. Used to target VPC firewall rules. The default tag 'nfsserver' is required for NFS connectivity when enable_nfs is true. Add additional tags as needed for custom firewall rules. (e.g., ['allow-ingress', 'nfsserver']) Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Set to true to enable custom domain configuration via Kubernetes Gateway API with SSL certificates. When enabled, a Gateway with static IP will be automatically provisioned. (e.g., false) |
| `application_domains` | `[]` | **No** | List of custom domains for the application (e.g., ['app.example.com', 'www.example.com']). If enable_custom_domain is true and this list is empty, a nip.io domain based on the auto-generated static IP will be used for testing. |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP for predictable endpoint configuration (true/false). Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate from resource prefix. |

#### Step 1 — Configure

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**These are PeerTube's defaults: the baseline already runs behind the Gateway** (Task 1, step 3),
so applying them changes nothing. Use this lab to inspect the Gateway, then — before real content
exists — move it to your own domain: `application_domains = ["videos.example.com"]`, an `A`
record pointing at the Gateway IP, and `host = "videos.example.com"` from Lab 3 so PeerTube builds
its links and federation addresses there.

#### Step 2 — Apply

Only if you set a domain: **Update** (warning: `enable_custom_domain` is not update-safe). The
Gateway `$PREFIX-gateway`, HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` and global IP
`$SERVICE-gateway-ip` already exist; a certificate for your domain is added. ~10 minutes, then up
to an hour for the certificate.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/config

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/config"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'      # https://<a-b-c-d>.nip.io
```

In the 2026-08-12 record the Gateway answered 200 on `/api/v1/config`. A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate, and, with `host` empty, a new PeerTube hostname. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags, NFS still mounted).

#### Watch out for

- **Changing the public address changes PeerTube's identity while `host` is empty.** Every federated object written under the old `nip.io` host keeps pointing there. Pin `host` (Lab 3) before real content exists if the address may move.
- Switching the Gateway off (`enable_custom_domain = false`) makes the Service a plain `LoadBalancer` on HTTP, while PeerTube keeps announcing `https` on port 443 — not tested on this module.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

This is the baseline. If you switched to a domain, remove the DNS record you created; if you
changed `static_ip_name`, re-run Task 1, step 3 to refresh `HOST`, `URL` and `LB_IP`.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enable Identity-Aware Proxy (IAP) for authentication and authorization via Kubernetes Gateway. Requires enable_custom_domain or enable_cdn to be true. IAP provides zero-trust security with Google authentication, protecting your application with enterprise-grade access control. (e.g., false) |
| `iap_authorized_users` | `[]` | Yes | List of user emails authorized to access via IAP (e.g., ['user:alice@example.com', 'serviceAccount:ci@project.iam.gserviceaccount.com']). Users must have a Google account. Service accounts can be used for automated access. |
| `iap_authorized_groups` | `[]` | Yes | List of Google Groups authorized to access via IAP (e.g., ['group:engineering@example.com']). Using groups simplifies access management. At least one of iap_authorized_users or iap_authorized_groups must be specified when IAP is enabled. |
| `iap_oauth_client_id` | `""` | Yes | OAuth client ID for IAP. Required when enable_iap is true. Create this in Google Cloud Console > APIs & Services > Credentials. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth client secret for IAP. Required when enable_iap is true. Create this in Google Cloud Console > APIs & Services > Credentials. |
| `iap_support_email` | `""` | Yes | Support email address displayed on the OAuth consent screen when users are redirected to authenticate through IAP. Required when enable_iap is true. Must be a valid email or Google Group address. (e.g., 'help@example.com') Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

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

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach PeerTube. A user not on the list sees an IAP access-denied page.

#### Explore further

- **IAP closes PeerTube to the Fediverse.** Other instances fetch actors and videos without a Google identity, so federation stops while IAP is on. Video files in the public `videos` bucket stay readable either way: IAP does not cover the bucket.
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

`curl` to `https://$HOST/api/v1/config` returns 200 again. Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Creates the policy `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE at priorities 1000–1003; 500 req/min per IP rate-based ban at 2000; default allow) and attaches it via the `GCPBackendPolicy`. Activates the Gateway. Requires `service_type = "LoadBalancer"` or `enable_custom_domain` (plan-time check). |
| `admin_ip_ranges` | `[]` | Yes | Admin CIDR ranges. IPs allowed for privileged access. (e.g., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Set to true to enable Cloud CDN via GCPBackendPolicy for faster content delivery globally. Automatically configures Gateway API with CDN settings. (e.g., false) |

#### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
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

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/config"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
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
| `enable_vpc_sc` | `false` | Yes | Creates a regular perimeter with access levels for the VPC, admin IPs, IAP and CI/CD. Skips with a warning (and reports `vpc_sc_enabled = false`) when no organisation can be found, `admin_ip_ranges` is empty, or the deployer lacks permission. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC CIDRs for the network access level; empty = discovered (fallback `10.0.0.0/8`). |
| `vpc_sc_dry_run` | `true` | Yes | Log violations without blocking. Keep `true` until the logs are clean. |
| `organization_id` | `""` | Yes | Needed for folder-nested projects; auto-discovered otherwise. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all supported GCP services in the project. Captures DATA_READ, DATA_WRITE, and ADMIN_READ events in addition to the default ADMIN_WRITE. Recommended for compliance-sensitive environments. Increases log volume and associated Cloud Logging storage costs. |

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

curl -s "$URL/api/v1/config" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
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
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i -E "migrat|sequelize|error" | tail -5
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # PeerTube (Node.js) output
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="peertube"` for the app only, or `severity>=ERROR` for failures.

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
- **PeerTube shows an error page, or the log shows Sequelize connection errors:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (a namespace ResourceQuota; this module does not expose one on its form), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"`; an address quota (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) is exhausted — free unused addresses (`gcloud compute addresses list --filter="status=RESERVED"`).
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, test the health path at the pod — the Gateway health check needs a literal `200`, while kubelet accepts redirects. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `db_name`/`db_user`, `application_display_name`/`description`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), and misspelt object keys (dropped silently).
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
| Lab 7 / Lab 9 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Manual Jobs (`lab-cron-manual`, `lab-export-now`) | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 18 | Your staged SQL bucket | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Task 1 | In a project RAD created for you, the project-level override of `storage.publicAccessPrevention` | Removed by the destroy itself |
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

### PeerTube-specific notes for Tasks 3–6

- **Upgrading PeerTube.** Pin `application_version` to a release tag (Lab 3). The image is rebuilt
  from that tag and PeerTube applies its migrations when the new pod starts. Take an export first
  (Lab 17): a migration cannot be undone by rolling back the image.
- **Pod Ready but the Gateway serves 503.** The liveness path no longer answers a literal 200 —
  check `liveness_probe` (Lab 10) and the `HealthCheckPolicy`.
- **Pod never Ready.** Read the pod log: `Waiting for database...` ending in `Database connection
  timeout` means the proxy sidecar or `db-init`; an error naming Redis means the NFS/Redis VM is
  not running or `redis_host` is wrong (Lab 15).
- **Links or federation point at the wrong host.** PeerTube's hostname comes from `host`, or from
  `GKE_SERVICE_URL` when `host` is empty (Task 2). After real content exists, a change needs
  PeerTube's `update-host` maintenance script.
- **Video upload or playback fails with an access error.** The storage account needs
  `roles/storage.objectAdmin` on `gcs-$SERVICE-videos` and `allUsers` needs
  `roles/storage.legacyObjectReader` on its folders (playback):
  `gcloud storage managed-folders get-iam-policy "gs://gcs-$SERVICE-videos/web-videos/"`.
  Public access prevention on that bucket must be `inherited`, not `enforced`.
- **Tear-down.** Deleting the deployment drops the PeerTube database and **both buckets with every
  video** (`force_destroy` is on). Export the database (Lab 17) and copy `gcs-$SERVICE-videos` and
  `gcs-$SERVICE-data` first if you may need them. Running both `PeerTube_CloudRun` and
  `PeerTube_GKE` in one RAD-created project shares one project-level policy override: destroying
  either removes it for both.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. On this module the
`db_*_env_var_name` rows are **not used**: `main.tf` fixes the database aliases to PeerTube's
`PEERTUBE_DB_*` names.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. (e.g., "PeerTube: Deploy PeerTube federated video hosting on Google Kubernetes Engine with managed PostgreSQL, Redis, and S3-compatible Cloud Storage.") |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. (e.g., 'https://docs.radmodules.dev/docs/modules/PeerTube_GKE') |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. (e.g., ['Services_GCP']) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. (e.g., ["Cloud Run", "Cloud SQL (PostgreSQL 15)", "Artifact Registry"]) |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. (e.g., 100) |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. If true, users must have sufficient credits to deploy this module. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. Must be granted the Owner role (ideally time-limited and conditional) in the target project. Override this with a project-specific service account for production deployments. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application. This variable is present for interface compatibility but is not forwarded to App_GKE — the `description` variable controls the application description field and takes precedence at the App_GKE call site. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image_source` | `"custom"` | Yes | Container image source: 'prebuilt' (use existing image from registry) or 'custom' (build from Dockerfile). (e.g., 'prebuilt' or 'custom') Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image` | `""` | Yes | Pre-built container image (e.g., 'nginx:latest', 'us-docker.pkg.dev/cloudrun/container/hello'). Required when container_image_source='prebuilt' unless using an application_module. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_resources` | see `variables.tf` | Yes | Container resource limits. Specify CPU (e.g., '1000m' for 1 CPU) and memory (e.g., '512Mi', '2Gi') Example: &#123; cpu_limit = "value", memory_limit = "value", cpu_request = null, mem_request = null }. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_build_config` | see `variables.tf` | Yes | Custom container build configuration. Required when container_image_source='custom'. Provide Dockerfile path or content, build context, and optional build arguments. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;, artifact_repo_name = null, artifact_repo_name = null, artifact_repo_name = null }, artifact_repo_name = null }. Not referenced — setting this variable has no effect on deployment in this application module. |
| `network_name` | `""` | Yes | Name of the VPC network to use for this deployment. Leave empty to auto-discover a single Services_GCP-managed network. Required when more than one Services_GCP-managed network exists in the project. Not referenced — setting this variable has no effect on deployment in this application module. |
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) by creating a ServiceExport for the application. Allows the service to be consumed from other GKE clusters in the same fleet. Requires the GKE Hub Multi-Cluster Services feature to be enabled on the cluster. Not referenced — setting this variable has no effect on deployment in this application module. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Cluster Selection. Strategy for choosing target cluster. (e.g., 'explicit', 'round-robin', or 'primary') Not referenced — setting this variable has no effect on deployment in this application module. |
| `enable_resource_quota` | `false` | Yes | Creates a Kubernetes ResourceQuota in the application namespace, limiting the total CPU, memory, and object counts the application can consume. Prevents a single workload from monopolising cluster resources in shared environments. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed across all pods in the namespace. Leave empty to apply no CPU request quota. Only used when enable_resource_quota is true. Accepts Kubernetes CPU quantity notation. (e.g., '4', '4000m') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed across all pods in the namespace. Leave empty to apply no CPU limit quota. Only used when enable_resource_quota is true. Must be greater than or equal to quota_cpu_requests. (e.g., '8', '8000m') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods in the namespace. Leave empty to apply no memory request quota. Only used when enable_resource_quota is true. Accepts Kubernetes memory quantity notation. (e.g., '4Gi', '8192Mi') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods in the namespace. Leave empty to apply no memory limit quota. Only used when enable_resource_quota is true. Must be greater than or equal to quota_memory_requests. (e.g., '8Gi', '16384Mi') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pods` | `""` | Yes | Maximum number of pods allowed in the namespace. Leave empty to apply no pod count quota. Only used when enable_resource_quota is true. (e.g., '20') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_services` | `""` | Yes | Maximum number of Kubernetes Services allowed in the namespace. Leave empty to apply no service count quota. Only used when enable_resource_quota is true. (e.g., '10') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pvcs` | `""` | Yes | Maximum number of PersistentVolumeClaims allowed in the namespace. Leave empty to apply no PVC count quota. Only used when enable_resource_quota is true and workload_type is 'StatefulSet'. (e.g., '5') Not referenced — setting this variable has no effect on deployment in this application module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet created when a Services_GCP VPC exists but no GKE cluster is present. Must not overlap with other subnets in the VPC. Each App_GKE deployment sharing the same VPC must use a distinct CIDR. (e.g., '10.201.0.0/24') Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_database_name` | `"peertubedb"` | Yes | Name of the database to create within the Cloud SQL instance. Injected into the application as the DB_NAME environment variable. Only used when database_type is not 'NONE'. (e.g., 'app_db', 'crm_production') Not referenced — setting this variable has no effect on deployment in this application module. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"peertubeuser"` | Yes | Username of the database user created for the application. Injected into the application as the DB_USER environment variable. Only used when database_type is not 'NONE'. (e.g., 'app_user', 'crm_svc') Not referenced — setting this variable has no effect on deployment in this application module. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | Path to the directory containing initialisation and utility scripts. Defaults to the module's built-in scripts directory when left blank. Override when providing custom scripts from a wrapper module. Not referenced — setting this variable has no effect on deployment in this application module. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `application_module` | `""` | Yes | Select a pre-configured application module for automatic configuration. Leave empty or null for manual configuration. When using a module, container image, port, database type, resource limits, and other settings are automatically configured. You can still override any module value by explicitly setting the corresponding variable. Not referenced — setting this variable has no effect on deployment in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts (discovery scripts, image mirroring, NFS setup, etc.). Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `guardrails_admin_identity_email` | `""` | **No** | Service account to impersonate for the project-level storage.publicAccessPrevention override only (see provider-auth.tf). Leave blank to skip that override entirely. The caller must already hold roles/iam.serviceAccountTokenCreator on this identity. (e.g., 'rad-guardrails-admin@host-project.iam.gserviceaccount.com') |
| `is_self_serve_project` | `false` | **No** | Whether this deployment's project is a RAD-managed self-serve GCP project. Server-injected; never set this manually. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Kubernetes volume name for the mount. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Pin the PeerTube image tag and trace the new build and rollout, and decide `host` and the `root` email before real content exists |
| Lab 4 — Runtime & Scaling | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, watch credential-looking values get moved into a Kubernetes Secret, and give PeerTube an SMTP server |
| Lab 6 — GKE Backend Config | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic |
| Lab 7 — StatefulSet / PVC | Move PeerTube's `/data` from GCS Fuse to a per-pod persistent disk with a StatefulSet and **prove** persistence with a write–restart–read |
| Lab 9 — Reliability | Keep the app available during node upgrades with a PodDisruptionBudget and spread replicas across zones |
| Lab 10 — Observability | Read PeerTube's probes (which also drive the Gateway health check), and add an uptime check on `/api/v1/config` and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Move the shared NFS mount, prove files survive a restart, and see why PeerTube needs NFS for Redis although it writes nothing there |
| Lab 14 — Cloud Storage | Add a bucket and a GCS Fuse mount without losing PeerTube's `/data` mount, see where videos really go, and encrypt the buckets with CMEK |
| Lab 15 — Redis Cache | See the Redis variables PeerTube's job queue depends on, and how setting a password changes them |
| Lab 16 — Database Configuration | Find PeerTube's database identity, see which settings really name it, and run a real password rotation |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see which file a restore reads |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the PeerTube database |
| Lab 19 — Access & Networking | Inspect the Gateway API load balancer PeerTube already runs behind, move it to your own domain, and control its static IP |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of PeerTube with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
