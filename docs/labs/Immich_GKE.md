---
title: "Immich on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Immich on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Immich on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Immich_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 50–70 minutes, most of it waiting for the image
build, Cloud SQL, the first deploy and the Gateway certificate; each feature lab 10–40 minutes;
every lab end to end about 8 hours.

Immich is an open-source, self-hosted photo and video library — a Google Photos alternative with
mobile auto-backup, smart (CLIP) search, face recognition and shared albums. The **Immich on GKE
Autopilot** module runs it as **two workloads** on the shared GKE Autopilot cluster:

- the **Immich server** (Deployment `<service>`, port **2283**) — a thin wrapper image that Cloud
  Build builds `FROM ghcr.io/immich-app/immich-server:<tag>` (`application_version = "latest"`
  resolves to the tested release `v4.0.1`, because Immich publishes no `latest`). Its start-up
  script maps the platform's `DB_*` and `REDIS_*` variables onto Immich's own names
  (`DB_HOSTNAME`, `DB_USERNAME`, `DB_DATABASE_NAME`, `REDIS_HOSTNAME`) and then starts Immich; on a new site it first creates the administrator. The
  API and the background job workers run in this one container.
- the **machine-learning service** (Deployment `<service>-ml`, port **3003**, cluster-internal
  only) — the prebuilt `ghcr.io/immich-app/immich-machine-learning` image at the same tag, doing
  CPU inference for smart search and face recognition. The server reaches it through
  `IMMICH_MACHINE_LEARNING_URL = http://<service>-ml:3003`.

Storage is split three ways. The **database** is Cloud SQL for PostgreSQL 15 through a Cloud SQL
Auth Proxy sidecar; Cloud SQL has no VectorChord, so the module uses Immich's documented
**pgvector** fallback (`DB_VECTOR_EXTENSION=pgvector`), and the `db-init` job pre-creates the
`vector` and `earthdistance` extensions. The **photo and video library** lives on the shared NFS
share mounted at **`/usr/src/app/upload`** (`IMMICH_MEDIA_LOCATION`) — Immich has no object-storage
backend, so the module refuses to plan without NFS. The **job queue** is the Redis server the NFS
VM co-hosts. A Gateway with a Google-managed certificate on a `<a-b-c-d>.nip.io` hostname is in
front. Everything else — networking, secrets, jobs, backups, security and monitoring — comes from
the App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not Immich's photo
features. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as the first administrator and checking that the server reaches the
  machine-learning service. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Immich's form has no groups 8, 9 or 15; its probes sit in Group 14, and Redis
  shares Group 21 with Cloud Armor. Each lab states its objective, time, cost and prerequisites,
  then walks you through configure → apply → verify → explore → revert.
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
| Task 1 | 1 | Deploy Immich with defaults, sign in as the administrator, and find every resource it created | 50–70 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the server and machine-learning pods, see why Immich is pinned to one replica, and learn which runtime settings take effect only at creation | 25 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 (+14) | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Prove the photo library on NFS survives a pod replacement, and see why NFS is also what provides Redis | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, encrypt it with CMEK, and find the Immich probe settings | 30 min | Small (bucket, KMS key) | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Add DB env-var aliases and run an automatic database password rotation end to end without breaking Immich | 40 min | Small (rotation job + trigger) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see what a restore needs | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the app database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Put the app behind the Gateway API load balancer with a zero-config `nip.io` HTTPS certificate (or your own domain) and control its static IP | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require a Google sign-in, limited to named users or groups, before anyone reaches Immich, and see that it cuts off the mobile apps | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--redis--cloud-armor-group-21) | 21 | Inspect the Redis wiring Immich depends on, and attach a Cloud Armor WAF that blocks SQLi/XSS | 40 min | Yes (Armor policy) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Immich from the RAD platform, sign in as its administrator, and locate every resource
  it provisions in the cluster and the project — including the separate machine-learning workload.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Explain where Immich keeps each kind of state (Cloud SQL, the NFS library, Redis, the ML model
  cache) and which of them a pod replacement can and cannot lose.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL, the **NFS server VM** — which both hosts the media library and co-hosts Redis, two things Immich cannot run without — and Artifact Registry). You do not need to deploy this yourself first — the platform automatically detects whether it already exists in the target project and provisions it before this module if not (see Task 1). If Services_GCP already exists, confirm the NFS VM is `RUNNING` before deploying:
  ```bash
  gcloud compute instances list --project="$PROJECT" --filter="name~nfs" \
    --format="table(name,zone,status)"
  ```
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Cloud SQL,
  Secret Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation, and a small JPEG to upload.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="immich"             # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # server Deployment / Service / job prefix
export ML="deploy/${SERVICE}-ml"           # the machine-learning Deployment
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, NetworkPolicy)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

The server container is named after `application_name`, so `-c "$APP"` selects it in
`kubectl exec` and `kubectl logs`. The Immich image is Node.js-based, so in-pod checks below use
`node -e`. More variables come from the running deployment and are set in Tasks 1 and 2: `HOST`
(the public HTTPS hostname), `URL` and `DB_SECRET`.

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

What the defaults give you: one Immich server pod (2 vCPU / 4 GiB) and one machine-learning pod
(2 vCPU / 4 GiB), each pinned to a single replica (`min_instance_count = max_instance_count = 1`,
so the HPA stays at 1 pod and there is no PodDisruptionBudget); a server Deployment with the `Recreate` update
strategy (because NFS is mounted); a Gateway with a reserved global IP, a Google-managed
certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); a
PostgreSQL 15 database and user named after the service, reached through the Cloud SQL Auth Proxy
sidecar; the NFS share mounted at `/usr/src/app/upload`; Redis on the NFS VM; the
database-password secret and the generated password of the first administrator in Secret Manager
(Immich keeps its signing keys in the database); a `gcs-<service>-data` bucket (created, not mounted — Immich does not use it), a
`gcs-<service>-backups` bucket and a nightly database-export CronJob.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Immich (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default — `enable_nfs`, `enable_redis` and `max_instance_count = 1` are enforced by plan-time checks, so do not change them. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   Immich server image with Cloud Build, creates the namespace, the Kubernetes Secrets synced from
   Secret Manager and the buckets, and runs the one-shot jobs: the foundation's `nfs-setup` and
   `db-create`, the extensions job (`vector`), and Immich's `db-init` (user, database, `vector` and
   `earthdistance` extensions). Finally it creates the server Deployment, the machine-learning
   Deployment and the Gateway. Immich runs its own schema migrations on the first start, which is
   why the startup probe allows 30 failed checks after a 30-second delay. A first deploy takes
   roughly **30–45 minutes** (Cloud SQL creation dominates on a new project).

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   ```

   Expect Deployments `$SERVICE` (server) and `$SERVICE-ml`, Services of the same names, an HPA with 1 to 1 pods and
   no PDB, completed jobs including `…-nfs-setup`, `…-db-create` and `…-db-init`, a CronJob
   `…-db-export`, and a Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Immich Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`. The machine-learning Service
   is internal to the cluster in every configuration.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/api/server/ping` is unauthenticated and answers `{"res":"pong"}`. It is the path of
   the startup, liveness and readiness probes and of the Gateway health check, which needs a literal
   `200`:

   ```bash
   curl -s -w "  %{http_code}\n" "${URL}/api/server/ping"          # {"res":"pong"}  200
   curl -s "${URL}/api/server/version"; echo                       # the running Immich version
   ```

   Check the body, not just the status code: a `200` with an empty body is not proof that Immich
   answered.

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 2283:80`, then
   > `curl -s http://localhost:2283/api/server/ping`.

2. **Sign in as the administrator.** The module created the account before the site was reachable, so
   nobody else can claim it. Read the password (the secret's name is also the deployment output
   `admin_password_secret`):

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~immich AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Open `$URL` in a browser, sign in with the email in `admin_email` (default `admin@example.com`)
   and this password, finish the onboarding screens, then change the password in the account
   settings.

3. **Upload a photo and prove where it landed.** In the web UI click **Upload** and pick a JPEG.
   Then confirm the file is on the NFS share, not the pod's own disk:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /usr/src/app/upload        # an NFS filesystem
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'find /usr/src/app/upload -type f | head'
   ```

4. **Check the machine-learning wiring.** The server calls the ML service for smart search and
   face recognition:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv IMMICH_MACHINE_LEARNING_URL   # http://<SERVICE>-ml:3003
   kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
     "fetch(process.env.IMMICH_MACHINE_LEARNING_URL+'/ping').then(r=>r.text()).then(t=>console.log('ml:',t))"
   kubectl logs -n "$NS" "$ML" --tail=20
   ```

   Then run a **smart search** in the web UI for something in your photo. The first request makes
   the ML service download its models, so it is slow; later ones are fast. If it never returns,
   look for `OOMKilled` in `kubectl describe pod -n "$NS" -l app="$APP",component=ml` — the models need
   about 2–3 GiB resident, which is why `ml_memory_limit` defaults to 4 GiB. *The ML checks are read
   from the module code; the 2026-08-12 baseline did not exercise them.*

5. **See what the baseline provisioned.** Run each and match it to the description in Task 1:

   ```bash
   # Workloads, update strategy, HPA fixed at 1, no PDB at one replica
   kubectl get deploy,hpa,pdb -n "$NS"
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate

   # Containers in the server pod: Immich plus the Cloud SQL Auth Proxy
   kubectl get pod -n "$NS" -l app="$APP",role=primary -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'

   # What the start-up script resolved (no secret values)
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -A5 "Immich config" | head -6

   # Buckets and secrets
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Expected from the start-up log: `DB_HOSTNAME : 127.0.0.1` (the proxy sidecar),
   `DB_DATABASE_NAME` and `DB_USERNAME` equal to the service name with hyphens as underscores (not
   `immich_db` / `immich_user`), `REDIS_HOSTNAME : <nfs-vm-ip>:6379`, and
   `MEDIA_LOCATION : /usr/src/app/upload`.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Identity (Group 2)

> **Objective:** Send monitoring alerts to named people and apply cost-attribution labels to every resource the module creates.

**You will:** add `support_users` and see the notification channels, default alerts and GKE dashboard appear · add `resource_labels` and confirm they land on an **already existing** namespace, Deployment and bucket.
**Time:** 15 min · **Cost:** none beyond alert/dashboard objects · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users to be granted access to the Google Cloud project and monitoring alerts. (e.g., ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources. (e.g., &#123; env = "prod", team = "engineering" }) |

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `… - GKE Dashboard (…)` for this service. Google sends a verification email to new notification addresses. *Verified on `App_GKE`, Group 2; not re-run on Immich.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/api/server/ping" >/dev/null; done`) to see request and CPU panels move.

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
| `application_name` | `"immich"` | **No** | Internal identifier for the application. Must be lowercase, start with a letter, and contain no spaces. (e.g., 'immich', 'immich-prod') |
| `display_name` | `"Immich Photo & Video Management"` | Yes | Human-readable name for the application. Shown in the platform UI. (e.g., 'Immich Photos') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Immich self-hosted photo management') |
| `application_version` | `"latest"` | Yes | Immich release to run, as an exact tag of its image. 'latest' means the tested release 'v4.0.1', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. The same tag is used for the server and the machine-learning image. A moving tag such as 'release' follows every new release without a test and is not recommended. |
| `admin_email` | `"admin@example.com"` | **No** | Sign-in email of the first administrator, created with a generated password (Secret Manager, output `admin_password_secret`). Only used while the site has no user yet. (e.g., 'admin@example.com') |

#### Step 1 — Configure

```hcl
display_name = "Immich (lab)"                       # shows up in the dashboard title
description  = "Immich lab deployment"              # documentation only
```

**Immich's names for these.** This module calls the display name `display_name` and the
description `description` (the foundation's `application_display_name` and
`application_description` are hidden Group 0 fields here and not passed on). Both flow through the
Immich application configuration into the foundation, so they behave as described below.

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Immich (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

The dashboard exists only while monitoring is on (Lab 2's `support_users`). *Verified on `App_GKE`, Group 3; not re-run on Immich.*

#### Explore further

- **Version pin:** set `application_version` to an exact published Immich tag (with the
  leading `v`) that is not older than the running `v4.0.1`. Watch **Cloud Build → History** for a new server build, then confirm both images
  moved together:

  ```bash
  kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
  kubectl get "$ML" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # immich-machine-learning:<the same tag>
  ```

  The server tag is a build argument (`IMMICH_VERSION`) and the ML tag is set directly, both from
  the same resolved value, so the two always match.

#### Watch out for

- **Never downgrade.** Immich migrates its database schema forward on start; an older image
  against a newer schema can refuse to start. Take a database export (Lab 17) before any version
  change.
- `latest` is not a published Immich tag — the module turns it into the tested release `v4.0.1`,
  so the site does not change version on its own.
- A version change rebuilds the server image — it tests Cloud Build as much as the module. If the
  build fails the workload keeps the previous image.
- The server uses the **Recreate** strategy (NFS is mounted), so a version rollout has a brief
  outage while the old pod stops before the new one starts.
- `application_name` names every resource; changing it on a running deployment creates a new,
  empty deployment beside the old one.

#### Revert

```hcl
display_name        = "Immich Photo & Video Management"
description         = "Immich - self-hosted photo and video management with smart search and face recognition"
application_version = "latest"     # only if you changed it; triggers another build
```

---


---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Size the Immich server and machine-learning pods, understand why Immich is pinned to one replica, and learn which runtime settings are applied only when the workload is created.

**You will:** see the plan refuse a second replica · lengthen the load-balancer timeout · change the size of both pods and see them replaced · read where the ML sizing lives.
**Time:** 25 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Set to 1 or more to ensure Immich is always available. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas. Keep at 1: the media library is a single NFS-backed filesystem and Immich's in-process job workers assume a single writer; the NFS-backed Recreate deploy strategy also applies. |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar into the GKE pod, enabling secure Unix socket connections to Cloud SQL. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit for each container instance. (e.g., '2000m' = 2 vCPU) |
| `memory_limit` | `"4Gi"` | Yes | Memory limit for each container instance. (e.g., '4Gi') |
| `container_port` | `2283` | Yes | TCP port that the Immich server listens on inside the container. Defaults to 2283 (IMMICH_PORT). |
| `enable_pod_disruption_budget` | `false` | Yes | Creates a PodDisruptionBudget to ensure minimum pod availability during node maintenance. |
| `pdb_min_available` | `1` | Yes | Minimum number of pods that must remain available during disruptions. Only used when enable_pod_disruption_budget is true. (e.g., 1) |
| `ml_cpu_limit` | `"2000m"` | Yes | CPU limit for the machine-learning container (CLIP smart search, face recognition — CPU inference, no GPU). (e.g., '2000m') |
| `ml_memory_limit` | `"4Gi"` | Yes | Memory limit for the machine-learning container. CLIP + face-recognition models need ~2-3Gi resident; 4Gi is the safe default. (e.g., '4Gi') |

**Why one replica.** The whole library is one NFS filesystem and Immich's job workers run inside
the server process, so a second server pod would be a second writer on the same library. The
module refuses it at plan time (`max_instance_count must be 1`). The ML Deployment is also fixed at
one replica by the module. With `max_instance_count = 1` the HPA stays at 1 pod and there is **no
PodDisruptionBudget** (a 1-of-1 budget would block node drains forever), so
`enable_pod_disruption_budget` and `pdb_min_available` have nothing to act on at the defaults.

#### Step 1 — Configure

First try a second replica, to see the guard:

```hcl
max_instance_count = 2
```

The update fails at plan with *"max_instance_count must be 1. Immich's media library is a single
NFS-backed filesystem and its in-process job workers assume a single writer; multiple replicas race
library writes."* Nothing changes. Then set what this lab really applies:

```hcl
max_instance_count = 1
timeout_seconds    = 600        # LB backend timeout — long uploads of large videos
cpu_limit          = "3000m"    # the server pod is replaced with this size (see Verify)
memory_limit       = "6Gi"
ml_memory_limit    = "6Gi"      # and the ML pod with this one
```

#### Step 2 — Apply

**Update**. The backend timeout is updated on the Gateway policy, and both pods are replaced with
the new sizes. The old server pod stops before the new one starts, so expect a short gap. ~5
minutes.

#### Step 3 — Verify

```bash
kubectl get hpa,pdb -n "$NS"                                          # an HPA with MINPODS 1, MAXPODS 1; no PDB
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600

# The size of the running pods
kubectl get pods -n "$NS" -o custom-columns=\
"NAME:.metadata.name,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: an HPA fixed at 1 and no PDB; the timeout is 600; and the resource columns show the sizes you set (`3`
CPU / `6Gi` on the server, `2` CPU / `6Gi` on the ML pod; Autopilot can round a size up to one it
allows): both pods are replaced with the new size. *The new size is read from the code
(`App_GKE/container_sizes.tf`); the rest is verified on `App_GKE`, Group 4; not re-run on Immich.*
The HPA at one replica is read from the code.

**Immich's sizing variables.** Size the server with `cpu_limit` and `memory_limit` and the ML
service with `ml_cpu_limit` and `ml_memory_limit`. The first two reach the server through the Immich
application configuration; the ML pair is written straight into the ML service definition in this
module. The module's `container_resources` variable is hidden from the form and not used.

#### Explore further

- `enable_vertical_pod_autoscaling = true` (with `min_instance_count = 1`) adds a VPA that resizes
  the server by recreating it — read its recommendation with `kubectl get vpa -n "$NS"` before
  trusting it. *Code only on Immich.*
- `min_instance_count = 0` does **not** park Immich: the foundation never renders fewer than one
  replica.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green
  apply, no diff, no
  change.
- Keep `ml_memory_limit` at 4 GiB or more: below that the ML pod is OOM-killed while loading
  models and smart search fails while the server still looks healthy.
- `container_port` must stay `2283` — Immich's `IMMICH_PORT` is fixed at 2283 by the module.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.

#### Revert

```hcl
timeout_seconds = 300
cpu_limit       = "2000m"
memory_limit    = "4Gi"
ml_memory_limit = "4Gi"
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
| `environment_variables` | `{}` | Yes | Static environment variables for the Immich application as key-value pairs. (e.g., &#123;LOG_LEVEL='INFO', WEB_API_CORS_ALLOW_ORIGINS='*'}). |
| `secret_environment_variables` | `{}` | Yes | Environment variables from Secret Manager. Map environment variable name to Secret Manager secret name. (e.g., &#123;OPENAI_API_KEY='my-openai-key'}). |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. (e.g., '2592000s' for 30 days) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/server/ping"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/api/server/ping / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/server/ping
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. Immich ignores the `LAB_*` variables; they only demonstrate delivery. Real uses are Immich's own settings, for example `IMMICH_LOG_LEVEL = "verbose"` while debugging. *Verified on `App_GKE`, Group 5; not re-run on Immich.* Group 5 also passed on Immich in the 2026-08-12 baseline.

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `secret_rotation_period` does not rotate anything — it only schedules notifications.
- Rotated values reach the Kubernetes Secret in ~2 minutes but reach the **pod** only on restart.
- Do not override `DB_VECTOR_EXTENSION`, `IMMICH_MEDIA_LOCATION` or `IMMICH_PORT` here: the module sets them deliberately (pgvector, the NFS mount, port 2283), and `environment_variables` is merged over them.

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
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type: 'ClusterIP' (internal only), 'LoadBalancer' (external access), or 'NodePort'. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. |
| `workload_type` | `null` | **No** | Kubernetes workload type: 'Deployment' (stateless) or 'StatefulSet' (stateful). |
| `termination_grace_period_seconds` | `60` | Yes | Number of seconds Kubernetes waits after SIGTERM before forcibly terminating the container. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation, restricting pod-to-pod traffic. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover a Services_GCP-managed cluster. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment resources. Leave empty to auto-generate from application_name and tenant_id. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | Session affinity mode: 'ClientIP' to route requests from the same client to the same pod, or 'None' for round-robin. |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
session_affinity                 = "None"   # one pod anyway; shows the Service field changing
termination_grace_period_seconds = 90       # give in-flight uploads longer to finish
deployment_timeout               = 1800
enable_network_segmentation      = true
```

Immich listens on one port only, so this lab does not add a Service port.

#### Step 2 — Apply

**Update**. The Service is updated in place, a NetworkPolicy is created, and the pod template change
triggers a rollout (Recreate, so a short gap). ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->2283, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 90 Recreate

# The policy did not cut anything off: external traffic, the DB, Redis and the ML service still work
curl -s "$URL/api/server/ping"; echo                                # {"res":"pong"} through the Gateway
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=30 | grep -i -E "error|refused" || echo "no connection errors"
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "fetch(process.env.IMMICH_MACHINE_LEARNING_URL+'/ping').then(r=>r.text()).then(t=>console.log('ml:',t))"
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "require('net').connect(+(process.env.REDIS_PORT||6379), process.env.REDIS_HOST.split(':')[0]).on('connect',()=>{console.log('redis reachable');process.exit(0)}).on('error',e=>{console.log(e.message);process.exit(1)})"
```

Then sign in to the web UI and open a photo: that request reads the database and the NFS library.
The NetworkPolicy allows traffic within the namespace (server ↔ ML), the load balancer and
health-check ranges, DNS, HTTPS to Google APIs, egress to the real Cloud SQL private IP and to the
Redis host. *Verified on `Odoo_GKE`, Group 6; not re-run on Immich.* Group 6 also passed on Immich in the 2026-08-12 baseline.

#### Explore further

- `deployment_strategy` is forwarded to the foundation on this module (its form description says
  otherwise). Leave it unset: the inferred `Recreate` is what stops two pods sharing the library;
  `RollingUpdate` would briefly run two writers.
- With the Gateway off (Lab 19), `service_type = "ClusterIP"` removes the external IP entirely;
  reach the app with `kubectl port-forward -n "$NS" svc/"$SERVICE" 2283:80`.

#### Watch out for

- Enable segmentation only after mapping the app's real traffic. The module covers DB, Redis, DNS, Google APIs and the LB; anything else (a third-party API on a non-443 port, another namespace) is blocked. Immich's reverse-geocoding data and ML models are fetched over HTTPS on 443.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---


---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Give each replica its own persistent block disk by switching the workload to a StatefulSet, and prove the data survives a pod replacement.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD PVC · add a headless Service · write a marker file, delete the pod, and read the marker back from the replacement.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk per replica (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Enable Persistent Volume Claim for StatefulSet. Only used when workload_type is 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Only used when stateful_pvc_enabled is true. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Filesystem path inside each pod container where the per-pod PVC is mounted. (e.g., '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. Leave null to use the cluster's default. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created, updated, and deleted in the StatefulSet. Use 'OrderedReady' to start and stop pods sequentially. Use 'Parallel' to start all pods simultaneously. Defaults to 'OrderedReady' when null. |
| `stateful_update_strategy` | `null` | Yes | Update strategy for StatefulSet. Use 'RollingUpdate' to automatically replace pods one at a time. Use 'OnDelete' to update pods only when manually deleted. Defaults to 'RollingUpdate' when null. |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Kubernetes will chown the PVC mount to this GID on attach. Set to 0 to leave fsGroup unset. |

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
stateful_fs_group              = 1000            # Immich runs as root; a GID is harmless and shows the field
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /mnt/nfs   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s "$URL/api/server/ping"; echo             # still serving
```

The marker file proves the disk works; it does not move Immich's data. The library stays on NFS
because `nfs_mount_path` (and so `IMMICH_MEDIA_LOCATION`) is unchanged. *Verified on `App_GKE`, Group 7; not re-run on Immich.*

#### Explore further

- Try `stateful_pvc_mount_path = "/mnt/nfs"` (the NFS path): the plan fails — *"A container cannot mount two volumes at one path."*
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- Immich cannot run a second replica (Lab 4), so the per-pod nature of a PVC never matters here — but note that the PVC is **in addition to** NFS. The photo library stays on the share at `/usr/src/app/upload`; a PVC only helps if you point something Immich writes at its path.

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
stateful_fs_group              = 0
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`). **PVCs are not deleted with the StatefulSet** — remove them to stop paying: `kubectl delete pvc -n "$NS" -l app="$APP"` (or `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a pod is started, alive and ready, and add synthetic and metric-based monitoring.

**You will:** set probe timings and see them on the live pod · create an uptime check against the default `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe. Example: &#123; enabled = true, type = "HTTP", path = "/api/server/ping", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe. Example: &#123; enabled = true, type = "HTTP", path = "/api/server/ping", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Example: &#123; enabled = true, path = "/api/server/ping", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**Immich's probe settings are in Group 14.** On this module the probes that reach the pods are
`startup_probe` and `liveness_probe` (Group 14, shown in Lab 14's table): the wrapper passes them
into the Immich application configuration, and the foundation builds the startup probe, the
liveness and readiness probes **and** the Gateway health check from them. `startup_probe_config`
and `health_check_config` above are forwarded but **not used** — editing them changes nothing.

#### Step 1 — Configure

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/server/ping"
  initial_delay_seconds = 30
  timeout_seconds       = 10
  period_seconds        = 10
  failure_threshold     = 45      # up to ~8 minutes: room for a long migration after an upgrade
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/server/ping"   # must return a literal 200 (it does)
  initial_delay_seconds = 30
  timeout_seconds       = 10
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/server/ping"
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

**Update**. The pod template changes (a rollout), the HealthCheckPolicy is updated, and an uptime check and an alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: path /api/server/ping, periodSeconds 20, failureThreshold 5
# startup:            path /api/server/ping, periodSeconds 10, failureThreshold 45
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/server/ping   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.
*Verified on `App_GKE`, Group 10; not re-run on Immich.* That the GKE probes come from `liveness_probe`/`startup_probe` and not
from `health_check_config` is read from the code (`App_GKE/modules.tf`).

#### Explore further

- Set `health_check_config = { enabled = true, path = "/nope" }` and apply: the probes on the pod
  do not change — proof that it is not the live setting on this module.
- Break the liveness probe on purpose (`liveness_probe.path = "/nope"`): Immich returns 404,
  kubelet restarts the container every `failure_threshold × period_seconds`, and the Gateway marks
  the backend unhealthy. Revert promptly.

#### Watch out for

- The machine-learning service has its own startup probe (`/ping` on port 3003, set in the module
  code); these variables do not change it.
- The uptime check keeps the server busy only lightly — Immich already runs one pod around the
  clock, so there is no scale-to-zero to defeat.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.

#### Revert

```hcl
startup_probe       = { enabled = true, path = "/api/server/ping", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }
liveness_probe      = { enabled = true, path = "/api/server/ping", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/api/server/ping" }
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
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks (e.g., database setup). Immich runs its own migrations on startup; use this for additional tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy. |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside Immich (e.g., the Immich web frontend). Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../Immich_Common/scripts/db-init.sh"
    cpu_limit        = "1000m"
    memory_limit     = "512Mi"
    timeout_seconds  = 600
    max_retries      = 1
    execute_on_apply = true
  },
  {
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    depends_on_jobs  = ["db-init"]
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "fetch(process.env.NGINX_URL).then(async r=>console.log(r.status,(await r.text()).slice(0,40)))"
# 200 <!DOCTYPE html>...
kubectl get deploy -n "$NS"                                              # $SERVICE-ml is still there
```

Your `additional_services` list is **appended** to Immich's own machine-learning service, so the ML
Deployment stays. Note the `NGINX_URL` value: the foundation composes it from the bare sibling name,
which is why Immich's own ML URL is set by the module with the full `<SERVICE>-ml` Service name
instead. *Verified on `App_GKE`, Group 11; not re-run on Immich.*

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
initialization_jobs = []        # back to Immich's built-in db-init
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
| `github_repository_url` | `""` | Yes | GitHub repository URL for automated CI/CD. (e.g., 'https://github.com/username/repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT). Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | GitHub App installation ID. (e.g., '12345678') |
| `cicd_trigger_config` | see `variables.tf` | Yes | Cloud Build trigger configuration for automated CI/CD pipeline. |
| `enable_cloud_deploy` | `false` | **No** | Enable Google Cloud Deploy for a managed Dev → Staging → Prod promotion pipeline. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of Cloud Deploy pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` is a hidden Group 0 field on this module and is **not passed on**, so
the foundation's default, `ALWAYS_ALLOW` (every image runs), always applies.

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

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations and the cluster checks images; both are set in `Services_GCP`. Then every pod in the cluster — including Immich's machine-learning pod and any `additional_services` siblings — goes through the same policy. *Verified on `App_GKE`, Group 12; not re-run on Immich.*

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

> **Objective:** Prove that Immich's photo library, on the shared NFS share, survives a pod replacement, and recognise that the NFS VM also provides Immich's Redis.

**You will:** rename the NFS volume · replace the pod and read your uploaded photo back · compare `NFS_SERVER_IP` with `REDIS_HOST` · see the plan refuse `enable_nfs = false`.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Mounts the shared platform NFS into the pod at nfs_mount_path. REQUIRED for Immich and defaulted true: the ENTIRE photo/video library lives under IMMICH_MEDIA_LOCATION, which is the pod's EPHEMERAL disk without NFS — every pod restart would wipe the library. Immich has NO S3/GCS storage backend. Also required for the co-hosted Redis (enable_redis) when no external redis_host is set. |
| `nfs_mount_path` | `"/usr/src/app/upload"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Defaulted to Immich's media library location (IMMICH_MEDIA_LOCATION) so the library is NFS-backed. Only used when enable_nfs is true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover or create one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**Do not move `nfs_mount_path` on a library with photos in it.** On this module the mount path
**is** Immich's media location: the wrapper passes `nfs_mount_path` into `IMMICH_MEDIA_LOCATION`.
Immich records each asset's file path in the database, so moving the mount on a populated library
leaves the database pointing at the old paths. Change it only on a fresh deployment.

#### Step 1 — Configure

```hcl
enable_nfs      = true
nfs_mount_path  = "/usr/src/app/upload"   # unchanged — this is the library
nfs_volume_name = "lab-nfs-vol"           # the Kubernetes volume name only
```

#### Step 2 — Apply

**Update**. The pod template changes and the server pod is recreated (Recreate strategy). ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP",role=primary -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /usr/src/app/upload   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /usr/src/app/upload        # an NFS filesystem (server:/share/<SERVICE>)
kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv IMMICH_MEDIA_LOCATION   # /usr/src/app/upload

# Persistence: the photo you uploaded in Task 2 survives a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'find /usr/src/app/upload -type f | wc -l'
kubectl delete pod -n "$NS" -l app="$APP",role=primary
kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'find /usr/src/app/upload -type f | wc -l'   # same count

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # same IP
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

Reload the web UI: the timeline still shows your photo, served by a new pod from the same share.
Expect a short window with **no** server pod while it is replaced — that is `Recreate` at one
replica, by design. *Verified on `App_GKE`, Group 13; not re-run on Immich.* (mount moved and write–restart–read proven).

#### Explore further

- Set `enable_nfs = false`: the plan fails twice over — *"enable_nfs must be true for Immich. The
  ENTIRE photo/video library lives at IMMICH_MEDIA_LOCATION …"* — and, because no `redis_host` is
  set, the Redis-host guard fires too. The module will not let you put the library on the pod's
  ephemeral disk.

#### Watch out for

- Equal `NFS_SERVER_IP` and `REDIS_HOST` values mean the NFS VM is load-bearing twice: it holds the
  library **and** runs Immich's job queue. An NFS VM outage stops both.
- The share is on the shared NFS VM owned by Services_GCP, and the backup job (Lab 17)
  copies the library from it into every backup archive. The backups bucket is deleted with the
  deployment, so keep a copy of an archive elsewhere if the photos matter.
- `job_active_deadline_seconds` (a hidden Group 0 field) is not forwarded by this module; the
  foundation's own default applies.

#### Revert

```hcl
nfs_volume_name = "nfs-data-volume"
```

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, encrypt it with a customer-managed key — and find the Immich probe settings that live in this group.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | see `variables.tf` | **No** | Cloud Storage buckets to create. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and enables CMEK encryption on all storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables at-rest encryption of container images with a customer-managed key. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration for Immich. Example: &#123; enabled = true, type = "HTTP", path = "/api/server/ping", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration for Immich. Example: &#123; enabled = true, type = "HTTP", path = "/api/server/ping", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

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
  # mount_options REPLACES the defaults, so restate them. Immich runs as root,
  # so no uid/gid options are needed for it to write.
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s"]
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

kubectl get pod -n "$NS" -l app="$APP",role=primary -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves
it. *Verified on `App_GKE`, Group 14 (as uid 999); not re-run on Immich.*

**This bucket is not Immich's library.** Immich has no object-storage backend; it only reads and
writes files under `IMMICH_MEDIA_LOCATION` (the NFS share). A GCS mount is useful for something you
copy in or out by hand — for example an **External Library** folder you register in Immich's
administration settings — but do not point `IMMICH_MEDIA_LOCATION` at it: Immich's thumbnails and
encoded video need ordinary filesystem behaviour that GCS Fuse does not give. The default
`gcs-$SERVICE-data` bucket is created and never mounted.

**Immich's probe settings.** `startup_probe` and `liveness_probe` sit in this group on the form, but
they are the live probe settings for the server and the Gateway health check — they are exercised in
Lab 10.

#### Explore further

- `kubectl exec -n "$NS" "$WL" -c "$APP" -- id` shows `uid=0`: the module's wrapper image sets `USER root`, which is why this mount needs no ownership options. A non-root app would need `uid`/`gid`/mode options — the GKE Fuse driver does not default to a writable owner.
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


---

### Lab 16 — Database Backend (Group 16)


> **Objective:** expose Immich's database connection under extra env-var names, and rotate its
> password without breaking Immich.

**You will:** add `LAB_DB_*` aliases; enable automatic rotation and run one rotation end to end; see why the extensions are fixed by the module.
**Time:** 40 min · **Cost:** small (a Cloud Run job and Eventarc trigger for rotation) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database user password. Valid range: 16–64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `db_name` | `"immich_db"` | Yes | Name of the database to create within the Cloud SQL PostgreSQL instance. (e.g., 'immich_db') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"immich_user"` | Yes | Username of the database user created for the Immich application. (e.g., 'immich_user') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_mysql_plugins` | `false` | Yes | Enable automatic installation of MySQL plugins. Only applicable when using MySQL databases. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the application. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**Immich's database is fixed by the module.** The Immich configuration sets the engine
(`POSTGRES_15` — Immich needs PostgreSQL 14 or later) and turns on the `vector` extension;
`database_type`, `enable_postgres_extensions` and `postgres_extensions` are hidden Group 0 fields
here and are **not passed on** by this wrapper, so there is no extension to add from the form. The
`db-init` job additionally creates `earthdistance` (reverse geocoding) and grants the Immich user
`cloudsqlsuperuser`, so Immich's own migrations can manage extensions. `db_name` and `db_user` are
**inert**: the database and user are always named after the service.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LAB_DB_HOST"
db_port_env_var_name           = "LAB_DB_PORT"
db_user_env_var_name           = "LAB_DB_USER"
db_password_env_var_name       = "LAB_DB_PASSWORD"
db_name_env_var_name           = "LAB_DB_NAME"
```

**How Immich uses these.** Immich reads neither `DB_*` nor the aliases for host, user and name: its
start-up script copies `DB_HOST`, `DB_USER` and `DB_NAME` into `DB_HOSTNAME`, `DB_USERNAME` and
`DB_DATABASE_NAME` (on GKE `DB_HOST` is `127.0.0.1`, the Cloud SQL Auth Proxy sidecar). The password
is the exception: Immich reads `DB_PASSWORD` directly, under the name the foundation injects. The
aliases are extra copies for other tools; they change nothing for Immich.

#### Step 2 — Apply

Creates the rotation job `<service>-pw-rotator`, the Eventarc trigger `<service>-pw-rot-trigger`,
and restarts Immich with the alias env vars. 8–15 minutes.

#### Step 3 — Verify

```bash
# Aliases equal the standard variables
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST $DB_NAME=$LAB_DB_NAME $DB_USER=$LAB_DB_USER"'
# Extensions the module installed (read from the jobs; the Immich image has no psql client)
kubectl logs -n "$NS" job/"$SERVICE"-db-init --all-containers | grep -i -E "extension|cloudsqlsuperuser"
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

# Restart Immich so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s "$URL/api/server/ping"; echo                                         # {"res":"pong"}
```

Then sign in to the web UI: the timeline loads only if Immich can query the database with the new
password. *Verified on `Odoo_GKE`, Group 16; not re-run on Immich.* Immich itself passed Group 16 and **survived a password rotation**
in the 2026-08-12 baseline.

#### Explore further

- `kubectl logs -n "$NS" "$WL" -c "$APP" | grep -A3 "Immich config"` shows the real database and
  user: the service name with hyphens as underscores, not `immich_db` / `immich_user`.

#### Watch out for

- **Restart after a rotation.** Immich reads `DB_PASSWORD` once, at start-up. The running pod keeps
  the password it started with; once the old password is disabled, new database connections from
  that pod can fail until it restarts.
- **Do not change `database_password_length` on a running deployment.** It writes a new password to
  Secret Manager while the database keeps the old one, and the old secret version is destroyed —
  database connections fail until the database setup job is re-run. Rotation (above) is the
  supported way to change the password.
- `enable_mysql_plugins` / `mysql_plugins` do nothing: Immich is PostgreSQL only.

#### Revert

`enable_auto_password_rotation = false` (the job and trigger are deleted; the current password
stays valid), all five `db_*_env_var_name` back to `""`.

---


---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the database export, take a backup on demand, and know how to restore one.

**You will:** move the backup CronJob schedule and retention · run an export now and find the file in the backup bucket · see what a restore needs.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none. A restore (Step 4) needs a second deployment.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated database and NFS backups. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Runs the import Job `<SERVICE>-db-import`, restoring `backup_file` into an **empty** database. It refuses a database that already has tables. Requires a database and a `backup_file` (plan-time checks). |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`, a file name in the backups bucket. |
| `backup_format` | `"sql"` | Yes | Backup file format. (e.g., 'sql' or 'tar') |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. The CronJob schedule and the backup job's retention setting are updated. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

*Schedule, retention and export verified on `App_GKE`, Group 17; not re-run on Immich.*

#### Step 4 — A restore, if you need one

A backup made by this module holds the database (users, albums, asset records, faces and smart-search embeddings) **and** the photos and videos on the shared disk. A backup can only be restored into an **empty** database; on a site that already has data the import stops and changes nothing. So restore into a new deployment, and keep the old one until you have checked the result.

1. Find the newest backup file: `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Create a second deployment with **another `application_name`**, the `application_version` of the old
   site and `deploy_application = false`. This makes the empty database and the backups bucket, but does
   not start Immich.
3. Copy the file from bucket to bucket. `<NEW_SERVICE>` is the service name of the new
   deployment:
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Update the new deployment. The job `<NEW_SERVICE>-db-import` restores the backup before Immich starts:

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Sign in with an account of the **old** site, and open an album and a photo in full size. The old site's
   passwords apply, the administrator's too; the password in the new site's secret does not.
6. Set `enable_backup_import = false` and update once more. The restored data stays.

*These steps are read from the code; the restore was not run on Immich.*

#### Explore further

- Download the export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) and list what is inside (`tar tzf <file>`): `database.sql`, and the photo library under `nfs_files/`.
- Try `enable_backup_import = true` with `backup_file = ""`: the plan fails.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- `backup_file` is a filename, not a `gs://` URI; `backup_uri` is ignored.
- Delete your manual Job afterwards: `kubectl delete job lab-export-now -n "$NS"`.
- **The library is in every backup.** Each archive holds all photos and videos, so with a large library a backup takes long and the backups bucket grows with `backup_retention_days`.

#### Revert

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---


---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** Run your own SQL scripts, in a guaranteed order, against the app database during deployment.

**You will:** stage two scripts whose order matters · run them as the app user · read the Job log proving the order.
**Time:** 20 min · **Cost:** negligible · **Prerequisites / external setup:** a GCS bucket you create (Step 1). The module grants the workload service account read access to it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts (without gs:// prefix). |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user instead of application user. |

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

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

*Verified on `App_GKE`, Group 18; not re-run on Immich.*

#### Explore further

- Add `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) and change any script so the Job is re-created; the count grows on each run because `02` is not idempotent — design real scripts to be safe to re-run.
- `custom_sql_scripts_use_root = true` and a `CREATE EXTENSION IF NOT EXISTS pg_trgm;` script shows when root is needed.

#### Watch out for

- Immich owns its schema and migrates it on every start. Use custom scripts for things beside it
  (a reporting view, a read-only role), never to change Immich's own tables.

- Scripts run in **filename** order; prefix them `01-`, `02-`…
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

> **Objective:** Serve the app over HTTPS through the Gateway API global load balancer — with a zero-config `nip.io` certificate or your own domain — and control its static IP.

**You will:** activate the Gateway with `enable_custom_domain = true` and no domain · watch the managed certificate become ACTIVE and browse `https://<a-b-c-d>.nip.io` · see the Gateway health check mirror your liveness probe · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods. The default 'nfsserver' tag is required for NFS connectivity. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Enable custom domain configuration via Kubernetes Gateway API with SSL certificates. |
| `application_domains` | `[]` | **No** | List of custom domains for the application. (e.g., ['immich.example.com']) |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP for predictable endpoint configuration. Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate from resource prefix. |

#### Step 1 — Configure

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**These are Immich's defaults: the baseline already runs behind the Gateway** (Task 1, step 4), so
applying them changes nothing. Use this lab to inspect the Gateway, then either move it to your own
domain (`application_domains = ["photos.example.com"]`, and after the apply an `A` record pointing at
the Gateway IP) or, under *Explore further*, switch it off.

#### Step 2 — Apply

Only if you set a domain: **Update** (warning: `enable_custom_domain` is not update-safe). The objects below already exist from the baseline: a global IP `$SERVICE-gateway-ip`, a Gateway `$PREFIX-gateway`, an HTTPRoute `$PREFIX-route`, a `HealthCheckPolicy`, a `GCPBackendPolicy`, and Certificate Manager objects `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. ~10 minutes, then up to an hour for a new certificate.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/server/ping

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -w "  %{http_code}\n" "https://$HOST/api/server/ping"                  # {"res":"pong"}  200
curl -s "https://$HOST/" | grep -o "<title>[^<]*</title>"                       # the Immich web app
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $DOMAIN'   # https://<a-b-c-d>.nip.io <a-b-c-d>.nip.io
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. *Verified on `App_GKE`, Group 19; not re-run on Immich.*

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around Cloud Armor. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with Cloud Armor.
- **Switch the Gateway off** with `enable_custom_domain = false`: the Service becomes a real `LoadBalancer` with its own IP, served over plain HTTP. Immich derives its web links from the incoming request, but the **mobile apps** store the server URL you typed — change the address and every phone must be re-pointed. Decide on the address before you connect phones.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags, NFS still mounted): the tags are computed but not applied on GKE.

#### Watch out for

- Switching the Gateway on or off changes the public address. Update DNS records, bookmarks and the mobile apps accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- Large video uploads go through the load balancer: raise `timeout_seconds` (Lab 4) if uploads over a slow link are cut off.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

These are the module defaults, so the Gateway stays. If you switched `enable_custom_domain` off during the lab, switching it back on recreates the Gateway — re-read `HOST` and `URL` (Task 1, step 4). Remove any DNS record you created.

---


---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Put a Google sign-in, limited to named users or groups, in front of Immich.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enable Identity-Aware Proxy (IAP) for authentication via Kubernetes Gateway. Requires enable_custom_domain to be true. |
| `iap_authorized_users` | `[]` | Yes | List of user emails authorized to access via IAP. (e.g., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Yes | List of Google Groups authorized to access via IAP. (e.g., ['group:engineering@example.com']). |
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
reach Immich's own login page. A user who is not on the list sees an
access-denied page.

*Verified on `App_GKE`, Group 20; not re-run on Immich.*

#### Watch out for

- The right to pass IAP is given at **project** level, so it also opens other IAP-protected apps in
  the same project to the same people.
- IAP protects only the **Gateway** path. `service_type = "NodePort"` is not behind it.
- The Immich **mobile apps** cannot complete a Google sign-in in front of the API, so IAP cuts off
  mobile backup. Immich's own login (and its OAuth/OIDC settings, under **Administration →
  Settings**) is the usual way to control access.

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

### Lab 21 — Redis & Cloud Armor (Group 21)

> **Objective:** See exactly how Immich gets its Redis job queue, and put a Cloud Armor WAF in front of the app.

**You will:** read the injected Redis variables and what Immich's start-up script makes of them · see the plan refuse `enable_redis = false` · enable Cloud Armor and watch SQLi/XSS probes turn from 200 to 403.
**Time:** 40 min (Armor rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted for administrative access. (e.g., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the load balancer. |
| `enable_redis` | `true` | Yes | Enables Redis (Valkey-compatible) for Immich's job queue and pub/sub — REQUIRED; the server refuses to start without it. When true and no redis_host is provided, the platform injects the NFS-server co-hosted Redis IP. Forwarded unchanged to the Foundation (never gate on redis_host). |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Leave blank to default to the NFS server IP. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if authentication is not required. Treated as sensitive. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

Immich's form puts Redis and Cloud Armor in the same group. Part A is Redis, Part B is Cloud Armor.

#### Part A — Redis: inspect, do not change

**Why this part changes nothing.** Immich keeps its job queue (thumbnails, metadata extraction,
smart-search embeddings, face detection) in Redis and **refuses to start without it**. At the
defaults it uses the Redis server on the NFS VM, which has no password and listens on 6379. Changing
`redis_port` or setting `redis_auth` against that server would stop Immich, so this part reads the
wiring instead.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  <nfs-vm-ip>     REDIS_PORT  6379     REDIS_URL  redis://<nfs-vm-ip>:6379
kubectl logs -n "$NS" "$WL" -c "$APP" | grep "REDIS_HOSTNAME"
# REDIS_HOSTNAME  : <nfs-vm-ip>:6379
```

Immich reads `REDIS_HOSTNAME`, `REDIS_PORT` and `REDIS_PASSWORD`, not the platform's names. The
start-up script splits `REDIS_HOST` (which may arrive as `host` or `host:port`) into
`REDIS_HOSTNAME` and `REDIS_PORT`, and copies `REDIS_AUTH` into `REDIS_PASSWORD` when one is set.

Then try to switch Redis off:

```hcl
enable_redis = false
```

The plan fails with *"Immich requires Redis (job queue and pub/sub) — the server refuses to start
without it …"*. Set it back to `true`. *The injected-variable behaviour (including `redis_auth`
replacing `REDIS_URL` with a `REDIS_AUTH` secret) is verified on `App_GKE`, Group 15; the guard is read from this module's
`validation.tf`.*

**Pointing Immich at a managed Redis.** To use Memorystore, set `redis_host` to the instance's
private IP (`gcloud redis instances list --region="$REGION"`), `redis_port` to its port and, if it
has AUTH enabled, `redis_auth` to its password — all three together, in one update. Immich's queue
is rebuilt from the database on the new server; jobs in flight on the old one are lost and re-queue
when you run them again from **Administration → Jobs**.

#### Part B — Cloud Armor & CDN

##### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = false                  # see below
```

##### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). The baseline Gateway already exists, so only the policy is created and attached. ~10 minutes.

##### Step 3 — Verify

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1003 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,enableCDN)"

curl -s -o /dev/null -w "normal: %{http_code}\n" "$URL/api/server/ping"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "$URL/api/server/ping?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "$URL/api/server/ping?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

*Verified on `App_GKE`, Group 21; not re-run on Immich.*

##### Explore further

- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.
- **Upload a photo with Armor on.** The managed WAF rules inspect request bodies only partially;
  if a legitimate upload or API call is ever refused with a `403`, look for it in the load balancer
  logs (`jsonPayload.enforcedSecurityPolicy`) before blaming Immich.

##### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- **The rate-based rule can ban a phone doing its first backup.** Mobile auto-backup of a large
  camera roll sends many requests in a short time from one IP. Add that network to
  `admin_ip_ranges`, or leave Armor off for a personal library.
- `enable_cdn` does not enable caching on GKE (the Gateway's backend policy has no CDN field); it
  only forces the Gateway path. Immich's API and thumbnails are per-user, so a CDN in front of them
  is of little use anyway.

##### Revert

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
```

The policy is detached and deleted. The Gateway stays, because `enable_custom_domain = true` keeps it.

---


---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** Turn on detailed Cloud Audit Logs for the project, and understand how the module builds — or honestly declines to build — a VPC Service Controls perimeter.

**You will:** enable data-access audit logs and read them back · request a VPC-SC perimeter in dry-run and read the module's own report of whether it was created.
**Time:** 15 min · **Cost:** increased Cloud Logging volume · **Prerequisites / external setup:** **[External setup required for VPC-SC]** the project must belong to an **organisation**, the deployer needs Access Context Manager admin at organisation scope, `admin_ip_ranges` must be non-empty, and a folder-nested project needs `organization_id`. In a RAD-managed project the VPC-SC fields are hidden. Audit logging needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement for this deployment. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. |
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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a restart re-reads the synced secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

If you also requested VPC-SC, the apply log contains a warning when the perimeter is skipped, and the platform's outputs report `vpc_sc_enabled = false` with no perimeter name — the module states what happened rather than what you asked for. Where it is created: `gcloud access-context-manager perimeters list --policy=<policy-id>` and dry-run violations under `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Verified on `App_GKE`, Group 22; not re-run on Immich.*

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
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -A3 "Immich config"
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Immich server and job workers
   kubectl logs -n "$NS" "$ML" --tail=50                      # machine-learning service
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="immich"` for the server only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → Immich Photo & Video Management - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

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
- **Immich cannot reach its database:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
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
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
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

### Immich-specific notes for Tasks 3–6

- **Day-2: the library is in the backup.** The nightly export (Lab 17) holds the database and the
  photos, which live on the shared NFS VM under `/share/<SERVICE>`. If the photos matter, also copy
  an archive out of the backups bucket, which goes with the deployment; deleting this deployment does not delete the NFS VM, but
  deleting Services_GCP does.
- **Day-2: upgrades.** Change `application_version` (Lab 3); server and ML move together. Take an
  export first and never downgrade.
- **Day-2: jobs.** Thumbnail generation, smart search and face detection run as queued jobs inside
  the server pod. After a big upload, **Administration → Jobs** shows the queues draining; a
  missing job can be re-run from there.
- **Troubleshoot: the server pod crash-loops right after start.** Read the first lines of
  `kubectl logs -n "$NS" "$WL" -c "$APP" --previous`. `[cloud-entrypoint] ERROR: REDIS_HOSTNAME is
  empty` means Redis was not injected (check `enable_redis` and the NFS VM). A database error naming
  `vector` means the extension is missing — re-run the `db-init` job (Task 3, step 6).
  `[admin-first] ERROR` means the entrypoint could not make sure that the site has an administrator;
  the lines after it show Immich's own log.
- **Troubleshoot: smart search or face recognition does nothing.** Check the ML pod:
  `kubectl get pods -n "$NS"` for restarts, `kubectl describe pod` for `OOMKilled`, and the
  server-to-ML call in Task 2, step 4. The first search after any ML pod restart re-downloads the
  models, because their cache is on the pod's own disk.
- **Troubleshoot: photos missing after a restart.** Check `df -h /usr/src/app/upload` in the server
  pod shows NFS. The module forbids `enable_nfs = false`, so an empty library usually means the NFS
  VM was replaced or its share path changed.
- **Tear down: the photos outlive the deployment.** The library directory on the shared NFS VM is
  not removed by **Delete**; remove `/share/<SERVICE>` on the NFS VM if you want it gone.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. **On this module most of them are not
passed on to the foundation.** Of the rows below, only the `module_*` metadata, `credit_cost`,
`require_credit_purchases`, `enable_purge`, `public_access`, `resource_creator_identity`,
`impersonation_service_account` and `backup_file` reach it. Every other row is declared and
validated but inert — including `application_display_name`, `application_description`,
`database_type`, `container_image_source`, `container_resources`, `container_protocol`,
`binauthz_evaluation_mode`, `enable_postgres_extensions`, `postgres_extensions`,
`extra_service_ports`, `job_active_deadline_seconds` and `job_execution_wait_timeout`. The real
values come from the Immich application configuration (for example `POSTGRES_15`, a custom build,
the `vector` extension) or from the foundation's own defaults. The descriptions below are the
generic foundation text.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `300` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `application_database_name` | `"gkeappdb"` | Yes | **Inert**: the database is always named after `SERVICE`. |
| `application_database_user` | `"gkeappuser"` | Yes | **Inert**: the user is always named after `SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Free-text description for the platform and documentation. |
| `application_display_name` | `"App_GKE Application"` | Yes | Human-readable name used in the monitoring dashboard title and the static IP description. |
| `backup_file` | `"backup.sql"` | Yes | A bare **filename** in the backup bucket — the module builds the `gs://` URI itself. |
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
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size the server and machine-learning pods, see why Immich is pinned to one replica, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic |
| Lab 7 — StatefulSet / PVC | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Prove the photo library on NFS survives a pod replacement, and see why NFS is also what provides Redis |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, encrypt it with CMEK, and find the Immich probe settings |
| Lab 16 — Database Backend | Add DB env-var aliases and run an automatic database password rotation end to end without breaking Immich |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see what a restore needs |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the app database |
| Lab 19 — Access & Networking | Put the app behind the Gateway API load balancer with a zero-config `nip.io` HTTPS certificate (or your own domain) and control its static IP |
| Lab 20 — Identity-Aware Proxy | Require a Google sign-in, limited to named users or groups, before anyone reaches Immich, and see that it cuts off the mobile apps |
| Lab 21 — Redis & Cloud Armor | Inspect the Redis wiring Immich depends on, and attach a Cloud Armor WAF that blocks SQLi/XSS |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
