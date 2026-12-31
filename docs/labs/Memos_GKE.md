---
title: "Memos on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Memos on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Memos on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Memos_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–60 minutes, most of it waiting for the first
deploy and the `nip.io` certificate; each feature lab 10–40 minutes; every lab end to end about
8–9 hours.

Memos is an open-source, self-hosted, markdown-native note-taking service — a single Go binary
with a web front end. The **Memos on GKE Autopilot** module runs it as a Kubernetes Deployment on
the shared GKE Autopilot cluster, listening on port 5230, with a Cloud SQL Auth Proxy sidecar to
Cloud SQL for PostgreSQL and a Gateway API load balancer with a Google-managed `nip.io`
certificate in front. It is a thin wrapper: the Memos-specific pieces come from the shared Memos
application configuration — a custom image built from `ghcr.io/usememos/memos` (the tag comes from
`application_version`; `latest` is mapped to the pinned release `0.28.0`) that adds an entrypoint
which assembles Memos's single `MEMOS_DSN` connection string from the platform's `DB_*` variables
(URL-encoding the password; on GKE the host is the proxy on `127.0.0.1`, so `sslmode=disable`)
and then hands over to the image's own entrypoint; and the `db-init` and `create-admin` jobs that
create the database role and database, and then the first administrator. Memos creates its own schema
at start-up. The one Memos-specific secret is the **generated first password of the user `admin`**, so
no visitor can claim the site. Everything else — networking, secrets, jobs, backups,
security and monitoring — comes from the App_GKE foundation.

Memos keeps notes in PostgreSQL, but **uploaded attachments are files** under `/var/opt/memos`,
not rows in the database. The module therefore mounts the shared NFS share there
(`enable_nfs = true`, `nfs_mount_path = "/var/opt/memos"`), and because NFS is mounted the
foundation updates the Deployment with the `Recreate` strategy. It creates no application bucket,
and Redis is off.

This lab is about operating the **GKE module and the Google Cloud platform**, not Memos's
note-taking features. It is many labs in one: everyone deploys and verifies a baseline, then you
pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as the administrator and creating an attachment. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). This module groups some settings differently from other GKE modules:
  IAP is Group 5, environment variables share Group 6 with the cluster settings, the backup
  schedule sits in Group 7, and custom SQL scripts sit in Group 9. There are no Groups 18 or 20.
  After the baseline the labs are independent of each other and can be run in any order. Each
  states its objective, time, cost and prerequisites, then walks you through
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
| Task 1 | 1 | Deploy Memos with defaults, reach it over HTTPS, sign in as the administrator, create an attachment, and find every resource it created | 40–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Pin `application_version` instead of `latest`, set the dashboard name, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Require Google sign-in in front of Memos with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Inject plain and secret environment variables, isolate the Memos namespace with a NetworkPolicy, and tune shutdown and rollout timing | 30 min | No | None (you create one secret) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the workload to a StatefulSet with a per-pod persistent disk, **prove** persistence with a write–restart–read, and see where the backup schedule lives | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Keep Memos available during node upgrades with a PodDisruptionBudget, spread replicas across zones, and run your own SQL scripts from a bucket | 20 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune Memos's HTTP probes on `/` (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | See where Memos keeps uploaded attachments and prove one survives a pod replacement on the NFS share | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See which Redis variables the module would inject (Memos reads none of them) and that `redis_auth` is not passed on | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Find Memos's database identity, see which database settings are inert, and run an automatic password rotation end to end | 40 min | Small (rotation job and trigger) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see what a backup contains and what a restore needs | 25 min | Small (backup bucket) | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the Gateway API load balancer Memos already runs behind, move it to your own domain, and control its static IP | 30 min | Already in the baseline | Own domain optional (DNS record) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Memos from the RAD platform, reach it over HTTPS, sign in as its administrator,
  and locate every resource it provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed Kubernetes object, job, bucket, secret or policy back.
- Prove that an uploaded attachment survives a pod replacement, and explain why.
- Recognise the settings this module shows but does not use, and the ones that apply only when
  the workload is created.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL, the NFS server, Artifact
  Registry, and shared service accounts this module depends on). You do not need
  to deploy this yourself first — the platform automatically detects whether it
  already exists in the target project and provisions it before this module if
  not (see Task 1).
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
export APP="memos"              # application_name (Group 3) — change if you chose another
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
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` and `DB_SECRET` are empty until the first deploy has finished; re-run
the block after Task 1. Task 1 adds `HOST` and `URL` (the public HTTPS address). Several labs
below were written for the foundation's generic form and refer to `LB_IP`; on this module the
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

What the defaults give you: one Memos pod (1 vCPU / 512 MiB) — `min_instance_count = 0` is
floored to one replica by the foundation, and `max_instance_count = 1` caps it there; a
Deployment with the `Recreate` strategy (inferred because NFS is mounted); a Cloud SQL Auth Proxy
sidecar, so Memos reaches PostgreSQL on `127.0.0.1`; the NFS share mounted at `/var/opt/memos`;
HTTP startup and liveness probes on `/`; a Gateway with a reserved global IP, a Google-managed
certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); a
PostgreSQL database and user named after the service; the database-password secret in Secret
Manager; the foundation's `gcs-<service>-backups` bucket; a nightly database-export CronJob; and
no application bucket. Redis is off.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Memos (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the Memos
   image with Cloud Build, creates the database-password and administrator-password secrets, the namespace and the Kubernetes
   Secrets synced from Secret Manager, and runs the one-shot jobs: the foundation's `db-create`,
   then Memos's `db-init` and `create-admin` (which has Memos create its schema, then creates the
   user `admin`). Finally it creates the Deployment and the Gateway. A first deploy takes roughly **20–35 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites** so
   `NS`, `SERVICE`, `PREFIX` and `DB_SECRET` are populated, then list what is in the namespace
   and find the public address:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Memos Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 5) or Cloud Armor (Lab 21). A fresh Gateway can return `404`/`502` or refuse TLS for
   5–15 minutes after it reports `PROGRAMMED`, and the `nip.io` certificate typically takes
   10–60 minutes to become `ACTIVE`; wait before diagnosing anything.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

`region` is **not update-safe**: the module's regional resources (the static addresses, the
backup bucket, jobs that run as Cloud Run jobs) are created in that region, so changing it on a
running deployment re-creates them rather than moving them. Choose it once, at first deploy.
(The 2026-09-10 baseline did not exercise a region change.)

## Task 2 — Access & verify the baseline [Manual]

1. Confirm Memos is up through the Gateway:

   ```bash
   kubectl get pods -n "$NS" -l app="$APP"                   # 2/2 Running (memos + cloud-sql-proxy), 0 restarts
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$URL/"   # expect 200 and a non-zero size
   ```

   `/` is the probe path, and the Gateway's health check needs a literal 200 (Lab 10); the
   2026-09-10 record measured exactly that, with the backend `HEALTHY`.

2. Check what the start-up wiring gave Memos. `MEMOS_DSN` is not in the pod spec — the entrypoint
   builds it at start-up and prints a banner without the password:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -A4 "Starting Memos"
   # DB host : 127.0.0.1:5432 / DB name : <tenant-prefixed> / DB user : <tenant-prefixed> / Port : 5230
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST $DB_NAME $DB_USER"'
   ```

   `DB_NAME` and `DB_USER` are the names the foundation created from the service name, not
   `memos`.

3. Check the probe path at the pod, the way kubelet calls it (the image is Alpine-based, so
   BusyBox `wget` is present):

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- wget -S -O /dev/null http://127.0.0.1:5230/ 2>&1 | grep HTTP/
   # HTTP/1.1 200 OK
   kubectl exec -n "$NS" "$WL" -c "$APP" -- wget -q -O - http://127.0.0.1:5230/healthz; echo
   # Service ready.   (Memos's purpose-built health endpoint; the module probes / instead)
   ```

4. **Sign in as the administrator.** The deployment's **Outputs** show `admin_password_secret`, the
   name of the Secret Manager secret that holds the first password of the user `admin`:

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Open `$URL` in a browser and sign in as `admin` with that password. You can then change the
   password in Memos. Visitors can still create ordinary accounts: consider turning off public
   sign-up in Memos's own settings if nobody else should register.

5. Write a note, and attach a small file to a second one — Lab 13 uses it to prove attachments
   survive a pod replacement. Then see where the file landed and what else the baseline created:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /var/opt/memos          # an NFS filesystem
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -la /var/opt/memos/assets   # your attachment
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # gcs-<service>-backups
   kubectl get jobs,cronjobs -n "$NS"
   ```

   The 2026-09-10 record also found that this Memos version's API is Connect-RPC
   (`/memos.api.v1.<Service>/<Method>`, authenticated with a Bearer access token), not the REST
   paths in older Memos documentation — worth knowing if you script against it.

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `Memos - GKE Dashboard (…)` (named after `application_display_name`). Google sends a verification email to new notification addresses.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) to see request and CPU panels move.

#### Watch out for

- Labels must be lowercase keys/values (GCP label rules). An invalid label fails the apply on the first GCP resource that rejects it.
- `support_users` is for alerting only. Access to the app is controlled by IAP (Lab 5), not by this list.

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
| `application_name` | `"memos"` | **No** | Internal identifier for the application. (e.g., 'memos', 'memos-analytics') |
| `application_display_name` | `"Memos"` | Yes | Human-readable name for the application. (e.g., 'Memos', 'Memos Analytics') |
| `application_description` | `"Memos note-taking service on GKE"` | Yes | Brief description of the application's purpose. (e.g., 'Memos on GKE') |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image (e.g., 'latest', '0.28.0'). |

#### Step 1 — Configure

```hcl
application_display_name = "Lab Memos"                         # shows up in the dashboard title
application_description  = "Memos lab deployment"              # documentation only
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Memos"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Explore further

- **Version bump:** set `application_version` to a Memos release tag that exists upstream (check the `usememos/memos` releases). The value becomes the `MEMOS_VERSION` build argument, which picks the `ghcr.io/usememos/memos` base image; `latest` is mapped to `0.28.0`. Watch **Cloud Build → History** for a new build, then confirm the new tag: `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. The pods use `imagePullPolicy: Always` for custom images, so a rebuilt image under a reused tag is still pulled.
- `application_name` is **not** update-safe: the service, namespace, database and every derived name are built from it.

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. If the build fails the workload keeps the previous image. A tag that does not exist upstream fails the build at `FROM`.
- Memos migrates its schema forward on start; moving to an **older** release against a database a newer one has migrated is not supported by Memos. Take an export first (Lab 17).
- The baseline uses the **Recreate** strategy (NFS is mounted), so a version rollout has a brief outage while the old pod stops before the new one starts.

#### Revert

```hcl
application_display_name = "Memos"
application_description  = "Memos note-taking service on GKE"
application_version      = "latest"     # only if you bumped it; triggers another build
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
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'custom' (default) to build a wrapper image via Cloud Build, or 'prebuilt' to deploy the official Memos image directly. |
| `min_instance_count` | `0` | Yes | Minimum number of pod replicas. Sets the HPA minReplicas field. (e.g., 1, 2) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed. Sets the HPA maxReplicas field. (e.g., 10, 20) |
| `container_image` | `""` | Yes | Image URI deployed to GKE. (e.g., 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `5230` | Yes | TCP port that the application listens on inside the container. Memos defaults to 5230. |
| `container_resources` | see `variables.tf` | Yes | CPU/Mem limits for the Memos container. Example: &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds the load balancer waits for a backend pod response. Valid range: 0–3600. (e.g., 300) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Dockerfile/Context for custom builds. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. Recommended to avoid registry rate limits. |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod for secure Unix socket connections to Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |
| `workload_type` | `"Deployment"` | **No** | Kubernetes workload controller type. Use 'Deployment' for stateless workloads (default for Memos). |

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
- **Prebuilt image:** `container_image_source = "prebuilt"` with an empty `container_image` fails the plan — try it to see the message. A real prebuilt image must listen on `container_port` and answer the probe path, or the rollout never becomes Ready.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `max_instance_count` × the DB connections per pod must stay under Cloud SQL's `max_connections`.

#### Module-specific notes

- `min_instance_count = 0` does **not** mean zero pods on GKE: the foundation floors the replica
  count and the HPA minimum at 1 (the 2026-09-10 record checked this). To stop paying for the pod,
  delete the deployment (Task 6).
- `workload_type = "Deployment"` is the default. `"StatefulSet"` is what Lab 7 switches to for a
  per-pod disk; it is not update-safe because the Deployment is destroyed and a StatefulSet
  created in its place.
- `container_image_source = "custom"` (the default) builds the Memos image with this module's
  entrypoint, which is the only thing that turns the platform's `DB_*` variables into Memos's
  `MEMOS_DSN`. `"prebuilt"` deploys `container_image` **without** that entrypoint, so Memos is
  given no connection string for the database the module created — keep `custom`.
- `container_build_config` is **layered over** the Memos build settings: any non-empty field you
  set replaces the Memos value, `build_args` you add are merged in (the foundation then adds
  `APP_VERSION` last), and `enabled` cannot be turned off because the Memos configuration requires
  its own build. The default changes nothing; a `MEMOS_VERSION` build argument here would override
  the version `application_version` chose.
- `container_port` must stay `5230`: the entrypoint starts Memos on 5230 (`MEMOS_PORT`) whatever
  this field says, so another value points the probes and the Service at a port nothing listens on.
- `enable_cloudsql_volume = true` (the default) adds the proxy sidecar, and the entrypoint then
  uses a loopback DSN with `sslmode=disable`. With `false` there is no sidecar, `DB_HOST` is the
  instance's private IP, and the entrypoint switches to `sslmode=require`; that path was not
  exercised on this module.

#### Revert

```hcl
min_instance_count = 0
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }   # the module default
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

The HPA scales back to one pod.

---

### Lab 5 — Identity-Aware Proxy (Group 5)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (it is, by default: `enable_custom_domain = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access Memos. |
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
enable_custom_domain    = true                       # the default: Gateway with HTTPS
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

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Memos's own sign-in page — IAP is an extra gate, Memos accounts still apply. A user not on the list sees an IAP access-denied page.

#### Explore further

- IAP is a good fit for Memos's open sign-up: with it on, only the people on the allowlist can reach the sign-up page and create an ordinary account.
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

> **Objective:** inject plain and secret environment variables into the Memos pod, isolate the Memos namespace with a NetworkPolicy, and tune shutdown and rollout timing, while keeping the Gateway path working.

**You will:** add a plain variable and a Secret Manager secret and watch a credential-looking value move into a Kubernetes Secret; enable network segmentation and prove Memos still reaches Cloud SQL and the Gateway path still works; tune grace period and rollout timeout.
**Time:** 30 min · **Cost:** none · **Prerequisites / external setup:** none (you create one secret). Multi-Cluster Services needs a registered fleet and service mesh needs Cloud Service Mesh — both optional and not used here.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the pod at runtime. Use for non-sensitive Memos configuration (e.g., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. Valid range: 0–300. (e.g., 30) |
| `gke_cluster_name` | `""` | **No** | Name of the target GKE Autopilot cluster. Leave empty to auto-discover a Services_GCP-managed cluster. |
| `namespace_name` | `""` | **No** | Kubernetes namespace in which the Memos workload is deployed. Leave empty to auto-generate from application_name and tenant_id. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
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

Memos reads its own settings from `MEMOS_*` variables, but the entrypoint **sets `MEMOS_DSN`,
`MEMOS_DRIVER`, `MEMOS_MODE` and `MEMOS_PORT` itself** on every start, so values you give for
those four are overwritten. Use the variables below to see the injection mechanics; they do not
change Memos's behaviour. Create a secret first:

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  LAB_PLAIN       = "hello"          # stays a plain env var
  LAB_API_TOKEN   = "not-a-secret"   # name ends in TOKEN -> moved into a Kubernetes Secret
}
secret_environment_variables = {
  LAB_FROM_SM = "lab-gke-api-key"     # env name -> Secret Manager secret name
}
protect_sensitive_environment_variables = true   # the default
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
```

#### Step 2 — Apply

Creates one NetworkPolicy and updates the explicit-secrets Secret; the pod template changes (env
vars, grace period), so Memos restarts — with `Recreate`, a short gap. 5–10 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Environment variables: plain, moved, and synced from Secret Manager
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep LAB_
# LAB_PLAIN      hello
# LAB_API_TOKEN  <PREFIX>-explicit-secrets
# LAB_FROM_SM    <a synced Kubernetes Secret>
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$LAB_PLAIN ${#LAB_API_TOKEN} ${#LAB_FROM_SM}"'   # hello 12 16

# Network segmentation
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Memos still reaches the database through the proxy, and the Gateway path still works
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                                       # 200
kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20                              # new connections accepted
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

Sign in to Memos and open a note: that read goes through the proxy to Cloud SQL. The policy
allows traffic inside the namespace, from Google's load-balancer and health-check ranges, DNS,
the Cloud SQL instance's private IP, the NFS server and Redis.

#### Explore further

- Start a throwaway pod in another namespace and try to reach Memos directly — it should time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`.
- Set `protect_sensitive_environment_variables = false` (a bring-your-own project only — the field
  is hidden in RAD-managed projects) and see `LAB_API_TOKEN` become a plain value in the pod spec.
- Read the egress rules and note the Cloud SQL rule targets the instance's real private IP.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy` **is** passed to the foundation, although its description on the form says
  "Not referenced". Left empty it is inferred as `Recreate` because NFS is mounted.
  `"RollingUpdate"` briefly runs two Memos pods on the same NFS share and database during an
  update; override it only if you accept the overlap. Check the result with
  `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- `network_tags` changes nothing on Autopilot nodes; NFS does not depend on it.
- `secret_rotation_period` only schedules Secret Manager rotation **notifications**;
  `secret_propagation_delay` is a wait after a secret is created. Neither changes Memos.
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

```hcl
environment_variables            = {}
secret_environment_variables     = {}
enable_network_segmentation      = false
termination_grace_period_seconds = 30
deployment_timeout               = 1800
session_affinity                 = "None"
```

Delete the secret if you no longer need it: `gcloud secrets delete lab-gke-api-key --project="$PROJECT"`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Give each replica its own persistent block disk by switching the workload to a StatefulSet, and prove the data survives a pod replacement.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD PVC · add a headless Service · write a marker file, delete the pod, and read the marker back from the replacement.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk per replica (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup job. Leave empty to disable. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7, 30) |
| `stateful_pvc_enabled` | `null` | **No** | Enables PersistentVolumeClaim templates in the StatefulSet spec. Not needed for Memos (stateless). |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Only used when stateful_pvc_enabled is true. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/var/opt/memos"` | **No** | Filesystem path inside each pod container where the per-pod PVC is mounted. (e.g., '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service alongside the StatefulSet. |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created, updated, and deleted in the StatefulSet. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update Strategy for StatefulSet. 'RollingUpdate' vs 'OnDelete'. |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave fsGroup unset. |

Memos does not need this: its attachments are already on the NFS share (Lab 13) and its notes
are in PostgreSQL. The lab mounts the disk at a separate path so it can show the mechanism without
moving Memos's data. `stateful_pvc_mount_path` defaults to `/var/opt/memos` — the same path as
`nfs_mount_path` — so turning the PVC on **without** changing one of them fails the plan with
*"A container cannot mount two volumes at one path."* (and the field's description, "Not needed
for Memos (stateless)", understates that Memos's attachment files need one or the other).

#### Step 1 — Configure

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT /var/opt/memos (the NFS path) — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # any non-zero GID makes the PVC group-writable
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /var/opt/memos   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"      # 200, still serving
```

#### Explore further

- Try `stateful_pvc_mount_path = "/var/opt/memos"` (the NFS path): the plan fails — *"A container cannot mount two volumes at one path."* To put Memos's attachments on a per-pod disk instead of NFS you would set `enable_nfs = false` first; that moves existing attachments nowhere (they stay on the share), and it was not exercised on this module.
- **Backup schedule (Group 7):** `backup_schedule` and `backup_retention_days` sit in this group on the form but belong to the database export — they set the `$SERVICE-db-export` CronJob's schedule and how long it keeps its archives. Lab 17 changes and verifies them.
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- Raise `min_instance_count` to 2: a second pod `$SERVICE-1` starts only after `-0` is Ready (`OrderedReady`) and gets its **own** PVC `data-$SERVICE-1` — per-pod storage is not shared storage (use NFS, Lab 13, for that).

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- Changing `stateful_pvc_storage_class` later affects only new PVCs; existing disks keep their class with no plan diff.
- The default class is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on lab projects; scaling to zero **keeps** PVCs.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a provider bug). The change has usually landed: run **Update** again unchanged; it completes.

#### Revert

```hcl
workload_type                  = "Deployment"       # back to Deployment
stateful_pvc_enabled           = null
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/var/opt/memos"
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
```

This module exposes only the four CPU/memory fields; object-count limits (pods, services, PVCs)
are not on its form.

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Expected: `Used` shows the running pod(s) — app plus proxy sidecar — well under `Hard`.

#### Explore further

- Set `quota_memory_requests = "8"`: the plan fails on variable validation before anything changes.
- Squeeze the quota to just above current usage (e.g. `quota_cpu_requests` equal to the used value) and do a version bump or `kubectl rollout restart "$WL" -n "$NS"`. Memos uses `Recreate` (NFS), so a restart does not need surge room; set `deployment_strategy = "RollingUpdate"` (Lab 6) to see a surge pod refused (`kubectl get events -n "$NS" | grep -i quota` shows `exceeded quota`); this is why the lab sizes the quota at about twice the steady state.

#### Watch out for

- The quota counts **every** pod in the namespace, including init Jobs, the backup CronJob, and additional services (Lab 11). Size for the peak, not the steady state.
- A quota that fits exactly the running set deadlocks rolling updates.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** Keep the app serving through voluntary disruptions such as Autopilot node upgrades, spread replicas across failure domains, and run your own SQL scripts against the Memos database.

**You will:** run two replicas with a PDB that allows exactly one eviction · add topology spread constraints and see them on the pod spec · learn which PDB values block drains forever.
**Time:** 20 min (+20 min for the SQL scripts) · **Cost:** a second pod · **Prerequisites / external setup:** none for the PDB; you stage one bucket for the SQL scripts.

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

**Update**. The PDB is created (the module skips it while `max_instance_count` is 1), the pod template gains the spread constraints (a rollout), and the HPA scales to 2. ~5–10 minutes. On a StatefulSet (if you kept Lab 7) you may see the provider's "Missing Resource Identity" error — re-run **Update**.

Two Memos pods then share the NFS share and the database. Running Memos with more than one replica was not tested on this module, so keep the second pod only long enough to see the PDB, then revert.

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
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

#### Part B — Custom SQL scripts

The four `custom_sql_scripts_*` fields run every `.sql` file under a bucket prefix, sorted by
name, as a Kubernetes Job against the Memos database. Stage two scripts where `02` fails if it
runs before `01`:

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

**Update** (warning on `enable_custom_sql_scripts`). A bucket IAM grant and the scripts Job are
created. ~5 minutes.

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

Keep scripts away from Memos's own tables — Memos owns and migrates its schema on start. Scripts
must exist before the update, run in **filename** order, and must be safe to re-run (the Job is
re-created when its definition changes). Revert with `enable_custom_sql_scripts = false`; the
`lab_order_check` table stays in the database until you drop it, and remove the bucket with
`gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when the Memos pod is started, alive and ready — which on this module also drive the Gateway health check — and add synthetic and metric-based monitoring.

**You will:** set probe timings and see them on the live pod · create an uptime check against the default `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness Probe config. Memos exposes /health for health checks. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup Probe config. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime Check config. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

On this module the two probe fields are **live**: the wrapper maps `startup_probe_config` to the
startup probe and `health_check_config` to the liveness probe, and the foundation mirrors the
liveness probe into the readiness probe **and** the Gateway's `HealthCheckPolicy`. Both default to
HTTP `/`, which Memos answers with a literal 200 — what the Gateway health check needs. The
examples in the field descriptions mention `/health`; Memos has no such path (its purpose-built
endpoint is `/healthz`), so keep `/`.

#### Step 1 — Configure

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"          # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"           # a real page, not the probe path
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
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <LB_IP>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.

#### Explore further

- Change `uptime_check_config.path` to `/healthz` and compare — on GKE it reaches Memos (`Service ready.`), unlike Cloud Run, where the front end intercepts `/healthz`; but a probe-only path proves less than the real page.
- Break the liveness probe on purpose (`path = "/nope"`): kubelet restarts the container every `failure_threshold × period_seconds`, `kubectl get pods` shows restarts climbing, and because the Gateway health check follows the same path the site turns `503`. (A single-page app may answer unknown paths with its index page; read the probe result with `kubectl describe pod` rather than assuming a 404.) Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check (which needs a literal 200) once you reach Lab 19.

#### Revert

```hcl
startup_probe_config = { enabled = true, path = "/" }     # the module defaults
health_check_config  = { enabled = true, path = "/" }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (beside the default `db-init` and `create-admin`) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Init Jobs. Kubernetes Jobs to run before app starts. Memos initialises its schema automatically at startup; this list is used for the db-init job that pre-creates the database and user. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. (e.g., '0 2 * * *') |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services. Removing an entry that has a persistent_volume deletes that disk with its data. |

**What the defaults are.** The Memos configuration supplies two jobs, and Terraform waits for both
(`execute_on_apply = true`): `db-init` (`postgres:15-alpine`, running its `create-db-and-user.sh`)
creates the role and database if they are missing; `create-admin` then creates the user `admin` if
Memos has no user yet. There is no migrate job: Memos creates and migrates its schema on start. Jobs
you pass in `initialization_jobs` run alongside these; a job with the same name replaces the
built-in one.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # same name: replaces the built-in job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../Memos_Common/scripts/create-db-and-user.sh"
    secret_env_vars  = { DB_PASSWORD = "DB_PASSWORD", ROOT_PASSWORD = "ROOT_PASSWORD" }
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

A relative `script_path` resolves next to the foundation module, which is why the restated entry
starts with `../Memos_Common`; it is the same script the default uses.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,urllib.request; r=urllib.request.urlopen(os.environ['NGINX_URL']); print(r.status, r.read(60))"
# 200 b'<!DOCTYPE html>...'   (the Memos image ships python3 for its entrypoint)
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- A job named `db-init` or `create-admin` in `initialization_jobs` **replaces** the built-in one.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []      # back to the Memos default (db-init and create-admin)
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

`binauthz_evaluation_mode` is listed in the Appendix but **this wrapper does not pass it on**, so
the foundation's own default, `ALWAYS_ALLOW` (every image runs), always applies.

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

- A stricter evaluation mode (`REQUIRE_ATTESTATION`, `ALWAYS_DENY`) cannot be chosen from this module, because `binauthz_evaluation_mode` is not passed on. Tightening the project policy by hand affects every workload in the project — see *Watch out for*.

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

> **Objective:** See that the shared NFS share is mounted where Memos writes its attachments, and prove an attachment survives a pod replacement.

**You will:** read the mount from the live pod · upload an attachment, replace the pod, and fetch it back · see what moving the mount would do.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod. |
| `nfs_mount_path` | `"/var/opt/memos"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. The deployment ID is appended to ensure uniqueness. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

#### Step 1 — Configure

Nothing to change: the defaults are the configuration this lab proves.

```hcl
enable_nfs      = true                 # the default
nfs_mount_path  = "/var/opt/memos"     # Memos's data directory; attachments go to assets/ under it
nfs_volume_name = "nfs-data-volume"
```

Memos writes uploaded attachments as files under `/var/opt/memos/assets`; only their metadata row
goes to PostgreSQL. Before the 2026-09-10 fix nothing was mounted there, and an attachment fetched
200 before a pod restart and 404 after — while the note still showed it, as a broken attachment.

#### Step 2 — Apply

Nothing to apply for the defaults. Make sure Task 2, step 5 left an attachment in place.

#### Step 3 — Verify

*Verified on this module's baseline* (2026-09-10,): the
same write–replace–read was run on this GKE variant and the attachment came back with identical
bytes. The mount mechanics are also verified on `App_GKE`.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /var/opt/memos   nfs-data-volume
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /var/opt/memos        # an NFS filesystem (<nfs-ip>:/share/...)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -la /var/opt/memos/assets; md5sum /var/opt/memos/assets/* 2>/dev/null' | tee /tmp/before.txt

# Replace the pod, then read the same files back
kubectl delete pod -n "$NS" -l app="$APP"
kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'md5sum /var/opt/memos/assets/* 2>/dev/null'   # same checksums as before
```

Then open the note with the attachment in the browser and download it: it must still open. A
checksum match on the share plus a working download is the proof; "the mount exists" is not.

#### Explore further

- **Do not move the mount for real.** Setting `nfs_mount_path = "/srv/shared"` would give you a
  healthy, empty share while Memos's attachments go back to the pod's ephemeral disk — exactly the
  defect the 2026-09-10 round fixed. If you try it in a throwaway deployment, upload an attachment,
  replace the pod, and watch the download fail; then revert.
- `kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'`
  shows the NFS server's IP and an empty `REDIS_HOST`: Redis is off on this module (Lab 15), so
  the share here is load-bearing for attachments only.

#### Watch out for

- `enable_nfs = false` is not update-safe and leaves Memos writing attachments to the pod's own
  disk again; they vanish on every pod replacement.
- The share is per service (`/share/<service>`) on the Services_GCP NFS VM; it is removed when the
  deployment is deleted, attachments included. The backup (Lab 17) contains the
  files, but its bucket is deleted with the deployment too.
- The `enable_nfs` description calls it "Cloud Filestore"; the share actually comes from the
  Services_GCP NFS VM.

#### Revert

Nothing to revert unless you moved the mount; if you did, set `nfs_mount_path = "/var/opt/memos"`
and `nfs_volume_name = "nfs-data-volume"` again.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage bucket configurations. Memos does not require file storage; leave as default unless you need additional buckets. |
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
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # writable by Memos's non-root user (the image's entrypoint drops to uid 10001)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=10001", "gid=10001", "file-mode=0664", "dir-mode=0775"]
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

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves it. `kubectl exec` runs as root in this image, so it proves the path, not Memos's own permissions; the `uid`/`gid` options are what make the mount Memos's.

Memos does not use this bucket: its attachments stay on NFS (Lab 13). The mount shows the mechanism; do not point it at `/var/opt/memos`.

#### Explore further

- Remove the `uid`/`gid`/mode options: the mount is then owned by root, and a non-root process (such as Memos's uid 10001) typically gets `Permission denied` — the GKE Fuse driver does not default to a writable owner for non-root users. (On a StatefulSet with `stateful_fs_group` set, the fsGroup makes it group-writable instead — that is how it worked in testing on the reference module.)
- Upload a file from your shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) and list it from the pod after the stat cache expires (60 s).
- Note the backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless of `storage_buckets`.

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**. Its description ("Memos does not require file storage") is right only because attachments are on NFS.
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

> **Objective:** See exactly which Redis variables the module injects, and understand why Memos does not need them.

**You will:** turn Redis on and read the injected variables · change the port · confirm `redis_auth` is not passed on.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none. Memos has no Redis client, so this lab inspects the injected configuration only.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Injects `REDIS_HOST`, `REDIS_PORT` and (without a password) `REDIS_URL`. Requires a host: `redis_host`, or NFS (plan-time check). Set `false` for apps that do not use Redis. |
| `redis_host` | `""` | Yes | Redis host; empty = the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM). |
| `redis_port` | `"6379"` | Yes | Port; validated as a number at plan time. |

#### Step 1 — Configure

```hcl
enable_redis = true
redis_port   = "6380"     # a visible change in the pod env
# redis_host left empty -> the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM)
```

#### Step 2 — Apply

**Update**. The pod restarts with the new variables. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{"\n"}{end}' | grep REDIS
# REDIS_HOST  <nfs-ip>
# REDIS_PORT  6380
# REDIS_URL   redis://<nfs-ip>:6380
```

Memos reads none of them; the app behaves exactly as before.

#### Explore further

- `redis_auth` is in the Appendix but **this wrapper does not pass it on**: setting it changes
  nothing in the pod — no `REDIS_AUTH` appears and `REDIS_URL` stays.
- `enable_redis = true` with `enable_nfs = false` and no `redis_host` fails the plan, because the
  default Redis host **is** the NFS server.

#### Watch out for

- Leave `enable_redis = false` for Memos. Turning it on adds variables nothing reads.

#### Revert

```hcl
enable_redis = false
redis_port   = "6379"
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** find Memos's database identity, expose its connection under extra env-var names, see which database settings are inert, and rotate its password without breaking Memos.

**You will:** add `MYAPP_DB_*` aliases; prove `application_database_name`/`user` are inert; enable automatic rotation and run one rotation end to end.
**Time:** 40 min · **Cost:** small (a Cloud Run job and Eventarc trigger for rotation) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES"` | **No** | Cloud SQL database engine to provision. Memos requires PostgreSQL. (e.g., 'POSTGRES_15') |
| `application_database_name` | `"memos"` | Yes | Name of the database to create within the Cloud SQL instance. (e.g., 'memos') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"memos"` | Yes | Username of the database user created for the application. (e.g., 'memos') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database. (e.g., ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Not applicable to Memos (PostgreSQL only). |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins. Not applicable to Memos (PostgreSQL only). |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of the database user password. |
| `rotation_propagation_delay_sec` | `90` | Yes | Time in seconds to wait after a new database password is written to Secret Manager before restarting GKE pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

#### Step 1 — Configure

```hcl
application_database_name      = "labgkedb"          # set to prove it is inert
application_database_user      = "labgkeuser"
db_host_env_var_name           = "MYAPP_DB_HOST"     # aliases for an app expecting other names
db_user_env_var_name           = "MYAPP_DB_USER"
db_name_env_var_name           = "MYAPP_DB_NAME"
db_port_env_var_name           = "MYAPP_DB_PORT"
db_password_env_var_name       = "MYAPP_DB_PASSWORD"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

Memos reads none of the aliases — its entrypoint builds `MEMOS_DSN` from the standard `DB_*`
names — so they only show the mechanism. Memos needs no PostgreSQL extensions;
`enable_postgres_extensions` would install the ones you list through a
`$SERVICE-db-extensions` Job, and the MySQL fields do not apply.

#### Step 2 — Apply

**Update**. The pod rolls with the new env vars; the rotation job `<service>-pw-rotator`, a
dispatcher and the Eventarc trigger `<service>-pw-rot-trigger` are created. 8–15 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Aliases carry the same values as the standard names
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'for v in HOST USER NAME PORT; do echo "$v: $(printenv DB_$v) / $(printenv MYAPP_DB_$v)"; done; [ "$DB_PASSWORD" = "$MYAPP_DB_PASSWORD" ] && echo "password alias matches"'
# HOST: 127.0.0.1 / 127.0.0.1 ...

# application_database_name/user created nothing
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labgkedb   # 0

# Rotation machinery
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-pw-rotator" --format="value(metadata.name)"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~$SERVICE"
```

Now rotate the password for real, then make Memos pick it up:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "password authentication|failed to connect" || echo "no database auth errors"
```

Then sign in to Memos and open a note — that reads the database with the new password, which the
entrypoint put into `MEMOS_DSN` when the restarted pod started.

#### Explore further

- `database_type = "NONE"` with `enable_cloudsql_volume = true` fails the plan — read the error,
  but do not apply a working `NONE`: Memos is configured for PostgreSQL only, and the `db-init`
  job needs a database.

#### Watch out for

- **Restart after a rotation.** The running pod keeps the password it started with; once the old
  password is disabled, new database connections from that pod can fail until it restarts.
- **Do not change `database_password_length` on a running deployment.** It writes a new password to
  Secret Manager while the database keeps the old one, and the old secret version is destroyed —
  database connections fail until the database setup job is re-run (Task 3, step 6). Rotation is
  the supported way to change the password.
- On GKE every DB host variable, including `DB_IP` and the host alias, resolves to `127.0.0.1`
  (the proxy). On Cloud Run the same alias resolves to the instance's private IP.

#### Revert

`application_database_name = "memos"`, `application_database_user = "memos"`,
`enable_auto_password_rotation = false` (the job and trigger are deleted; the current password
stays valid), all five `db_*_env_var_name` back to `""`.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the database export, take a backup on demand, and understand what a Memos backup contains.

**You will:** move the backup CronJob schedule and retention · run an export now and find the file in the backup bucket · see what a restore needs.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none. A restore (Step 4) needs a second deployment.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_backup_import` | `false` | **No** | Runs the import Job `<SERVICE>-db-import`, restoring `backup_file` into an **empty** database. It refuses a database that already has tables. Requires a database and a `backup_file` (plan-time checks). |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to import. |
| `backup_format` | `"sql"` | Yes | Backup file format. (e.g., 'sql', 'tar', 'gz', 'auto') |

#### Step 1 — Configure

`backup_schedule` and `backup_retention_days` are Group 7 fields on this module's form (Lab 7);
they drive this lab's CronJob: its schedule and how long it keeps its archives.

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. The CronJob schedule and the backup job's retention setting are updated in place. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

**What the export contains:** `database.sql` with the Memos database (users, notes, settings and each
attachment's metadata row), and under `nfs_files/` the shared disk with the attachment files
(`/var/opt/memos/assets`, Lab 13). If you want a copy of the attachments alone:

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- tar -C /var/opt/memos -czf - assets > memos-assets.tgz
```

#### Step 4 — A restore, if you need one

A backup can only be restored into an **empty** database; on a site that already has data the import stops and changes nothing. So restore into a new deployment, and keep the old one until you have checked the result.

1. Find the newest backup file: `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Create a second deployment with **another `application_name`**, the `application_version` of the old
   site and `deploy_application = false`. This makes the empty database and the backups bucket, but does
   not start Memos.
3. Copy the file from bucket to bucket. `<NEW_SERVICE>` is the service name of the new
   deployment:
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Update the new deployment. The job `<NEW_SERVICE>-db-import` restores the backup before Memos starts:

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Sign in with an account of the **old** site, and open a note with an attachment. The old site's
   passwords apply, the administrator's too; the password in the new site's secret does not.
6. Set `enable_backup_import = false` and update once more. The restored data stays.

*These steps are read from the code; the restore was not run on Memos.*

#### Explore further

- Download the export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) and list what is inside (`tar tzf <file>`): `database.sql`, and the attachment files under `nfs_files/`.
- Try `enable_backup_import = true` with `backup_file = ""`: the plan fails.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- Delete your manual Job afterwards: `kubectl delete job lab-export-now -n "$NS"`.

#### Revert

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** understand the Gateway API load balancer Memos already runs behind, move it to your own domain if you have one, and control its static IP.

**You will:** inspect the Gateway, certificate and health check the baseline created · optionally switch to your own domain · learn what renaming the static IP does.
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

**These are Memos's defaults: the baseline already runs behind the Gateway** (Task 1, step 3), so
applying them changes nothing. Use this lab to inspect the Gateway, then either move it to your
own domain (`application_domains = ["notes.example.com"]`, then an `A` record pointing at the
Gateway IP) or, under *Explore further*, switch it off.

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
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"                    # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'          # https://<a-b-c-d>.nip.io
```

The 2026-09-10 record measured `/` at 200 with the backend `HEALTHY`. Memos builds its links from
the address the browser uses, so it needs no URL setting from the module.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` shows `ClusterIP`
  with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as
  `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. `NodePort` is not converted
  and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Switch the Gateway off** with `enable_custom_domain = false`: the Service becomes a real
  `LoadBalancer` with its own regional IP, and browsers reach Memos over plain HTTP on port 80 —
  not tested on this module.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway
  — new IP, new `nip.io` host, new certificate, and a new public URL for Memos.

#### Watch out for

- Changing the public address moves Memos's URL; bookmarks and API clients configured with the
  old address stop working.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no
  certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the
  Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Remove any DNS record you created.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor on the Gateway the baseline already runs · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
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

**Update** (warning: `enable_cloud_armor` is not update-safe). The Gateway already exists, so only the policy is created and attached. ~10 minutes.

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

The policy is detached and deleted. The Gateway stays, because `enable_custom_domain = true` is the module default.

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

curl -s "$URL/" >/dev/null             # generate a secret read on the next pod start, or wait a few minutes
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
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20    # the app's connections through the proxy
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "${SERVICE//-/_}"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Memos's own log, after the entrypoint banner
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="memos"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → Memos - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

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
- **Memos exits on start or logs database errors:** read the entrypoint banner (`kubectl logs … | grep -A4 "Starting Memos"` — `DB host` must be `127.0.0.1` on GKE), then confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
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
| Lab 6 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Manual Jobs (`lab-cron-manual`, `lab-export-now`) | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 9 | Your staged SQL bucket and the `lab_order_check` table | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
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

### Memos-specific notes

- **Day-2:** keep `enable_nfs = true` — it is what keeps uploaded attachments across pod
  replacements (Lab 13). The backup (Lab 17) holds the database and the attachment files. Decide whether public sign-up should stay on: it lets visitors create ordinary accounts.
- **The generated password does not sign in:** it is the *first* password. The
  deployment never changes an existing account, and the secret does not follow a
  password you choose in Memos.
- **Troubleshooting — broken attachment, note intact:** the file is missing from
  `/var/opt/memos/assets`; check the mount with `df -h /var/opt/memos` in the pod. This is the
  exact signature of the defect fixed on 2026-09-10.
- **Troubleshooting — Gateway 503 with a Ready pod:** the probe path no longer returns a literal 200
  (Lab 10); `/` is the safe value.
- **Troubleshooting — image build fails:** usually `application_version` names a tag that does not
  exist for `ghcr.io/usememos/memos`.
- **Teardown:** deleting the deployment removes the NFS share's directory for this service, and
  with it every attachment. Copy `/var/opt/memos/assets` out first if you need it.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose and capabilities. Used for documentation and UI display. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `75` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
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
| Lab 3 — Application Identity | Pin `application_version` instead of `latest`, set the dashboard name, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation |
| Lab 5 — Identity-Aware Proxy | Require Google sign-in in front of Memos with IAP |
| Lab 6 — GKE Backend & Cluster | Inject plain and secret environment variables, isolate the Memos namespace with a NetworkPolicy, and tune shutdown and rollout timing |
| Lab 7 — StatefulSet / PVC | Convert the workload to a StatefulSet with a per-pod persistent disk, **prove** persistence with a write–restart–read, and see where the backup schedule lives |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | Keep Memos available during node upgrades with a PodDisruptionBudget, spread replicas across zones, and run your own SQL scripts from a bucket |
| Lab 10 — Observability | Tune Memos's HTTP probes on `/` (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | See where Memos keeps uploaded attachments and prove one survives a pod replacement on the NFS share |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK |
| Lab 15 — Redis Cache | See which Redis variables the module would inject (Memos reads none of them) and that `redis_auth` is not passed on |
| Lab 16 — Database Backend | Find Memos's database identity, see which database settings are inert, and run an automatic password rotation end to end |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see what a backup contains and what a restore needs |
| Lab 19 — Access & Networking | Inspect the Gateway API load balancer Memos already runs behind, move it to your own domain, and control its static IP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
