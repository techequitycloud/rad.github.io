---
title: "Karakeep on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Karakeep on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Karakeep on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Karakeep_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–50 minutes, most of it waiting for the first
deploy and the Gateway certificate; each feature lab 10–40 minutes; every lab end to end about
7–8 hours.

Karakeep (formerly Hoarder) is an open-source, self-hosted "bookmark everything" app: links,
notes and images, with full-text search and optional AI tagging. It keeps all of its own state —
users, bookmarks, its job queue and uploaded assets — in **SQLite** files (`db.db`, `queue.db`)
and asset folders under the directory named by `DATA_DIR`. Search is delegated to a separate
**Meilisearch** server.

The **Karakeep on GKE Autopilot** module deploys the official prebuilt image
`ghcr.io/karakeep-app/karakeep` (mirrored into Artifact Registry; `application_version = "latest"`
is mapped to the tested Karakeep release `0.36.0`) as a single-replica **Deployment** listening on port
**3000**. The shared platform **NFS** share is mounted at **`/app/data`** and `DATA_DIR` is set to
that same path, so the SQLite files live on the share and survive pod replacement. A second
workload, **Meilisearch** (`getmeili/meilisearch:v1.41.0`, port 7700), runs as its own Deployment
and internal Service; its address is injected into Karakeep as `MEILI_ADDR`, and both share a
generated `MEILI_MASTER_KEY`. A second generated secret, `NEXTAUTH_SECRET`, signs Karakeep's
sessions. Both secrets are created in Secret Manager and synced into the namespace. There is **no
Cloud SQL database** (`database_type = "NONE"`) and no init job. The app is published through a
Gateway with a Google-managed certificate on a `<a-b-c-d>.nip.io` hostname, and `NEXTAUTH_URL` is
set to that public URL. The Karakeep-specific pieces (image, port, probes, the two secrets) come
from the shared Karakeep application configuration (`Karakeep_Common`); the Meilisearch workload,
`DATA_DIR` and `NEXTAUTH_URL` are added by this GKE module (`karakeep.tf`); everything else —
networking, jobs, security and monitoring — comes from the App_GKE foundation. The first account of
a new site is created before the site is public.

This lab is about operating the **GKE module and the Google Cloud platform**, not Karakeep's
bookmarking features. It is many labs in one: everyone deploys and verifies a baseline, then you
pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  registering the first Karakeep account. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). This module groups some settings differently from other GKE modules:
  IAP is Group 5, environment variables share Group 6 with the cluster settings, the backup
  schedule sits in Group 7, and custom SQL scripts sit in Group 9. There are no Groups 15, 18 or
  20. After the baseline the labs are independent of each other and can be run in any order.
  Each states its objective, time, cost and prerequisites, then walks you through configure →
  apply → verify → explore → revert. The database groups have nothing to act on because there is
  no database; their labs explain why.
- **Part 3 — Operate, observe, troubleshoot, tear down (Tasks 3–6).**

### What was tested, and how

This lab was put together from tests of the shared Foundation code and earlier deployments of this
catalogue. Not every step was run again on this module. Each *Verify* step says what it rests on:

- *Verified on* another module: the step was run there, and this module uses the same Foundation
  code.
- *Code only*: the step describes what the code does and has not been run.

---

### Lab menu

| Lab | Group | Objective (what you will be able to do) | Time | Adds cost? | External setup |
|---|---|---|---|---|---|
| Task 1 | 1 | Deploy Karakeep with defaults, sign in, and find every resource it created, including the Meilisearch workload | 30–50 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see without touching resource names, and set Karakeep to an exact release of your choice | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the Karakeep pod, see why it must stay at exactly one replica, and learn which runtime settings take effect only at creation | 20 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Pass Karakeep its own settings and secrets, tune shutdown and rollout timing, and isolate the namespace with a NetworkPolicy | 30 min | Negligible (one secret) | None |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Move Karakeep's data from the NFS share to a per-pod disk on a throwaway deployment, and see why both paths must change together | 35 min | Yes (a 10 GiB disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota that still admits the Meilisearch pod and a rollout | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica Karakeep gets no PodDisruptionBudget, what the spread settings add, and why custom SQL has nothing to run against | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune the probes through `health_check_config` — the live variable on this module — and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered Jobs, a CronJob and an extra sibling service next to the built-in Meilisearch | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Prove Karakeep's SQLite files live on the NFS share and survive a pod replacement, and see why NFS also carries a Redis address Karakeep never reads | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, prove a write reaches the bucket, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand Karakeep's "no database" configuration, and see that the database settings are accepted and do nothing | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See why the database backup and import have nothing to act on, and how to protect Karakeep's NFS data instead | 15 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway load balancer Karakeep is published through by default, its `nip.io` certificate and health check, and add your own domain | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

---

## Objectives

By the end of this lab you will be able to:

- Deploy Karakeep from the RAD platform, sign in, and locate every resource it
  provisions in the cluster and the project, including the Meilisearch workload.
- Show where Karakeep's SQLite data lives, and that it comes back after a pod replacement.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket or policy back.
- Edit the probe variable that is actually live on this module, and recognise the settings it
  shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

---

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, NFS server, Artifact Registry, and
  shared service accounts this module depends on). You do not need to deploy this yourself
  first — the platform automatically detects whether it already exists in the target project and
  provisions it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Secret
  Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="karakeep"           # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, secrets, NetworkPolicy)
export WL="deploy/$SERVICE"                # Karakeep runs as a Deployment
export MEILI="$SERVICE-meilisearch"        # the Meilisearch Deployment and Service
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"

# Two helpers used below:
# podenv    - the environment the Karakeep container was given, read from the pod spec
podenv() { kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}={.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}'; }
# incluster - run curl from a throwaway pod inside the namespace
incluster() { kubectl run "lab-curl-$RANDOM" -n "$NS" --rm -i --restart=Never --quiet \
  --image=curlimages/curl -- "$@"; }
```

Run the derived-name block again after Task 1, once the namespace exists. Two more variables come
from the running deployment and are set in Task 1: `HOST` (the public HTTPS hostname) and `URL`.
Some foundation commands below say `LB_IP`; Task 1 sets it to the Gateway address.

---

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

What the defaults give you: one Karakeep pod (1 vCPU / 512 MiB limits) and exactly one replica
(`min_instance_count = max_instance_count = 1`, so the HPA stays at 1 pod); a **Deployment** with the
**Recreate** update strategy (inferred because NFS is mounted, so the old pod stops before the new
one starts); the shared NFS share mounted at `/app/data`, with `DATA_DIR=/app/data`; a second
Deployment and ClusterIP Service `<SERVICE>-meilisearch` (one replica, 1 vCPU / 512 MiB);
`NEXTAUTH_SECRET` and `MEILI_MASTER_KEY` in Secret Manager, synced into the namespace; no
database, no Cloud SQL proxy and no init job (`database_type = "NONE"`); a Gateway with a reserved
global IP, a Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); and a backups bucket `gcs-<service>-backups`.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Karakeep (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then mirrors the
   Karakeep image into Artifact Registry (there is no build), creates the namespace, the two
   secrets and their sync, the Meilisearch workload, the Karakeep Deployment and the Gateway.
   Karakeep creates its SQLite schema itself on first start. A first deploy takes roughly
   **15–30 minutes**, plus certificate time.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect two Deployments, `$SERVICE` and `$MEILI`, each with one `1/1` pod; a Service for each;
   an HPA with 1 to 1 pods, no PodDisruptionBudget (one replica), no jobs, the CronJob `$SERVICE-files-export`
   (Lab 17), and a Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Karakeep Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 5) or Cloud Armor (Lab 21). Meilisearch is always internal.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

---

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/api/health` is the path of the liveness and readiness probes and of the Gateway
   health check, which needs a literal `200`. `/` redirects to `/signin`:

   ```bash
   curl -s "${URL}/api/health"; echo                               # {"status":"ok","message":"Web app is working"}
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "${URL}/"   # 307 .../signin
   ```

   *Both were recorded through the Gateway in an earlier test (2026-09-12).*

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" deploy/"$SERVICE" 3000:3000`, then
   > `curl -s http://localhost:3000/api/health`.

2. **Check what Karakeep was given:**

   ```bash
   podenv | grep -E "^(DATA_DIR|NEXTAUTH_URL|MEILI_ADDR|NEXTAUTH_SECRET|MEILI_MASTER_KEY|REDIS_HOST)="
   # DATA_DIR=/app/data
   # NEXTAUTH_URL=https://<a-b-c-d>.nip.io           (the foundation resolves the $(GKE_SERVICE_URL) sentinel)
   # MEILI_ADDR=http://<SERVICE>-meilisearch:7700
   # NEXTAUTH_SECRET=<PREFIX>-secrets               (a secretKeyRef: the value is in the Secret)
   # MEILI_MASTER_KEY=<PREFIX>-secrets
   # REDIS_HOST=<the NFS server IP>                  (injected by the foundation; Karakeep ignores it)
   kubectl exec -n "$NS" "$WL" -- sh -c 'echo "$NEXTAUTH_URL"; df -h /app/data; ls -la /app/data'
   # https://<a-b-c-d>.nip.io ; an nfs4 filesystem ; db.db, queue.db and asset folders
   ```

   A secret-backed variable has an **empty** `.value` in the pod spec — it comes through
   `valueFrom.secretKeyRef`. An earlier test first misread exactly that as "the key is empty"; it was
   not, and both pods see the same 32-character key.

3. **Sign in** with the address `admin@example.com` with the generated password, then change it:

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~karakeep.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Strangers cannot create an account. The administrator adds people in the admin page.

4. **Save a bookmark and search for it.** Add a link, wait for it to be processed, then search for
   a word from its title. Saving proves the SQLite-on-NFS write path; a search hit proves Karakeep
   reaches Meilisearch with the shared key. *Neither was exercised in the reused records* — an earlier test proved Meilisearch's key at the API (`/indexes` → 200) on a fresh, empty index. Read the
   key the same way if search returns nothing:

   ```bash
   KEY=$(kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.MEILI_MASTER_KEY}' | base64 -d)
   incluster -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $KEY" "http://$MEILI:7700/indexes"   # 200
   ```

5. **See what the baseline provisioned:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}" --format="value(name)"
   # secret-<PREFIX>-karakeep-nextauth-secret, secret-<PREFIX>-karakeep-meili-master-key
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"   # gcs-<SERVICE>-backups
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[*]}{.metadata.name}{"  "}{.spec.volumes[?(@.nfs)].nfs.server}{":"}{.spec.volumes[?(@.nfs)].nfs.path}{"\n"}{end}'
   ```

   Only the Karakeep pod mounts the share; the Meilisearch pod has no volume, so its index lives
   on its own ephemeral disk (see Task 5).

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
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/api/health" >/dev/null; done`) to see request and CPU panels move.

#### Watch out for

- Labels must be lowercase keys/values (GCP label rules). An invalid label fails the apply on the first GCP resource that rejects it.
- `support_users` is for alerting only. Access to the app is controlled by IAP (Lab 5) and Karakeep's own accounts, not by this list.

#### Revert

```hcl
support_users   = []
resource_labels = {}
```

Reverting deletes the channels, alerts and dashboard (unless another monitoring feature — an uptime check or `alert_policies` — keeps monitoring switched on).

---

### Lab 3 — Application Identity (Group 3)


> **Objective:** Change what operators see about the application without disturbing any resource name, and know which identity field must never change.

**You will:** set a display name and description and find where they surface · understand why `application_name` is fixed · pin `application_version` to an exact Karakeep release.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"karakeep"` | **No** | Internal identifier for the application. (e.g., 'karakeep', 'status') |
| `application_display_name` | `"Karakeep"` | Yes | Human-readable name for the application. (e.g., 'Karakeep') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Karakeep on GKE') |
| `application_version` | `"latest"` | Yes | Karakeep release to run, as an exact tag of its image. 'latest' means the tested release '0.36.0', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. A moving tag such as 'release' follows every new release without a test and is not recommended. |

#### Step 1 — Configure

```hcl
application_display_name = "Lab Karakeep"                      # shows up in the dashboard title
application_description  = "Lab Karakeep bookmarks"            # documentation only
```

`application_name` names the namespace, the Deployment, the secrets and the NFS directory; changing
it on a running deployment creates a new, empty Karakeep beside the old one.

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Karakeep"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Explore further

- **Pin a release:** set `application_version` to an exact Karakeep release tag (`latest` runs `0.36.0`; check the project's releases for newer ones). The image is mirrored again under the new tag — there is no build — and the pod is replaced: `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. *Code only on Karakeep.*

#### Watch out for

- `application_version = "latest"` means the tested release `0.36.0`, so a later re-mirror does not bring a newer Karakeep. To move to a newer release, set its exact tag, and copy `/app/data` first (Lab 17) — a migrated database may not open in an older version.
- The baseline uses the **Recreate** strategy (NFS is mounted), so a version rollout has a brief outage while the old pod stops before the new one starts.
- The Meilisearch image is pinned in `karakeep.tf` (`v1.41.0`) and does not follow `application_version`.

#### Revert

```hcl
application_display_name = "Karakeep"
application_description  = "Karakeep bookmark manager on GKE Autopilot"
application_version      = "latest"     # only if you pinned it
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how big the Karakeep pod is and how many run, choose between horizontal (HPA) and vertical (VPA) autoscaling, and learn which runtime settings are applied only when the workload is created.

**You will:** read the runtime settings back · lengthen the load-balancer timeout · change `container_resources`, the size field here, and see the pod replaced · understand why Karakeep must stay at one replica · read what `workload_type` does.
**Time:** 20 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false to provision supporting infrastructure only. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA). Recommended for GKE Autopilot clusters to reduce cost. |
| `container_image_source` | `"custom"` | **No** | `custom` adds the start script that creates the first account of a new site. `prebuilt` runs the official image without it: anybody can then register. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Sets the HPA minReplicas field. (e.g., 1, 2) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed. Sets the HPA maxReplicas field. (e.g., 10, 20) |
| `container_image` | `""` | Yes | Image URI deployed to GKE. Leave empty to use the module default (ghcr.io/karakeep-app/karakeep). (e.g., 'ghcr.io/karakeep-app/karakeep:latest') |
| `container_port` | `3000` | Yes | TCP port that the application listens on inside the container. Karakeep defaults to 3000. |
| `container_resources` | see `variables.tf` | Yes | CPU/Mem limits for the Karakeep container. Example: &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds the load balancer waits for a backend pod response. Valid range: 0–3600. (e.g., 300) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Dockerfile/Context for custom builds. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. Recommended to avoid registry rate limits. |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod. Karakeep uses embedded SQLite and needs no Cloud SQL; leave disabled. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |
| `workload_type` | `"Deployment"` | **No** | Kubernetes workload controller type. Use 'Deployment' for stateless workloads (default for Karakeep). |

**Why one replica.** Every Karakeep pod mounts the **same** NFS share and so the same `db.db` and
`queue.db`. Two pods would be two writers on one SQLite file over a network filesystem, which is
the corruption class this repository has hit before; the module pins `max_instance_count = 1` for
that reason (its own comment in `variables.tf` says so, although the description shown on the
form still gives `10, 20` as examples). Keep `min_instance_count = max_instance_count = 1`. On GKE
there is no scale-to-zero: the foundation always runs at least one pod, so Karakeep's background
work (crawling, feed fetching) keeps running when nobody is browsing.

**Which size fields are live.** On this module `container_resources` is live: `karakeep.tf`
passes its `cpu_limit`/`memory_limit` to the Karakeep configuration and its requests and
ephemeral-storage fields to the foundation. There are no separate `cpu_limit`/`memory_limit`
fields on this form. A changed size replaces the pod. Meilisearch's size (1 vCPU / 512 MiB) is fixed
in `karakeep.tf` and
not on the form.

**`workload_type`** defaults to `Deployment`. Setting `StatefulSet` only makes sense together
with a per-pod disk — Lab 7 walks through that and the path that must move with it.

**`container_image_source`** is `prebuilt`: the official image is pulled and mirrored, nothing is
built. `custom` would build from a Dockerfile, and this module ships none.

#### Step 1 — Configure

```hcl
timeout_seconds = 600            # LB backend timeout
container_resources = {
  cpu_limit    = "1000m"
  memory_limit = "1Gi"           # the pod is replaced with this size (see Verify)
}
```

#### Step 2 — Apply

**Update**. The backend timeout is updated on the Gateway policy, and the pod is replaced with the
new size: the old pod stops before the new one starts, so expect a short gap. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1: the pod is never doubled
kubectl get pod -n "$NS" -l app="$APP",component!=meilisearch -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Expected: the resource columns show the sizes you set (`1` CPU / `1Gi`; Autopilot can round a size
up to one it allows): the pod is replaced with the new size. *Read from the code
(`App_GKE/container_sizes.tf`); the linked record is older.* If the label selector returns both pods
on your cluster, read
`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].resources}'` instead.

#### Explore further

- `enable_vertical_pod_autoscaling = true` (with `min_instance_count = 1`) adds a VPA that resizes
  the pod by recreating it — read its recommendation with `kubectl get vpa -n "$NS"` before
  trusting it. *Code only on Karakeep.*
- `container_image = "ghcr.io/karakeep-app/karakeep:<tag>"` overrides the image the Karakeep
  configuration picks; leave it empty and use `application_version` (Lab 3) instead.

#### Watch out for

- **Do not raise `max_instance_count` above 1.** Nothing in the module stops you, and a second pod
  would write the same SQLite files over NFS.
- `service_annotations` and `service_labels` are **create-time only** on a
  running deployment: green apply, no diff, no change. Resize in a quiet period: the pod is replaced
  (the NFS data is kept).
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `enable_cloudsql_volume = true` is refused at plan time while `database_type = "NONE"`;
  `cloudsql_volume_mount_path` has nothing to act on.

#### Revert

```hcl
timeout_seconds     = 300
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
```

---

### Lab 5 — Identity-Aware Proxy (Group 5)


> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (it is, by default, through `enable_custom_domain = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access Karakeep. |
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
enable_custom_domain    = true                       # Gateway with HTTPS (the default)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Try it first **without** the client ID/secret: the plan fails with *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (this module's own `validation.tf` carries the same check). Then fill them in and **Update**. ~5–10 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`* (Group 20), which calls the same Foundation code; this step was not re-run on this module. The 2026-08-12 GKE record notes Karakeep declares no Group 20 variables — on this module the IAP fields are Group 5.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Karakeep's own sign-in page (IAP sits in front of Karakeep's login; it does not replace it). A user not on the list sees an IAP access-denied page.

#### Explore further

- Try `enable_cdn = true` with IAP on: the plan fails — *"Cloud CDN and IAP cannot be enabled together."*

#### Watch out for

- IAP protects only the **Gateway** path. With the Gateway on, a `LoadBalancer` Service is created as `ClusterIP`, so there is no second address (see Lab 19 *Explore further*); `service_type = "NodePort"` is not converted and is not behind IAP — don't combine them.
- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps in the same project to the same people.
- An empty allowlist is refused at plan time rather than locking everyone out.
- Karakeep's browser extension and mobile apps talk to the same URL with an API key; behind IAP they receive a Google sign-in redirect instead. *Not tested.*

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

> **Objective:** give Karakeep its own settings and secrets, isolate the namespace with a NetworkPolicy, and tune shutdown and rollout timing, while keeping the load-balancer path and Meilisearch working.

**You will:** change a Karakeep setting with a plain env var · inject a Secret Manager secret · watch a token-named value become a Kubernetes Secret · enable network segmentation and prove Karakeep still serves and still reaches Meilisearch · tune the grace period and rollout timeout.
**Time:** 30 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1. Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh — both optional and not used here.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the pod at runtime. Use for non-sensitive Karakeep configuration. |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. Valid range: 0–300. (e.g., 30) |
| `gke_cluster_name` | `""` | **No** | Name of the target GKE Autopilot cluster. Leave empty to auto-discover a Services_GCP-managed cluster. |
| `namespace_name` | `""` | **No** | Kubernetes namespace in which the Karakeep workload is deployed. Leave empty to auto-generate from application_name and tenant_id. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Yes | Kubernetes Service session affinity. Use 'None' for stateless or 'ClientIP' to pin requests to the same pod. |
| `enable_multi_cluster_service` | `false` | Yes | Registers the service with GKE Multi Cluster Services for cross-cluster routing. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Injects Anthos Service Mesh (Istio) sidecar proxies into the pod. |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits for the pod to terminate before force-killing. (e.g., 30) |
| `deployment_timeout` | `1800` | Yes | Maximum seconds to wait for the GKE deployment to reach a healthy state before reporting failure. (e.g., 600) |
| `network_tags` | `[]` | Yes | GCE network tags applied to GKE nodes in the cluster. Used for firewall rules. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_network_segmentation` | `false` | **No** | Applies Kubernetes NetworkPolicy rules to restrict pod-to-pod traffic within the namespace. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

This module puts the environment-variable settings in the same group as the cluster settings.
`deployment_strategy` is passed to the foundation (`Karakeep_GKE/main.tf`) even though its
description says *"Not referenced"*; leave it `null` so the foundation keeps inferring `Recreate`
for the NFS-backed Karakeep.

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
  LOG_LEVEL       = "debug"                 # Karakeep setting: more detail in the log
  LAB_API_TOKEN   = "not-really-secret"     # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
enable_network_segmentation      = true     # default-deny with explicit allow rules
termination_grace_period_seconds = 60       # let SQLite finish its writes on shutdown
deployment_timeout               = 2400
```

#### Step 2 — Apply

**Update**. A NetworkPolicy is created, the Secrets are updated, and the single Karakeep pod is
replaced (Recreate). ~5–10 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`* for the env/secret delivery, and on `Homepage_GKE` (2026-11-18 representative run) for the NetworkPolicy, which call the same Foundation code; these steps were not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^(LOG_LEVEL|LAB_)"
# LOG_LEVEL        debug
# LAB_API_KEY      <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN    <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get networkpolicy -n "$NS"                                   # <PREFIX>-namespace-isolation
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{"\n"}'   # 60
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/health"         # 200: the Gateway path still works
kubectl exec -n "$NS" "$WL" -- sh -c 'wget -q -O - "$MEILI_ADDR/health"'   # {"status":"available"} — same-namespace traffic is allowed
```

The policy allows traffic inside the namespace (so Karakeep still reaches Meilisearch), the
load-balancer and health-check ranges, DNS, outbound TCP 443, the NFS server and the Redis port.
*`wget` being present in
the image was not checked either — use `incluster` against `http://$MEILI:7700/health` if it is
not.*

#### Explore further

- Start a throwaway pod in another namespace and try to reach Karakeep directly — it should time
  out: `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/api/health`.
- Add a new version to the secret and watch the Kubernetes Secret follow within ~2 minutes; the
  **running** pod keeps the old value until it restarts.

#### Watch out for

- **Outbound traffic is limited to 443** (plus DNS, NFS and Redis). Karakeep fetches the pages you
  bookmark; any bookmarked URL on another port (for example `http://example.com:8080/`) can no
  longer be crawled while segmentation is on. *Code only.*
- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy = "RollingUpdate"` would briefly run two Karakeep pods on the same SQLite
  files during an update. The inferred `Recreate` avoids exactly that.
- `network_tags` is accepted and changes nothing on the nodes (Autopilot manages them).
- `secret_rotation_period` only schedules notifications; it rotates nothing.

#### Revert

```hcl
environment_variables            = {}
secret_environment_variables     = {}
enable_network_segmentation      = false
termination_grace_period_seconds = 30
deployment_timeout               = 1800
```

Then delete the lab secret: `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Move Karakeep's data from the NFS share to a per-pod block disk on a throwaway deployment, prove persistence with a write–restart–read, and see why the data path and the disk path must move together.

**You will:** read why `DATA_DIR` follows `nfs_mount_path`, not the PVC · convert to a StatefulSet with a 10 GiB HDD PVC at `/app/data` with NFS off · register, delete the pod, sign in again · read the two backup fields in this group.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk (kept until you delete it) · **Prerequisites / external setup:** a **throwaway** deployment — the switch starts Karakeep on an empty disk.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup job. Leave empty to disable. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7, 30) |
| `stateful_pvc_enabled` | `null` | **No** | Enables PersistentVolumeClaim templates in the StatefulSet spec. Karakeep persists state via the NFS-mounted /app/data volume, so PVC templates are not required. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Only used when stateful_pvc_enabled is true. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Filesystem path inside each pod container where the per-pod PVC is mounted. (e.g., '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service alongside the StatefulSet. |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created, updated, and deleted in the StatefulSet. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update Strategy for StatefulSet. 'RollingUpdate' vs 'OnDelete'. |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave fsGroup unset. |

**How Karakeep finds its data.** `karakeep.tf` sets `DATA_DIR = var.nfs_mount_path` —
unconditionally, whether NFS is on or not. So Karakeep always writes to `nfs_mount_path`
(`/app/data`), and the PVC only helps if it is mounted at that same path. The PVC's own default,
`stateful_pvc_mount_path = "/data"`, does not match. Two consequences:

- `stateful_pvc_enabled = true` alone (NFS still on) creates a disk at `/data` that Karakeep never
  writes to — the data stays on NFS.
- `enable_nfs = false` alone leaves `DATA_DIR=/app/data` on the pod's **ephemeral** disk: the apply
  is green, Karakeep starts empty and loses everything on its next restart (Lab 13).

The working combination is NFS off **and** the PVC at `/app/data`. With NFS still on, the plan
refuses two volumes at one path.

**The two backup fields** in this group act on the scheduled backup. Karakeep has no Cloud SQL
database, so the foundation creates no `db-export` CronJob; it creates the CronJob
`<service>-files-export` instead, which archives Karakeep's folder on the shared disk on
`backup_schedule` and keeps its archives for `backup_retention_days`. Lab 17 covers it.

#### Step 1 — Configure

On a throwaway deployment:

```hcl
enable_nfs                 = false          # Group 13: give /app/data to the PVC
workload_type              = "StatefulSet"
stateful_pvc_enabled       = true
stateful_pvc_mount_path    = "/app/data"    # must equal nfs_mount_path, which DATA_DIR follows
stateful_pvc_size          = "10Gi"
stateful_pvc_storage_class = "rad-hdd-rwo"     # HDD: keeps SSD_TOTAL_GB quota free
```

With `enable_nfs = false` the foundation's Redis default still needs an NFS server to point at;
the plan passes because Services_GCP's NFS server is discoverable (Lab 13).

#### Step 2 — Apply

The form warns: `workload_type`, `stateful_pvc_enabled` and `enable_nfs` are not update-safe. The
Deployment `$SERVICE` is **destroyed** and a StatefulSet `$SERVICE` is created on an empty disk.
~10 minutes. Then:

```bash
export WL="sts/$SERVICE"
```

#### Step 3 — Verify

*Verified on `App_GKE`* (Group 7) for the StatefulSet and PVC mechanism; the Karakeep data-path move is *code only*.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl exec -n "$NS" "$SERVICE-0" -- sh -c 'echo $DATA_DIR; df -h /app/data; ls /app/data'
# /app/data ; a block device (not nfs4) ; db.db and queue.db created on first start
```

Register a fresh account in the browser (this is a new, empty Karakeep), then:

```bash
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
```

Sign in again with the same account: it is still there because `db.db` is on the disk. If the pod
logs show `permission denied` under `/app/data`, the container does not run as root — set
`stateful_fs_group` to its group (read it with `kubectl exec -n "$NS" "$SERVICE-0" -- id`) on a
new deployment, because `stateful_fs_group` is create-time only.

#### Explore further

- Keep NFS on and set only `stateful_pvc_mount_path = "/app/data"`: the plan fails — *"A container cannot mount two volumes at one path."*
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails rather than silently dropping the disk.

#### Watch out for

- **Do this only on a throwaway deployment.** Your bookmarks stay on the NFS share but are no
  longer mounted; reverting mounts them again.
- `stateful_fs_group` is create-time only on a StatefulSet.
- The default class `standard-rwo` is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on
  lab projects; scaling to zero **keeps** PVCs.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). The change has usually landed: run **Update** again unchanged.

#### Revert

```hcl
enable_nfs                 = true
workload_type              = "Deployment"
stateful_pvc_enabled       = null
stateful_pvc_mount_path    = "/data"
stateful_pvc_size          = "10Gi"
stateful_pvc_storage_class = "standard-rwo"
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`) on the NFS share
again, with the data you had before this lab. **PVCs are not deleted with the StatefulSet** —
remove it to stop paying: `kubectl delete pvc data-$SERVICE-0 -n "$NS"`.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, sized so the Meilisearch pod and a rollout still fit.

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

The four size fields are passed to the foundation; an empty value leaves that dimension
unlimited. The object-count limits (`pods`, `services`, `persistentvolumeclaims`) are not on this
module's form, so the foundation's defaults apply: 20 pods, 10 Services, 5 PVCs.

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # Karakeep (1) + Meilisearch (1) is 2 CPU of requests;
quota_cpu_limits      = "8"       # twice that leaves room for a Job or a rollout
quota_memory_requests = "4Gi"     # binary suffix: "4Gi", never "4"
quota_memory_limits   = "8Gi"
```

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Hard: requests.cpu 4, limits.cpu 8, requests.memory 4Gi, limits.memory 8Gi, pods 20, services 10, persistentvolumeclaims 5
```

Expected: `Used` shows the two pods — Karakeep and Meilisearch, about 2 CPU / 1Gi together —
well under `Hard`.

#### Explore further

- Set `quota_memory_requests = "8"`: the plan fails on variable validation before anything changes.
- With `enable_resource_quota = true` and every size field empty, only the object counts are
  enforced — read it back with `kubectl describe resourcequota app-quota -n "$NS"`.

#### Watch out for

- The quota counts **every** pod in the namespace — Karakeep, Meilisearch, Jobs and any extra
  `additional_services` (Lab 11). Size for the peak.
- Karakeep uses **Recreate**, so its own rollouts need no surge room; a Job or an extra sibling
  does.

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

> **Objective:** see what keeps a single-replica Karakeep available through voluntary disruptions, what the spread settings add, and why the custom SQL fields in this group have nothing to run against.

**You will:** confirm there is no PodDisruptionBudget at one replica · add topology spread constraints and read them on the pod spec · read why custom SQL scripts never run here.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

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

**What applies here.** The foundation creates a PodDisruptionBudget only when
`max_instance_count` is above 1 (`App_GKE/pdb.tf`), and Karakeep must run one replica (Lab 4), so
`enable_pod_disruption_budget` and `pdb_min_available` have nothing to act on. A node upgrade
evicts the single pod and the Deployment starts it again on the same NFS data — a short outage.
`enable_topology_spread` and `topology_spread_strict` are passed on and add constraints to the pod
template, but with one pod there is nothing to spread.

**Custom SQL scripts** run against the app's Cloud SQL database. Karakeep has none. With
`enable_custom_sql_scripts = true` the plan still requires a non-empty
`custom_sql_scripts_bucket`, but because no Cloud SQL instance is found the scripts Job is never
created and the apply reports success. Leave it off.

#### Step 1 — Configure

```hcl
enable_topology_spread = true
topology_spread_strict = false    # never strict with one replica
```

#### Step 2 — Apply

**Update**. The pod template gains the constraints, so the single pod is replaced (Recreate).
~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`* (Group 9), which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
kubectl get jobs -n "$NS"                                   # no …-custom-sql-scripts
```

The PDB skip at one replica and the missing SQL Job are read from the code (`App_GKE/pdb.tf`,
`App_GKE/jobs.tf`) — *code only* on Karakeep.

#### Watch out for

- Raising replicas to get a PDB is not an option here (Lab 4): two pods would share one SQLite
  file.
- A green apply with `enable_custom_sql_scripts = true` means nothing ran.

#### Revert

```hcl
enable_topology_spread = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a pod is started, alive and ready — through the variable that is actually live on this module — and add synthetic and metric-based monitoring.

**You will:** change the liveness/readiness timing through `health_check_config` and see it on the live pod **and** in the Gateway health check · read why the startup probe can stay on `/` · create an uptime check · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness Probe config. Karakeep redirects / to /signin, so the probe uses /api/health, its purpose-built endpoint on port 3000. Example: &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }.  NOTE: this module declares NO liveness_probe variable -- karakeep.tf maps liveness_probe = var.health_check_config, so THIS variable is the live one and App_GKE mirrors it into the Gateway HealthCheckPolicy, which requires a LITERAL 200. That is the inverse of the usual wiring, where health_check_config is inert and only liveness_probe matters; check the wrapper before assuming either. Measured at the pod IP: / -> 307 (to /signin), /signin -> 200, /api/trpc/users.whoami -> 401, /api/health -> 200. Probing / left the Gateway serving 503 indefinitely behind a 1/1 Running pod. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup Probe config. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime Check config. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**Which probe settings are live — the reverse of most GKE modules.** This module declares **no**
`liveness_probe` variable. `karakeep.tf` maps `liveness_probe = var.health_check_config` and
`startup_probe = var.startup_probe_config` into the Karakeep configuration, and the foundation
reads its probes from that configuration. So on Karakeep:

- **`health_check_config` is live.** It drives kubelet's liveness *and* readiness probes and,
  because the foundation mirrors it into the Gateway's `HealthCheckPolicy`, the load-balancer
  health check too — which needs a literal **200**. It defaults to `/api/health`.
- **`startup_probe_config` is live** and defaults to `/`. Karakeep answers `/` with a **307** to
  `/signin`; kubelet accepts any 2xx or 3xx, so the startup probe passes. Only the Gateway check
  needs a literal 200, and that one follows `health_check_config`.

Pointing `health_check_config` back at `/` is exactly the failure an earlier test found and fixed: the
pod stays `1/1 Running` with 0 restarts while the Gateway serves 503 indefinitely.

#### Step 1 — Configure

```hcl
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"   # must return a literal 200
  initial_delay_seconds = 30
  timeout_seconds       = 10
  period_seconds        = 20              # visible change (default 30)
  failure_threshold     = 4
}
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"             # 307 is fine for kubelet
  initial_delay_seconds = 30
  timeout_seconds       = 10
  period_seconds        = 10
  failure_threshold     = 36              # up to ~6 minutes for a slow first start
}
uptime_check_config = {
  enabled        = true
  path           = "/api/health"          # a literal 200; "/" would report a redirect
  check_interval = "60s"                  # note the field name: check_interval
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

**Update**. The pod template changes (the single pod is replaced), the `HealthCheckPolicy` is
updated, and an uptime check and an alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module. The `health_check_config` → probe → `HealthCheckPolicy` wiring on Karakeep itself was observed in an earlier test (2026-09-12).

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.periodSeconds}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'
# 20  /api/health  /
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/health

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/health   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

#### Explore further

- Run the probe the way kubelet does, from inside the namespace, without following redirects:
  `POD_IP=$(kubectl get pod -n "$NS" -l app="$APP",component!=meilisearch -o jsonpath='{.items[0].status.podIP}'); incluster -s -o /dev/null -w '%{http_code}\n' "http://$POD_IP:3000/"` → `307`, and the same for `/api/health` → `200`.
- Meilisearch has no probes of its own (`startup_probe`/`liveness_probe` are `null` in
  `karakeep.tf`); `kubectl get deploy "$MEILI" -n "$NS" -o yaml | grep -i probe` shows the
  foundation's handling.

#### Watch out for

- **Edit `health_check_config`, not a `liveness_probe` you will not find on this form.** Advice
  written for other GKE modules ("`health_check_config` is inert, change `liveness_probe`") is
  inverted here.
- Point `health_check_config` only at a path that returns a literal 200. A redirect or 204 keeps
  kubelet happy while the Gateway serves 503.
- `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; the HTTP response
  through the Gateway is the signal.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped
  without an error and the default is used.

#### Revert

```hcl
health_check_config  = { enabled = true, path = "/api/health" }
startup_probe_config = { enabled = true, path = "/" }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and an extra sibling service the app reaches by an injected URL — alongside the Meilisearch service the module already adds.

**You will:** add an ordered chain of Jobs (Karakeep has none by default) · add a CronJob and run it on demand · add an `nginx` sibling and see that Meilisearch is kept.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Init Jobs. Kubernetes Jobs to run before app starts. Karakeep creates its embedded SQLite schema automatically on first boot; no initialisation jobs are required. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. (e.g., '0 2 * * *') |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services. Removing an entry that has a persistent_volume deletes that disk with its data. |

**Meilisearch is a module-supplied sibling.** `karakeep.tf` builds the list it sends to the
foundation as `concat([meilisearch], var.additional_services)`, so whatever you add is appended
and Meilisearch is always kept. The foundation names each sibling's Deployment and Service
`<SERVICE>-<name>` and, when `output_env_var_name` is set, injects its URL into Karakeep (that is
how `MEILI_ADDR` is set). A sibling you add without `output_env_var_name` gets a default variable
named after it (`NGINX_URL` below). Pick a `name` other than `meilisearch`.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # Karakeep has no default job, so nothing needs restating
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

**Update**. New Jobs, a CronJob, a Deployment + Service for `nginx`, and a rollout of Karakeep (it gains `NGINX_URL`). The apply waits ~45 s for `lab-base`. ~8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`* for Jobs and CronJobs, and on `N8N_AI` (2026-11-18 representative run) for a module-supplied sibling kept alongside user-added ones; this step was not re-run on this module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy -n "$NS"                                              # $SERVICE, $SERVICE-meilisearch, $SERVICE-nginx
podenv | grep -E "^(MEILI_ADDR|NGINX_URL)="                              # both present
incluster -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE-nginx:80"   # 200
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.

#### Watch out for

- The Karakeep configuration rebuilds each job from a fixed list of fields (name, image, command, args, env, resources, retries, mounts, dependencies, `execute_on_apply`, `script_path`); any other key is dropped. Give every job its own `image`.
- A Job cannot safely open Karakeep's SQLite files: `mount_nfs = true` would give it the share, but a second writer on `db.db` is the risk Lab 4 avoids.
- Init Jobs run alongside Karakeep; on GKE they do not hold back the Deployment.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []           # Meilisearch stays: the module adds it itself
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
enable_binary_authorization = true   # the policy stays as it is; the default lets every image run
```

`binauthz_evaluation_mode` is a hidden field this module declares but never passes to the
foundation (Appendix), so the mode is always the foundation's default, `ALWAYS_ALLOW`.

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

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations and the cluster checks images; both are set in `Services_GCP`. Then every pod in the cluster — including the Meilisearch sibling — goes through the same policy.

The CI/CD trigger builds an image from **your** repository's Dockerfile. Karakeep is deployed from a prebuilt upstream image and this module ships no Dockerfile, so the pipeline only makes sense if you maintain your own Karakeep image.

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

> **Objective:** Prove that Karakeep's SQLite files live on the NFS share and survive a pod replacement, understand why one writer is the rule, and recognise the Redis address the NFS server brings with it.

**You will:** read the mount and `DATA_DIR` · record the database files, replace the pod, compare · compare `NFS_SERVER_IP` with `REDIS_HOST` · learn what `enable_nfs = false` would really do.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod for persistent state. Required for Karakeep so the embedded SQLite database under /app/data survives pod restarts and rescheduling. |
| `nfs_mount_path` | `"/app/data"` | **No** | Filesystem path inside the container where the NFS volume is mounted. For Karakeep this must be /app/data — the writable data directory holding the SQLite database and uploads. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. The deployment ID is appended to ensure uniqueness. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

This group is already in use: the baseline mounts the share at `/app/data` and `karakeep.tf` sets
`DATA_DIR` to the same value, so the two cannot disagree. Karakeep's SQLite uses its default
`DELETE` journal mode (WAL is opt-in through `DB_WAL_MODE`, which the module never sets), which
avoids WAL's shared-memory file that a network filesystem cannot provide. What NFS still cannot
make safe is **two writers**: keep one pod (Lab 4), and the inferred `Recreate` strategy stops the
old pod before the new one starts.

#### Step 1 — Configure

Nothing to change for the main exercise. Read the baseline in Step 3.

#### Step 2 — Apply

None.

#### Step 3 — Verify

*Observed on Karakeep in an earlier test (2026-09-12): `DATA_DIR=/app/data`, `db.db` and `queue.db` on the `nfs4` share, both surviving a pod replacement at identical sizes.*

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'          # Recreate
kubectl exec -n "$NS" "$WL" -- sh -c 'echo $DATA_DIR; df -h /app/data; ls -l /app/data/db.db /app/data/queue.db'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -- ls -l /app/data/db.db /app/data/queue.db      # the same files, still there
```

Then sign in: your account and bookmarks are still there.

```bash
# NFS also carries a Redis address
kubectl exec -n "$NS" "$WL" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
```

Karakeep does not read `REDIS_HOST`; its queue is the SQLite `queue.db`. The variable is there
because the foundation's `enable_redis` defaults to `true` and this module does not pass its own
`enable_redis` on (Appendix).

#### Explore further

- Change `nfs_mount_path` on a **throwaway** deployment (for example `/srv/karakeep`): the mount and
  `DATA_DIR` move together, and Karakeep starts empty on the new path — the old files stay on the
  share under the old path. *Code only.*

#### Watch out for

- **Never set `enable_nfs = false` on its own.** `DATA_DIR` stays `/app/data`, which is then the
  pod's ephemeral disk: the apply is green, Karakeep starts empty, and everything written is lost
  at the next restart. The only supported alternative is the per-pod disk at the same path
  (Lab 7). With NFS off, the plan still passes only because Services_GCP's NFS server is
  discoverable for the foundation's Redis default.
- `nfs_mount_path` is flagged update-safe, but changing it moves Karakeep to an empty directory.
- `job_active_deadline_seconds` (a hidden field) is declared on this module but not passed on.

#### Revert

Nothing to revert unless you changed `nfs_mount_path`; set it back to `"/app/data"`.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, prove a write reaches the bucket, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage bucket configurations. Karakeep does not require extra buckets; leave as default. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse Volumes. Mounts GCS buckets via CSI. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the Cloud KMS encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from Artifact Registry. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

Karakeep itself writes nothing to a bucket — its data is on NFS (Lab 13), and the Karakeep
configuration declares no bucket of its own. This lab shows the mechanism at a side path.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"              # NOT /app/data
  readonly   = false
  # mount_options REPLACES the defaults, so restate them. Add uid=/gid= matching
  # the Karakeep process (kubectl exec ... -- id) if it is not root.
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "file-mode=0664", "dir-mode=0775"]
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

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -- sh -c 'id; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves it.

#### Explore further

- If the write fails with `Permission denied`, the process is not root: add `uid=`/`gid=` for the
  user `id` printed. The GKE Fuse driver does not default to a writable owner for non-root users.
- Note the backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless of `storage_buckets`.

#### Watch out for

- **Never mount a bucket at `/app/data`.** Karakeep's SQLite files would then be on GCS Fuse,
  which provides none of the locking SQLite needs.
- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**.
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand Karakeep's "no database" configuration, and see that the database settings are accepted and do nothing.

**You will:** confirm there is no Cloud SQL database, user or proxy · see which fields in this group do nothing on Karakeep.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine to provision. Karakeep uses an embedded SQLite database and requires no Cloud SQL — leave as NONE. |
| `application_database_name` | `"karakeep"` | Yes | Name of the database to create within the Cloud SQL instance. Unused — Karakeep uses embedded SQLite. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"karakeep"` | Yes | Username of the database user created for the application. Unused — Karakeep uses embedded SQLite. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database. (e.g., ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Not applicable to Karakeep (no external database). |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins. Not applicable to Karakeep (no external database). |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of the database user password. |
| `rotation_propagation_delay_sec` | `90` | Yes | Time in seconds to wait after a new database password is written to Secret Manager before restarting GKE pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** Karakeep stores everything in SQLite on the NFS share; `database_type`
defaults to `"NONE"` and its form options offer nothing else. The foundation therefore finds no
Cloud SQL instance and creates no database, user, password secret, proxy sidecar or database job.
Every other field in this group is passed on and read only when a database exists.
`application_database_name` and `application_database_user` also reach the Karakeep
configuration, which ignores them (it sets empty database names of its own).

#### Step 1 — Configure

```hcl
enable_auto_password_rotation = true     # accepted; nothing to rotate
```

#### Step 2 — Apply

**Update**. The apply succeeds and nothing is created. ~3 minutes.

#### Step 3 — Verify

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[*].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"   # none
```

The no-rotation result is read from the code (`App_Common/modules/app_secrets/rotation.tf`, which
also requires a database) — *code only*.

#### Watch out for

- A green apply here means nothing was done, not that rotation is running.
- `enable_cloudsql_volume = true` (Group 4) is refused at plan time while `database_type = "NONE"`.
- Do not change `database_password_length` expecting an effect; there is no password.

#### Revert

```hcl
enable_auto_password_rotation = false
```

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see how the foundation backs up Karakeep's data on the NFS share without a database, and how to take a copy of your own.

**You will:** confirm the `files-export` CronJob · read what the import fields do here · copy Karakeep's data directory to the backups bucket.
**Time:** 15 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to import. |
| `backup_format` | `"sql"` | Yes | Backup file format. (e.g., 'sql', 'tar', 'gz', 'auto') |

Karakeep has no Cloud SQL database, so no `db-export` CronJob is created. A site without one gets
the CronJob `$SERVICE-files-export` instead, on `backup_schedule` (Group 7): its pod mounts
Karakeep's folder on the shared disk read-only and writes `backups/backup-<time>.tar.gz` to
`gcs-$SERVICE-backups` while Karakeep runs. The archive holds every file of the folder
(`nfs_files/`) as it was read, and for every SQLite database (`db.db`, `queue.db`) a copy that was
opened and checked (`sqlite_copies/`); a copy that is not sound fails the backup.
`backup_retention_days` (Group 7) is applied by that job: after a new archive is complete it
removes its own archives older than the value and keeps the newest three. It is not a bucket
lifecycle rule.

`enable_backup_import = true` restores such an archive, and only into a **new** site: deploy it
with `deploy_application = false`, copy the archive into its backups bucket, then set
`deploy_application = true`, `enable_backup_import = true` and
`backup_file = "backups/backup-<time>.tar.gz"`. The pod gets a first step `files-import` that runs
before Karakeep, never unpacks over files and does its work once. `backup_source` must stay
`"gcs"`. *Read from the foundation's code (`App_GKE/files_backup.tf`); not run on this module.*

#### Step 1 — Configure

Nothing to change. Leave `enable_backup_import = false`: on a running site the restore step stops
with an error, because the folder already holds files, and the pod does not start.

#### Step 2 — Apply

None.

#### Step 3 — Verify

*Read from the foundation's code; this step was not run on this module.*

```bash
kubectl get cronjobs,jobs -n "$NS"                          # …-files-export; no …-db-export, no …-db-import
gcloud storage ls "gs://gcs-$SERVICE-backups/"               # the bucket exists
```

**A copy of your own.** Everything — `db.db`, `queue.db` and the asset folders — is under
`/app/data`. Apart from the scheduled backup, you can stop Karakeep, copy the directory out, and
start it again:

```bash
kubectl scale "$WL" -n "$NS" --replicas=0
# copy from a throwaway pod that mounts the same share (server and path from Task 2, step 5)
kubectl scale "$WL" -n "$NS" --replicas=1
```

Karakeep also offers a bookmark export in its own settings. *Code only — neither was exercised
for this guide.*

#### Watch out for

- A copy you take by hand while Karakeep is running may catch SQLite mid-write; stop it first.
  The scheduled backup archives a checked copy of each SQLite database instead.
- The backups bucket is deleted with the deployment; keep important copies elsewhere.
- Scaling by hand is overwritten by the next **Update**, which sets one replica again.

#### Revert

Nothing to revert.

---

### Lab 19 — Access & Networking (Group 19)


> **Objective:** Read back the Gateway API global load balancer Karakeep is published through by default — with its zero-config `nip.io` certificate — then add your own domain, and control its static IP.

**You will:** read the Gateway, certificate and health check the baseline already has · see the health check mirror `health_check_config` · confirm `NEXTAUTH_URL` follows the public URL · learn what a domain change and a static-IP rename do.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress resource to route traffic using the hostnames specified in application_domains. |
| `application_domains` | `[]` | **No** | Custom domain names to associate with the application Ingress. Only used when enable_custom_domain is true. (e.g., ['analytics.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisions a global static external IP address for the load balancer. Recommended for production deployments. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to automatically generate. |

#### Step 1 — Configure

The baseline already runs with these values — start with Step 3 to read them back:

```hcl
enable_custom_domain = true      # Gateway + managed certificate (the default)
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true      # the default
```

To use your own domain instead, set `application_domains = ["app.example.com"]` and, after the apply, create an `A` record for it pointing at the Gateway IP.

#### Step 2 — Apply

Nothing to apply for the read-back. With your own domain: **Update**; a certificate for the domain is added and stays `PROVISIONING` until DNS points at the Gateway IP. ~10 minutes, then up to an hour for the certificate. The baseline's objects are a global IP `$SERVICE-gateway-ip`, a Gateway `$PREFIX-gateway`, an HTTPRoute `$PREFIX-route`, a `HealthCheckPolicy`, a `GCPBackendPolicy`, and Certificate Manager objects `$SERVICE-cert-nipio` / `$SERVICE-cert-map`.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; the Gateway serving Karakeep (503 → 200 after the probe fix) was observed in an earlier test (2026-09-12).

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors health_check_config (the live probe variable on this module)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s "https://$HOST/api/health"; echo                                      # {"status":"ok",...}
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"     # 307 .../signin
podenv | grep -E "^(GKE_SERVICE_URL|NEXTAUTH_URL)="                          # both https://<a-b-c-d>.nip.io
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- With the Gateway active, add `uptime_check_config = { enabled = true, path = "/api/health" }` (Lab 10): the check probes `https://<a-b-c-d>.nip.io/api/health`.
- With your own domain, `NEXTAUTH_URL` becomes `https://<your-domain>` after the pod restarts; sign-in redirects then use that host. Karakeep functions without a correct value, but sign-out redirects may point at the wrong address.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.

#### Watch out for

- Switching the Gateway on or off changes the public address: on, the regional LB IP is released; off, a new regional IP is reserved. Update DNS records and bookmarks accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Remove any DNS record you created. (If you had switched the Gateway off, switching it back on creates a new global IP and `nip.io` host — re-run Task 1, step 4.)

---

### Lab 21 — Cloud Armor & CDN (Group 21)


> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor on the Gateway the baseline already has · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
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

**Update** (warning: `enable_cloud_armor` is not update-safe). The policy is created and attached to the Gateway's backend. ~10 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; a Cloud Armor policy was also created on Karakeep in the 2026-08-12 GKE record.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/api/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/api/health?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/api/health?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. A remaining external L4 IP on the Service (Lab 19 *Explore further*) is not protected.
- A CDN setting you add out-of-band is managed by GKE's Gateway controller, which may reset it when it reconciles the backend — re-check `enableCDN` after later updates.
- Karakeep is a signed-in app with per-user pages; caching its responses at the edge is rarely what you want.
- The WAF inspects bookmark URLs you submit; a saved link whose query string looks like SQL or script can be refused with 403. *Not tested.*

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

*Verified on `App_GKE`*, which calls the same Foundation code; group 22 also passed on Karakeep in the 2026-08-12 GKE record.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"    # a pod start reads the synced secrets; or wait a few minutes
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

1. **Inspect the workloads** — Karakeep and its Meilisearch sibling:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Do not scale Karakeep out.** `max_instance_count` must stay 1 (Lab 4): every pod would write
   the same SQLite files on the NFS share. On GKE the foundation always keeps at least one pod, so
   there is no scale-to-zero; to free cluster capacity on a lab project, delete the deployment when
   you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the
   deployment details page; the image is pulled and mirrored (no build) and the pod is replaced
   with **Recreate**, so expect a short gap. Set the exact tag of the Karakeep release you want;
   `latest` maps to the tested release `0.36.0` (Lab 3).

4. **Restart pods** to pick up rotated secrets or a new image under the same tag:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}"
   kubectl get jobs,cronjobs -n "$NS"                       # …-files-export, and the jobs you added (Lab 11)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **There is no database to inspect.** Karakeep's state is the SQLite files under `/app/data` on
   the NFS share; protect it as in Lab 17.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — Karakeep and Meilisearch log independently:

   ```bash
   kubectl logs -n "$NS" "$WL" --tail=50                    # Karakeep (web and background workers)
   kubectl logs -n "$NS" deploy/"$MEILI" --tail=50          # Meilisearch
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod — check the Meilisearch workload as well as Karakeep: a struggling search sidecar does not show on Karakeep's own panels.

3. **Load-balancer view** — **Network services → Load balancing** shows request rate, latency and backend health of the Gateway, and Cloud Armor decisions appear in the load balancer's request logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques, plus the failure modes recorded for this module.

- **Gateway returns 503 while the pod is `1/1 Running` with 0 restarts.** This is the defect an earlier test fixed: the Gateway health check needs a literal `200`, and Karakeep answers `/` with a
  `307`. Check what the check uses —
  `kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}'`
  — and that `health_check_config.path` is `/api/health` (Lab 10). Otherwise wait 5–15 minutes
  after `PROGRAMMED` and up to an hour for the certificate. `gcloud compute backend-services get-health`
  showing `EMPTY` is uninformative; trust the HTTP response through the Gateway.
- **The apply succeeded but there is no workload (no namespace, no pods).** The module discovers the cluster and reads its status by impersonating `resource_creator_identity`; if that impersonation is denied, the plan now **fails** with *"Cluster '…' was discovered … but its status could not be read"* and the exact `gcloud … --impersonate-service-account` command to reproduce it. Fix the impersonation grant, or (outside the platform) use the caller identity.
- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> --previous
  ```

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). A pod stuck `ContainerCreating` with an NFS mount error means the Services_GCP NFS server is not running yet.
- **Your account and bookmarks vanished after a restart, and only the first administrator with the
  generated password can sign in.** Check where
  `DATA_DIR` points and what is mounted there:
  `kubectl exec -n "$NS" "$WL" -- sh -c 'echo $DATA_DIR; df -h $DATA_DIR'`. If it is not an `nfs4`
  filesystem (and not the Lab 7 disk), Karakeep is writing to the pod's ephemeral disk —
  typically after `enable_nfs = false` (Lab 13). The old data is still on the share.
- **SQLite errors (`database is locked`, `malformed`) in the logs:** confirm only one Karakeep pod
  exists (`kubectl get pods -n "$NS" -l app="$APP"`) and the strategy is `Recreate`.
- **The app loads but search finds nothing.** Check the Meilisearch pod and `MEILI_ADDR`
  (Task 2, steps 2 and 4). Meilisearch keeps its index on its **own ephemeral disk** (it has no
  volume), so after its pod restarts the index is empty while Karakeep's bookmarks are intact.
  Karakeep's admin settings offer a re-index of all bookmarks. *Not exercised for this guide.*
- **`MEILI_MASTER_KEY` looks empty in the pod spec:** expected — it is a `secretKeyRef`, so
  `.value` is empty in a jsonpath. Read `valueFrom` before concluding a secret is missing.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps).
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `enable_redis` (not passed on), `cloud_armor_policy_name`, the database fields, the registry retention settings (inert on a foundation), and misspelt object keys (dropped silently).
- **StatefulSet update fails with "Missing Resource Identity After Update"** (only after Lab 7): a provider bug. Run **Update** again unchanged.
- **Image mirror failed:** review **Cloud Build → History**; the workload keeps its previous image.
- **403 / permission errors from the app:** the pod runs as the Kubernetes SA bound by Workload Identity to `gke-sa-<PREFIX>`; each secret the app reads must grant that SA `secretAccessor` (the module does this for secrets it knows about — check with `gcloud secrets get-iam-policy`).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Karakeep and Meilisearch
workloads and the namespace, the two Secret Manager secrets, GCS buckets, Kubernetes Jobs, the
Gateway and static IP, the Cloud Armor policy, and monitoring objects. Resources owned by
**Services_GCP** (the VPC, GKE cluster, NFS server, registry) are managed separately and are not
removed here. Karakeep's own directory on the share (`/share/<SERVICE>`, holding `db.db`,
`queue.db` and the assets) goes with the deployment, so **export anything you want to keep first**
(Lab 17).

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | The PersistentVolumeClaim (and its disk) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete it, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Job `lab-cron-manual` | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 19 | DNS `A` records for your own domain | Delete them at your DNS provider |
| Lab 5 | OAuth client and consent screen | **APIs & Services → Credentials** |
| Lab 21 | CDN enabled out-of-band | Removed with the backend service when the Gateway is deleted |
| Lab 12 | Binary Authorization attestor, note and signing key; project policy | Shared with other apps — leave unless the project is yours alone |

After deletion, confirm:

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}"     # empty
```

A static IP or VPC address can take 20–30 minutes to be released after its load balancer is deleted; if a delete fails on an address still in use, wait and retry.

---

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
| `enable_redis` | `true` | Yes | Injects `REDIS_HOST`, `REDIS_PORT` and (without a password) `REDIS_URL`. Requires a host: `redis_host`, or NFS (plan-time check). Set `false` for apps that do not use Redis. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `redis_host` | `""` | Yes | Redis host; empty = the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM). |
| `redis_port` | `"6379"` | Yes | Port; validated as a number at plan time. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see without touching resource names, and set Karakeep to an exact release of your choice |
| Lab 4 — Runtime & Scaling | Size the Karakeep pod, see why it must stay at exactly one replica, and learn which runtime settings take effect only at creation |
| Lab 5 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 6 — GKE Backend & Cluster | Pass Karakeep its own settings and secrets, tune shutdown and rollout timing, and isolate the namespace with a NetworkPolicy |
| Lab 7 — StatefulSet / PVC | Move Karakeep's data from the NFS share to a per-pod disk on a throwaway deployment, and see why both paths must change together |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota that still admits the Meilisearch pod and a rollout |
| Lab 9 — Reliability | See why a single-replica Karakeep gets no PodDisruptionBudget, what the spread settings add, and why custom SQL has nothing to run against |
| Lab 10 — Observability | Tune the probes through `health_check_config` — the live variable on this module — and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered Jobs, a CronJob and an extra sibling service next to the built-in Meilisearch |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Prove Karakeep's SQLite files live on the NFS share and survive a pod replacement, and see why NFS also carries a Redis address Karakeep never reads |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, prove a write reaches the bucket, and encrypt it with CMEK |
| Lab 16 — Database Backend | Understand Karakeep's "no database" configuration, and see that the database settings are accepted and do nothing |
| Lab 17 — Backup & Maintenance | See why the database backup and import have nothing to act on, and how to protect Karakeep's NFS data instead |
| Lab 19 — Access & Networking | Read back the Gateway load balancer Karakeep is published through by default, its `nip.io` certificate and health check, and add your own domain |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
