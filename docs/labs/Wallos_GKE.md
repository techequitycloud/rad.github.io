---
title: "Wallos on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Wallos on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Wallos on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Wallos_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–60 minutes, most of it waiting for the first
deploy and the Gateway certificate; each feature lab 10–40 minutes; every lab end to end about
8–9 hours.

Wallos is a self-hosted subscription and recurring-expense tracker (PHP 8.3 behind nginx and
php-fpm, with renewal notifications and exchange-rate conversion). The **Wallos on GKE Autopilot**
module deploys the upstream prebuilt image `bellamy/wallos` — no Dockerfile and no Cloud Build
step; the image is mirrored into Artifact Registry — as a single-replica **StatefulSet** on the
shared GKE Autopilot cluster, listening on port 80, with a Gateway and a Google-managed
certificate on a `nip.io` hostname in front. It has **no Cloud SQL database**: Wallos keeps its
users, subscriptions and settings in a **SQLite** file under `/var/www/html/db`, a path the app
hardcodes. On GKE that directory is a per-pod **block persistent disk** (`stateful_pvc_enabled =
true`, 10 GiB, StorageClass `rad-hdd-rwo`), because SQLite needs the file locking a block device
gives and GCS Fuse does not. Uploaded provider logos go to a second, separate path,
`/var/www/html/images/uploads/logos`, which is always a **GCS Fuse** mount of the bucket
`gcs-<service>-uploads` (whole-file image writes need no locking). The image also runs an
in-container cron daemon for renewal notifications and exchange-rate refreshes, which is why the
module pins one replica that never scales to zero. The app-specific pieces (image, start script,
port, the two storage paths and the probes) come from the shared Wallos application configuration; it
creates one secret (the first administrator password), no initialization jobs and no Redis.
Everything else — networking, identity, security
and monitoring — comes from the App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not Wallos's own
features. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including the
  first use of the app and a check that its database is on the persistent disk. Everyone does this.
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
| Task 1 | 1 | Deploy Wallos with defaults, sign in as the administrator, and find every resource it created | 40–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the pod, see which runtime settings take effect only at creation, and see why this app stays at exactly one replica | 25 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Shape the Service, the grace period and the StatefulSet rollout, and lock the namespace down with a NetworkPolicy without breaking the app | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Inspect the StatefulSet and its persistent disk, and **prove** Wallos's SQLite database survives a pod replacement | 25 min | No (the disk is part of the baseline) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota, and see which quota values this module actually applies | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica stateful app gets no PodDisruptionBudget, and what a second replica would really do | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share next to the persistent disk, and prove Wallos never writes to it | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Find the logos bucket the module already mounts, add a second bucket without losing it, and encrypt them with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Confirm the module switches Redis off for this app, and that the remaining Redis setting changes nothing | 10 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Confirm from the running pod that Wallos has no Cloud SQL database, and which database settings reach nothing | 15 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See how the disk and the buckets are backed up without a database, and stream a copy of Wallos's SQLite file into the backup bucket yourself | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See what enabling custom SQL scripts does when there is no database to run them against | 10 min | No | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the Gateway, `nip.io` HTTPS certificate and static IP the baseline already runs behind, then move it to your own domain or switch it off | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Wallos on GKE Autopilot from the RAD platform, reach it over HTTPS through the Gateway,
  and locate every resource the module provisions — including the persistent disk that holds its
  SQLite database.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the live Kubernetes or Google Cloud object back.
- Explain why this app runs as a one-replica StatefulSet with its database on a block disk and its
  logos on a bucket, and prove the database survives a pod replacement.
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
export APP="wallos"              # application_name (Group 3) — change if you chose another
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

What the defaults give you: one Wallos pod (1 vCPU / 1 GiB limits) in a **StatefulSet** —
`stateful_pvc_enabled = true` with no `workload_type` resolves to a StatefulSet — with a 10 GiB
`rad-hdd-rwo` (HDD `pd-standard`) persistent disk mounted at `/var/www/html/db` and `fsGroup` 0;
`min_instance_count = max_instance_count = 1`; the bucket `gcs-<service>-uploads` mounted with
GCS Fuse at `/var/www/html/images/uploads/logos`; a Gateway with a reserved global IP, a
Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); and buckets `gcs-<service>-db` (created, but **not** mounted while the persistent disk is
on) and `gcs-<service>-backups` (which the foundation creates for every deployment). There is no
Cloud SQL database, no Redis and no NFS mount. The one secret is the first administrator password.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Wallos (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. If a Wallos deployment already runs on the same tenant in this project — including the Cloud Run variant, which shares the tenant's names — set `tenant_id` to something distinct and update `TENANT` in your shell variables. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then mirrors the
   prebuilt image `bellamy/wallos` into Artifact Registry (there is no Cloud Build step), creates
   the namespace, the buckets, the first administrator password secret, the StatefulSet with its persistent-disk claim and logos mount, and
   the Gateway. There are no initialization jobs. A first deploy takes roughly **25–40 minutes**.
   The baseline run's first apply exited 1 on the rollout wait while the pod was already Running
   (the NEG readiness gate against an old 600 s timeout, since raised to 1800 s); if you see that,
   click **Update** again unchanged.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources are
   > registered. The platform's create pipeline runs a second, Kubernetes-aware apply
   > automatically; expect two apply phases in the log.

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

1. **Health.** `/` is the path of the startup, liveness and readiness probes and of the Gateway
   health check, which needs a literal `200` (kubelet also accepts a redirect; the Gateway does
   not):

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"
   ```

   **What to expect is not settled for this module.** The 2026-08-12 GKE baseline recorded the L4
   Service answering **`302`** on `/`, while the Cloud Run variant's 2026-09-10 run recorded `/`
   returning **200** with the Wallos page (80,229 bytes, no PHP error in the body). No recorded run
   checked the HTTPS Gateway. If HTTPS keeps answering `503` long after the certificate is
   `ACTIVE`, the Gateway health check on `/` is the first suspect — see Lab 10 and Task 5.

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, then open
   > `http://localhost:8080/`.

2. **Check the body, not just the status.** Wallos is the app that taught this repository to
   reject a bare 200 — it once returned 200 with a PHP fatal error in the page:

   ```bash
   curl -sL "${URL}/" | grep -o '<title>[^<]*</title>'
   curl -sL "${URL}/" | grep -c -E 'Fatal error|Parse error|Uncaught|SQLSTATE' || true   # expect 0
   ```

   The Cloud Run run recorded the title *Wallos - Subscription Tracker* and zero error matches.

3. **Sign in as the administrator.** At its start, before the site is public, the container creates
   the user `admin` (e-mail `admin@example.com`) with a generated password. The deployment's
   **Outputs** show `admin_password_secret`, the name of the Secret Manager secret that holds it:

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Open `$URL` in a browser and sign in as `admin` with that password. You can then change it in
   Wallos. Then add one subscription (any name and price) so there is data to look for in Lab 7.

4. **Find the database on the persistent disk:**

   ```bash
   kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'df -h /var/www/html/db /var/www/html/images/uploads/logos; ls -la /var/www/html/db'
   ```

   Expected, read from the code: `/var/www/html/db` is its own block device (about 10G, not
   `overlay`) holding the SQLite file, and the logos path is a `fuse` filesystem. This layout was
   not read back in a recorded run of this module; Lab 7 does the full write–restart–read.

5. **What the app was told:**

   ```bash
   kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c \
     'for v in GKE_SERVICE_URL REDIS_HOST DB_HOST; do echo "$v=$(printenv $v)"; done'
   ```

   Expected: `GKE_SERVICE_URL` = your `https://<a-b-c-d>.nip.io` URL, and `REDIS_HOST` and
   `DB_HOST` empty. Wallos does not read any of them.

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

**You will:** set a display name and description and find where they surface · understand why `application_name` is fixed · see what `application_version` does on a custom build.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"wallos"` | **No** | Application name used in resource naming. Must start with a letter and contain only lowercase letters, numbers, and hyphens (1-20 characters). (e.g., "wallos") |
| `application_version` | `"latest"` | Yes | Wallos Docker image version tag. Use 'latest' for the most recent stable release, or pin to a specific version for reproducible deployments. (e.g., 'latest', 'v1.9.0') |
| `description` | see `variables.tf` | Yes | Brief description of the Wallos deployment's purpose. Populates the GKE workload description and platform documentation. (e.g., 'Subscription and recurring-expense tracker') |
| `application_display_name` | `"Wallos"` | Yes | Human-readable application name for display purposes. (e.g., "Wallos") |

#### Step 1 — Configure

```hcl
application_display_name = "Wallos (lab)"                  # shows up in the dashboard title
description              = "Lab deployment"                     # this module's own description variable
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

`description` is this module's own variable: the shared configuration passes it to the foundation as the application description. The foundation's `application_description` (Appendix) is not read by this wrapper.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Wallos (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Explore further

- **Version bump:** set `application_version` to an exact upstream tag of `bellamy/wallos` that
  you have checked exists. The image is prebuilt, so nothing is compiled: the new tag is mirrored
  into Artifact Registry and the pod is replaced. Confirm the new image with
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`.

#### Watch out for

- A tag that does not exist fails the mirror step; the workload keeps the previous image.
- The baseline is a one-replica StatefulSet, so a version rollout replaces `$POD`: the old pod stops before the new one starts and the app is briefly unavailable. The database stays on the disk.
- A newer Wallos may migrate the SQLite file on first start, and an older one may not read it back. Back up the file first (Lab 17).

#### Revert

```hcl
application_display_name = "Wallos"
description              = "<the default from variables.tf>"
application_version      = "latest"     # only if you bumped it; mirrors the image again
```

---


---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Size the Wallos pod, learn which runtime settings take effect only when the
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
| `min_instance_count` | `1` | Yes | CRITICAL: MUST stay at 1 — do not scale to zero. Wallos runs a real always-on cron daemon (8 baked-in scheduled tasks: exchange-rate refresh, renewal notifications, an email-verification poll every 2 minutes, etc.) that only executes while a pod is running. Scaling to zero silently stops every scheduled task with no error. Must be less than or equal to max_instance_count. (e.g., 1) |
| `max_instance_count` | `1` | Yes | CRITICAL: MUST stay at 1 — do not scale beyond a single replica. Wallos's SQLite database has no multi-writer support (and the StatefulSet PVC is a ReadWriteOnce single-attach volume regardless). Must be greater than or equal to min_instance_count. (e.g., 1) |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). Maximum time a request can take. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod. Wallos does not use Cloud SQL — this should remain false unless you are running a custom sidecar alongside Wallos. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the Wallos container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `container_image_source` | `"prebuilt"` | **No** | Determines how the container image is sourced. Wallos deploys bellamy/wallos, a genuine prebuilt third-party image — no Dockerfile or Cloud Build step is needed, so this defaults to 'prebuilt' and IS forwarded to the foundation module (App_GKE's own default of 'custom' would otherwise silently win and trigger a from-source build with no Dockerfile). |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Cloud SQL Auth Proxy image tag. Not applicable — Wallos has no Cloud SQL database. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to the Wallos container. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to the Wallos container. Wallos is a plain PHP 8.3 + php-fpm app with an always-running cron daemon; 1Gi comfortably covers the web workers plus the 8 baked-in scheduled tasks. (e.g., '512Mi', '1Gi') |

`cpu_limit` and `memory_limit` are this module's own variables: the shared configuration turns
them into the container's resources (the foundation's `container_resources` in the Appendix is
not read by this wrapper). `min_instance_count` and `max_instance_count` also travel through the
shared configuration. Their descriptions are accurate for this app: Wallos runs an in-container
cron daemon (renewal notifications, exchange-rate refreshes), so a pod must always exist, and its
SQLite file has a single writer, so there must never be two.

#### Step 1 — Configure

```hcl
cpu_limit       = "2000m"     # the pod is replaced with this size (see Verify)
memory_limit    = "2Gi"
timeout_seconds = 600         # Gateway backend timeout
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
  `$SERVICE-1` would get an empty `data-$SERVICE-1` — a second, empty Wallos with its own
  user `admin` and its own cron daemon — and the Service would send each visitor to either
  one. Read this; do not run it.

#### Watch out for

- `cpu_limit`, `memory_limit`, `service_annotations` and `service_labels` reach a **new**
  workload, not a running one: green apply, no diff, no change.
- `enable_cloudsql_volume = true` has nothing to connect to: there is no Cloud SQL database.
- Keep `max_instance_count = 1` (see *Explore further*).

#### Revert

```hcl
cpu_limit                       = "1000m"
memory_limit                    = "1Gi"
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
| `environment_variables` | `{}` | Yes | Static environment variables for the Wallos container as key-value pairs. (e.g., &#123; FB_LOG_LEVEL = "info" }) |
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
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_API_KEY LAB_API_TOKEN'
# -> 5 / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe lab-gke-api-key --project="$PROJECT" --format="yaml(rotation)"   # the secret you created
```

A pod that is `Running` with every container Ready is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. Verified on App_GKE. Wallos itself reads none of these variables; they demonstrate the delivery mechanism. Its own settings (currency, notifications, SMTP) are made in the app and stored in the SQLite file.

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `kubectl rollout restart` of the StatefulSet replaces `$POD`; the data on its disk is kept.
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

> **Objective:** Shape how the workload is exposed inside the cluster and how it rolls out, and
> isolate the namespace with a NetworkPolicy without cutting off what Wallos needs.

**You will:** switch session affinity and the grace period · read the StatefulSet's update strategy ·
enable network segmentation and prove the app still serves.
**Time:** 30 min · **Cost:** none · **Prerequisites / external setup:** service mesh requires Cloud
Service Mesh on the cluster and is not available in RAD-managed projects; the `prereq_*` CIDRs only
apply to an inline cluster.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. Wallos is a browser-driven web UI, so this defaults to 'LoadBalancer' for external access. Use 'ClusterIP' only for internal-only access, or 'NodePort'. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Use 'StatefulSet' (recommended for Wallos) for stable pod identity and orderly restarts, or 'Deployment' for stateless operation with GCS-backed storage. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating. Increase to allow Wallos to flush in-flight writes. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation. (e.g., false) |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment. Leave empty to auto-generate from application_name and tenant_id. (e.g., 'wallos-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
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
# one port -> 80, ClientIP
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.updateStrategy.type}{"\n"}'   # 45 and the StatefulSet strategy
kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p'

curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                     # still 200 through the Gateway
```

The NetworkPolicy allows the load-balancer and health-check ranges, client traffic on the
container port, DNS, and outbound **TCP 443 to any address**; port 80 is allowed only to the
metadata server. Verified on App_GKE (segmentation is Foundation code).

**What that means for Wallos, read from the policy rather than measured:** exchange-rate refreshes
and logo searches over `https://` keep working; email notifications to an SMTP server on 587 or
25, and any webhook on plain `http://`, are blocked. Send a test notification from Wallos's
settings after enabling segmentation to see which applies to you.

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
> prove Wallos's SQLite database survives a pod replacement.

**You will:** read the StatefulSet, its claim and the mount · do a write–restart–read with the
app's own data · learn which disk settings can and cannot change later — and the one that
silently moves the database onto object storage.
**Time:** 25 min · **Cost:** none beyond the baseline's 10 GiB disk · **Prerequisites / external
setup:** Task 2 done (an account and one subscription exist).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Enable Persistent Volume Claim for StatefulSet. RECOMMENDED (default true) for Wallos so its SQLite database gets a real block-storage filesystem instead of GCS FUSE (SQLite write-locking is unreliable on FUSE). When true without explicit workload_type, automatically resolves to 'StatefulSet'. Only the database path uses the PVC — the uploads (logos) path always uses a GCS FUSE volume regardless, since a StatefulSet PVC supports only one mount_path. (e.g., true) |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Wallos's SQLite database is small (subscriptions/settings only); the default comfortably covers it plus headroom. (e.g., '10Gi', '20Gi') |
| `stateful_pvc_mount_path` | `"/var/www/html/db"` | **No** | Filesystem path inside the Wallos container where the per-pod PVC is mounted. Must be '/var/www/html/db' — the fixed, non-relocatable directory containing Wallos's SQLite database file (wallos.db). (e.g., '/var/www/html/db') |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **No** | Kubernetes StorageClass for the StatefulSet PVCs. Defaults to 'rad-hdd-rwo' (HDD pd-standard; a class the module makes, because a disk of GKE's own 'standard' class cannot take the snapshot the backup needs) — Wallos's SQLite workload needs write-locking correctness, not SSD IOPS, and HDD draws from the much larger DISKS_TOTAL_GB quota instead of the tight SSD_TOTAL_GB quota. Use 'standard-rwo' (SSD Balanced PD) only if higher IOPS is genuinely needed. (e.g., 'rad-hdd-rwo', 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. (e.g., true) |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created and deleted. 'OrderedReady' is required for safe Wallos restarts. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Use 'RollingUpdate' for zero-downtime updates. (e.g., 'RollingUpdate' or 'OnDelete') |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context, making the PVC group-writable for whichever UID/GID the container's php-fpm/nginx processes actually run as. bellamy/wallos's exact runtime UID/GID was not confirmed during research — left unset (0) by default; if the pod hits a permission-denied writing to the database PVC on first deploy, inspect the running container (e.g. via a debug pod or `kubectl exec`) to find the actual UID/GID and set this accordingly. Set to 0 to leave fsGroup unset. (e.g., 1000) |

**These are the baseline.** `stateful_pvc_enabled = true` with `workload_type = null` resolves to
a StatefulSet, and the wrapper passes `enable_gcs_db_volume = !stateful_pvc_enabled` to the shared
configuration, so the `db` bucket's GCS Fuse mount at `/var/www/html/db` is switched off whenever
the disk is on and the two never claim that path together. The `uploads` mount is unaffected:
only one PVC path exists per StatefulSet, and it is spent on the database. `stateful_fs_group`
defaults to `0`; its description says the image's runtime UID/GID was not confirmed, and that is
still true — no recorded run read it.

#### Step 1 — Configure

Nothing to change for the main exercise. Optionally add:

```hcl
stateful_headless_service = true    # a stable DNS name per pod
```

#### Step 2 — Apply

**Update** only if you set the headless Service (~3 minutes); otherwise go straight to Verify.

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'df -h /var/www/html/db; ls -la /var/www/html/db'
kubectl get pod "$POD" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 0
kubectl exec -n "$NS" "$POD" -c "$APP" -- id                                          # who writes the file

# Persistence: checksum the database, replace the pod, read it back
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'ls -la /var/www/html/db; md5sum /var/www/html/db/*.db'
kubectl delete pod "$POD" -n "$NS"
kubectl wait --for=condition=Ready pod/"$POD" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'ls -la /var/www/html/db; md5sum /var/www/html/db/*.db'
```

Expected, read from the code: `/var/www/html/db` is a block device (`/dev/…`, about 10G, not
`overlay`); the same database file after the replacement (its checksum can change if Wallos's cron
wrote in between — then compare the app instead). The decisive check is in the browser: sign in
as `admin`, as in Task 2, and find your subscription. If the subscription
is gone, the database did not survive. This read-back was **not** done in the recorded GKE
run; the Cloud Run variant's 2026-09-10 run did the equivalent on its NFS share (a registered user
still authenticated after a new revision).

#### Explore further

- Try `stateful_pvc_mount_path = "/mnt/nfs"` together with `enable_nfs = true`: the plan fails —
  a container cannot mount two volumes at one path.
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails.
- Change `stateful_pvc_storage_class` to `"standard-rwo"` and apply: nothing happens to the
  existing disk. The class applies only to **new** claims. The module's `rad-hdd-rwo` (HDD) default
  keeps the disk off the project's tight `SSD_TOTAL_GB` quota while still being a real block
  device with real file locking.

#### Watch out for

- **Do not move `stateful_pvc_mount_path` away from `/var/www/html/db`.** The disk would mount
  where Wallos never writes, and the SQLite file would land on the pod's ephemeral layer — gone at
  the next restart, when only the user `admin` with the generated password exists again.
- **Never set `stateful_pvc_enabled = false`.** The StatefulSet is replaced by a Deployment, the
  disk is no longer mounted, and the wrapper then turns the `db` bucket's **GCS Fuse** mount on at
  `/var/www/html/db` — putting the SQLite file on object storage. That is the configuration in
  which every Wallos page failed with `database is locked` (recorded); nothing in the plan refuses it.
- `stateful_fs_group` is create-time only on a StatefulSet.
- Scaling to zero or deleting the StatefulSet **keeps** the claim and its disk.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). The change has usually landed: run **Update** again unchanged.

#### Revert

```hcl
stateful_headless_service = null
stateful_pvc_storage_class = "rad-hdd-rwo"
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
`persistentvolumeclaims` 5, with `Used` showing the single Wallos pod and its claim well inside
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
  disk (Lab 4) — a second, empty Wallos, not a standby.

#### Revert

Nothing to revert.

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when the Wallos pod is started, alive and ready
> (which also drive the Gateway health check), and add synthetic and metric-based monitoring.

**You will:** set probe timings and see them on the live pod · create an uptime check against the
`nip.io` host · add a custom alert policy · prove which probe variables are live.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:**
Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe. Uses /health (Wallos's dedicated liveness endpoint). Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe. Wallos exposes /health. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. bellamy/wallos documents no dedicated health-check endpoint, so this probes the unauthenticated login page at '/' (returns 200 once nginx/php-fpm is serving) as a coarse readiness signal — verify at first deploy and adjust if the image's root path ever requires auth. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Uses '/' (the login page) — see startup_probe for why no dedicated /health path is used. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Which probe variables are live, read from the code:** `startup_probe` and `liveness_probe` are
this module's own variables and are passed through the shared configuration; the foundation
builds the pod's startup, liveness **and readiness** probes from them, and its HealthCheckPolicy
— the Gateway's health check — mirrors `liveness_probe`. `startup_probe_config` and
`health_check_config` are **not read** on this path, although they are forwarded and
`health_check_config`'s description calls itself the liveness probe.

#### Step 1 — Configure

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 8, failure_threshold = 15
}
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"        # must return a literal 200 for the Gateway
  initial_delay_seconds = 30, timeout_seconds = 6, period_seconds = 20, failure_threshold = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"            # the default "/health" does not exist in Wallos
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
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Probe, health-check-policy, uptime-check and alert wiring are verified on App_GKE. Whether `/`
returns a literal 200 on this image is **not settled**: the GKE baseline recorded `302` on the
Service and the Cloud Run run recorded `200` (Task 2). Check it the way the Gateway sees it — at
the pod, without following redirects:

```bash
kubectl run probe-check --rm -i --restart=Never -n "$NS" --image=curlimages/curl:8.11.1 -- \
  curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "http://$(kubectl get pod "$POD" -n "$NS" -o jsonpath='{.status.podIP}'):80/"
```

`200` means the Gateway health check on `/` passes. A `302` means kubelet is satisfied but the
Gateway is not — the HTTPS address would serve `503` while the pod looks healthy.

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the pod's probes and the
  HealthCheckPolicy do not change — the proof that this variable is inert here. Revert it.
- Break `liveness_probe` on purpose (`path = "/nope"`): the app returns 404, kubelet restarts the
  container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts
  climbing. Revert promptly.

#### Watch out for

- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check,
  which needs a literal 200. If `/` redirects (step above), choose a path that answers `200` at
  the pod and set it in `liveness_probe` — measure it first; no such path has been recorded for
  this image.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped
  without an error.
- A healthy `/` proves nginx and php-fpm answer, not that the SQLite file is readable — check the page body (Task 2).

#### Revert

```hcl
startup_probe       = { enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }
liveness_probe      = { enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling
> service that Wallos can reach by an injected URL.

**You will:** add an ordered chain of initialization Jobs · add a CronJob and run it on demand · add
an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. Wallos requires no default initialization; only provide jobs for custom data loading or migration tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy alongside Wallos (e.g., for collection snapshots or maintenance tasks). |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside Wallos (e.g., sidecars, helper services). Removing an entry that has a persistent_volume deletes that disk with its data. |

This module supplies **no** initialization jobs of its own, so whatever you list is the whole set
— there is no `db-init` to restate. Jobs and CronJobs cannot mount the app's persistent disk: it is
`ReadWriteOnce` and already mounted by `$POD`, so no Job can read or seed the SQLite file. Wallos's
own scheduled work (notifications, exchange rates) runs inside the app container and needs nothing
here.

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
  args     = ["curl -s -o /dev/null -w 'app answered %{http_code}' http://<service>.<namespace>.svc.cluster.local/"]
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
kubectl exec -n "$NS" "$POD" -c "$APP" -- php -r \
  'echo substr(file_get_contents(getenv("NGINX_URL")), 0, 60), "\n";'
# <!DOCTYPE html>...      (Wallos's image is PHP; it ships no Python)
```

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
- Under Cloud Deploy each stage is a separate workload with its own disk, so subscriptions created in `dev` do not appear in `prod`. A CI/CD trigger builds from **your** repository's Dockerfile, replacing the prebuilt `bellamy/wallos` image.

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
> Wallos does not use it.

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

Wallos's database lives on the per-pod disk at `/var/www/html/db` (Lab 7) and its logos on the
`uploads` bucket (Lab 14). Nothing in the app writes to `nfs_mount_path`, and the module switches
Redis off, so — unlike apps where the NFS server also
provides Redis — turning NFS on here buys nothing but an empty mount. An empty
`nfs_instance_name` auto-discovers the `Services_GCP` NFS server; `nfs_instance_base_name` names
a VM the foundation would create only in a standalone deployment.

#### Step 1 — Configure

```hcl
enable_nfs     = true
nfs_mount_path = "/mnt/nfs"       # the default; must differ from /var/www/html/db
```

#### Step 2 — Apply

**Update**. The pod template changes and `$POD` is replaced. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod "$POD" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /var/www/html/db data, /var/www/html/images/uploads/logos uploads, /mnt/nfs nfs-data-volume
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'df -h /var/www/html/db /mnt/nfs; ls -la /mnt/nfs'
```

Use the app for a few minutes, then list `/mnt/nfs` again: it stays empty while the database
keeps changing. NFS mounting and discovery are Foundation code, verified on Odoo_GKE.

#### Watch out for

- **Never point `nfs_mount_path` at `/var/www/html/db`.** The plan refuses two volumes at one
  path. NFS is what the **Cloud Run** variant uses for this directory, because Cloud Run has no
  block disk; on GKE the disk is the better home.
- `network_tags` (Lab 19) are documented as required for NFS; they are computed and not read by
  the foundation, so do not rely on them.

#### Revert

```hcl
enable_nfs     = false
nfs_mount_path = "/mnt/nfs"
```

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Find the logos bucket the module already mounts, add a second bucket without
> losing it, and encrypt the module's buckets with a customer-managed key.

**You will:** read the module's two buckets and its one GCS Fuse mount · create an `exports`
bucket and mount it beside the logos mount · write a file from the pod and find it in the bucket ·
enable CMEK.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites /
external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create in addition to the Wallos database (`db`) and uploads (`uploads`) buckets. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. The Wallos database (`db`) and uploads (`uploads`) volumes are automatically added; use this for additional volumes. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption of container images in Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Maximum number of recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically delete untagged container images from Artifact Registry. (e.g., true)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

How storage works on this module, read from the code:

- The shared configuration creates two buckets, `gcs-$SERVICE-db` and `gcs-$SERVICE-uploads`.
- `uploads` is always mounted with GCS Fuse at `/var/www/html/images/uploads/logos` (provider
  logos are whole-file writes, which object storage handles).
- `db` is mounted at `/var/www/html/db` **only** when `stateful_pvc_enabled` is off (Lab 7). On the
  baseline it is created and unused.
- **Your `gcs_volumes` entries are added to the module's mounts.** Only an entry named `uploads`
  replaces the logos mount, so do not use that name; `db` belongs to the module in the same way.
  Read from the code; not measured on this module.
- `storage_buckets` entries are added to the module's own, matched by `name_suffix`.

#### Step 1 — Configure

First find the user the app runs as; the GKE Fuse driver does not default to a writable owner for
a non-root process:

```bash
kubectl exec -n "$NS" "$POD" -c "$APP" -- id        # use these uid/gid values below
kubectl get pod "$POD" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
```

```hcl
storage_buckets = [{
  name_suffix = "exports"              # -> gs://gcs-<SERVICE>-exports
}]
gcs_volumes = [
  {
    name       = "exports"             # matches name_suffix, so bucket_name is derived
    mount_path = "/mnt/exports"        # never /var/www/html/db
    readonly   = false
    # mount_options REPLACES the defaults, so restate them
    mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                     "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
  },
]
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
it. Re-run the `volumeMounts` listing: `/var/www/html/images/uploads/logos` must still be there. GCS
Fuse mounts, mount options and CMEK are Foundation code, verified on App_GKE.

#### Explore further

- Upload a custom logo for a subscription in Wallos, then list the logos bucket:
  `gcloud storage ls "gs://gcs-$SERVICE-uploads/"`. No recorded run checked that a logo write
  succeeds on GKE; if it fails with a permission error, the logos mount needs `uid`/`gid` options
  for the process that writes. This is the one reason to set an entry named `uploads` yourself: it
  replaces the module's mount, so give it the same `mount_path` and `mount_options` as on `exports`.
- Copy the SQLite file into the bucket from the pod (`cp /var/www/html/db/*.db /mnt/exports/`) — a
  manual backup path that Lab 17 does without a mount.

#### Watch out for

- **Never mount a bucket at `/var/www/html/db`** — the plan refuses a GCS path equal to the PVC
  path, and SQLite on GCS Fuse fails with `database is locked`.
- **Do not name a `gcs_volumes` entry `uploads` with another path.** New logos would then go to the
  pod's ephemeral layer; they disappear at the next restart while the database still lists them.
- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an
  entry deletes the bucket **with its contents**.
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a
  Services_GCP foundation, whose shared registry owns its own policy.

#### Revert

```hcl
gcs_volumes            = []        # the module's own logos mount stays
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-exports and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** Confirm that the module turns Redis off for Wallos, and that the one Redis
> setting left on the form changes nothing.

**You will:** read the pod's environment for Redis variables · set `redis_auth` and see that
nothing changes.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `redis_auth` | `""` | Yes | Redis authentication password. Not applicable to Wallos. Forwarded to foundation module for compatibility. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

Read from the code: this module's `main.tf` hard-sets `enable_redis = false` for the foundation,
and the foundation injects `REDIS_HOST`, `REDIS_PORT`, `REDIS_URL` or `REDIS_AUTH` only when
`enable_redis` is true. So `redis_auth` is forwarded but has nothing to act on, and `enable_redis`,
`redis_host` and `redis_port` in the Appendix are inert. Wallos does not use Redis.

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

> **Objective:** Confirm from the running pod that Wallos has no Cloud SQL database, and know
> which database settings reach nothing.

**You will:** read the pod's containers and environment · set a database alias and see what
appears.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — Wallos has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_mysql_plugins` | `false` | Yes | Enable MySQL plugins. Not referenced — Wallos has no SQL database. (e.g., false) |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not referenced — Wallos has no SQL database. |
| `enable_auto_password_rotation` | `false` | Yes | Enable automated database password rotation. Not applicable — Wallos has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation event. Not applicable — Wallos has no SQL database. |
| `db_password_env_var_name` | `""` | Yes | Additional env var to expose the database password. Not applicable — Wallos has no SQL database. |
| `db_name` | `"wallosdb"` | Yes | Not referenced — Wallos has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"wallosuser"` | Yes | Not referenced — Wallos has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

Read from the code: Wallos stores everything in SQLite (Lab 7), and the shared configuration fixes the database engine to `NONE`, which is what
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

> **Objective:** See how the foundation backs up Wallos without a database (a scheduled archive
> of its disk), and stream a copy of its SQLite database into the backup bucket yourself.

**You will:** confirm the `files-export` CronJob · set how long its archives are kept · stream an
archive of `/var/www/html/db` into the backup bucket and read it back.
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

- The foundation's `db-export` CronJob runs only when it finds a Cloud SQL instance for the app,
  and with the engine fixed to `NONE` it finds none. A site without a database gets the CronJob
  `$SERVICE-files-export` instead, on `backup_schedule`. Its pod takes a snapshot of the disk
  `data-$SERVICE-0`, makes a temporary disk from it and starts the job `$SERVICE-files-archive`,
  which reads that disk read-only and writes `backups/backup-<time>.tar.gz` to
  `gcs-$SERVICE-backups`: every file of the disk (`nfs_files/`) and a checked copy of every SQLite
  database (`sqlite_copies/`). Snapshot, temporary disk and job are removed afterwards; the
  running application is not touched. The buckets are copied to `files/<bucket>/`.
- `backup_retention_days` is applied by that job: after a new archive is complete it removes its
  own archives older than the value and keeps the newest three. It is not a bucket lifecycle
  rule, and the copy in `files/` is never pruned.
- `enable_backup_import = true` restores such an archive, and only into a **new** site: deploy it
  with `deploy_application = false`, copy the archive and the folder `files/` into its backups
  bucket, then set `deploy_application = true`, `enable_backup_import = true` and
  `backup_file = "backups/backup-<time>.tar.gz"`. The pod gets a first step `files-import` that
  runs before the application, never unpacks over files and does its work once. Do not enable it
  on a running site: the step stops with an error when the disk already holds files, and the pod
  does not start. `backup_source` must stay `"gcs"`.
- All of this is read from the foundation's code (`App_GKE/files_backup.tf`); not run on Wallos.
- `backup_uri` is inert: its description says it is forwarded, but `main.tf` forwards
  `backup_file` (Appendix) instead.

#### Step 1 — Configure

```hcl
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. Only the backup job's retention setting changes. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjob -n "$NS"                                                        # …-files-export, no …-db-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# A copy of your own: stream a tar of /var/www/html/db from the pod into the backup bucket
kubectl exec -n "$NS" "$POD" -c "$APP" -- tar czf - -C /var/www/html/db . \
  | gcloud storage cp - "gs://gcs-$SERVICE-backups/wallos-db-$(date -u +%Y%m%d-%H%M).tgz"
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

The `files-export` CronJob and the bucket's single lifecycle rule are read from the foundation's
code; neither was run on Wallos.

#### Explore further

- Restore by reversing the stream into a quiet pod, then replace the pod so the app re-reads its
  files. Try it on a throwaway deployment first:

  ```bash
  gcloud storage cat "gs://gcs-$SERVICE-backups/<archive>.tgz" \
    | kubectl exec -i -n "$NS" "$POD" -c "$APP" -- tar xzf - -C /var/www/html/db
  kubectl delete pod "$POD" -n "$NS"
  ```

#### Watch out for

- A tar of a live SQLite file can catch a write half-done. Take it when nobody is editing, and
  remember the cron daemon writes too. The scheduled backup does not have this problem: it
  archives a checked copy of the database. Logos are in their own bucket.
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
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. Not applicable to Wallos (no SQL database). (e.g., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts. Not applicable to Wallos. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. Not applicable to Wallos. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user. Not applicable to Wallos. (e.g., false) |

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
| `application_domains` | `[]` | **No** | List of custom domains for the application (e.g., ['wallos.example.com']). |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP. Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate. |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only relevant when enable_cloud_deploy is true. (e.g., 'dev') |

#### Step 1 — Configure

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**These are Wallos's defaults: the baseline already runs behind the Gateway** (Task 1, step 4), so applying them changes nothing. Use this lab to inspect the Gateway, then either move it to your own domain (`application_domains = ["wallos.example.com"]`, and after the apply an `A` record pointing at the Gateway IP) or, under *Explore further*, switch it off.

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

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"     # 200 only if / answers 200 at the pod (Lab 10)
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $DOMAIN'   # https://<a-b-c-d>.nip.io <a-b-c-d>.nip.io
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. The Gateway, certificate and HealthCheckPolicy are Foundation code, verified on App_GKE.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Switch the Gateway off** with `enable_custom_domain = false`: the Service becomes a real `LoadBalancer` with its own IP and `GKE_SERVICE_URL` follows the new address on the next pod start.
- With the Gateway active, add `uptime_check_config = { enabled = true, path = "/" }` (Lab 10): the check probes `https://<a-b-c-d>.nip.io`.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags): the value is computed and never read.

#### Watch out for

- Switching the Gateway on or off changes the public address: on, the regional LB IP is released; off, a new regional IP is reserved. Update DNS records and bookmarks accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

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

Open `https://$HOST/` in a browser signed in as an authorised user: after sign-in you see the Wallos login page. A user not on the list sees an IAP access-denied page. Verified on App_GKE (IAP on the Gateway backend is Foundation code).

Wallos has its own accounts; IAP in front means nobody outside your list can reach its sign-in page at all. The baseline run left IAP off (it needs a real OAuth client).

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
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

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; the new tag is mirrored and `$POD` is replaced (one replica, so expect a short gap). Back up the database first (Lab 17).

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # files-export, and the jobs you added (Lab 11)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Inspect the app's data** on the persistent disk:

   ```bash
   kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'df -h /var/www/html/db; ls -la /var/www/html/db'
   gcloud storage ls "gs://gcs-$SERVICE-uploads/"           # uploaded logos
   ```

   There is no Cloud SQL database to inspect for this app.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$POD" -c "$APP" --tail=50           # nginx, php-fpm and cron output
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="wallos"` for the app only, or `severity>=ERROR` for failures.

   The most direct evidence the product is working is a page body with no PHP error (Task 2), not a 200.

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
- **Every page fails with `database is locked`:** the SQLite file is on GCS Fuse — `stateful_pvc_enabled` was turned off, which mounts the `db` bucket at `/var/www/html/db` (Lab 7). Turn the disk back on.
- **Accounts are gone after a pod replacement and only `admin` with the generated password works:** the database is not on the disk. Check `/var/www/html/db` is a block device, not `overlay` (Lab 7); a changed `stateful_pvc_mount_path` puts it on ephemeral storage.
- **Logos missing after a restart:** a `gcs_volumes` entry of your own named `uploads` with another path replaced the logos mount (Lab 14).
- **`200` but a broken page:** read the body for `Fatal error`, `SQLSTATE` or `Uncaught` (Task 2) and the container log.
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. The module adds none, so any Job is one you added (Lab 11). A Job that hits the deadline reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; the quota sizes are fixed on this module, so turn the quota off), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, test the health path at the pod — the Gateway health check needs a literal `200`, while kubelet accepts redirects. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `db_name`/`db_user`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), `health_check_config`/`startup_probe_config`, `redis_auth`, the `quota_*` sizes and the other declared-but-unforwarded Appendix variables, and misspelt object keys (dropped silently).
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug. Run **Update** again unchanged; in testing the second run completed both times.
- **Image mirror failed:** check the `application_version` tag exists for `bellamy/wallos`, and review **Cloud Build → History** for the mirror step; the workload keeps its previous image.
- **403 / permission errors from the app:** the pod runs as the Kubernetes SA bound by Workload Identity to `gke-sa-<PREFIX>`; each secret the app reads must grant that SA `secretAccessor` (the module does this for secrets you list in Lab 5 — check with `gcloud secrets get-iam-policy`).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, the GCS buckets (`db`, `uploads`, `backups` and any you added — the uploaded logos go with `uploads`), Kubernetes Jobs you
added, the Gateway and static IPs, the Cloud Armor policy, and monitoring objects. Resources owned
by **Services_GCP** (the VPC, GKE cluster, NFS server, registry) are managed separately and are
not removed here. **Back up `/var/www/html/db` first (Lab 17) and copy the archive — and any logos you
want — out of the buckets**, which are deleted too.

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

### Wallos-specific notes for Tasks 3–6

- **Upgrading Wallos.** Set `application_version` to an exact upstream tag of `bellamy/wallos`
  (Lab 3). The tag is mirrored and the new pod opens the same SQLite file on the same disk. Stream a
  backup first (Lab 17) — a newer release may migrate the file in a way an older one cannot read.
- **Never two pods, never zero.** Keep `min_instance_count = max_instance_count = 1`: zero stops
  the in-container cron (no renewal notifications, no exchange-rate refresh) and two gives a second,
  empty Wallos (Lab 4).
- **One secret, no database server.** Secret Manager holds only the first administrator password.
- **The generated password does not sign in:** it is the *first* password. The deployment
  never changes an existing account, and the secret does not follow a password you choose in
  Wallos.
- **Where the state is.** The only state is the SQLite file on the disk and the logos
  in `gcs-$SERVICE-uploads`. SMTP and notification settings you enter in Wallos are stored in the
  SQLite file too.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. (e.g., "Wallos GKE: Deploy the Wallos subscription and recurring-expense tracker on GKE Autopilot.") |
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
| `application_description` | `"Wallos on GKE Autopilot"` | Yes | Brief description of the application's purpose. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image` | `""` | Yes | Image URI. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_port` | `80` | Yes | TCP port that the Wallos container listens on. For Wallos this is always 80 (set via Wallos_Common); this variable is not forwarded to App_GKE and has no effect. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits for the Wallos container. When set, overrides cpu_limit and memory_limit. Example: &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Not referenced — setting this variable has no effect on deployment in this application module. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not referenced — Wallos has no Cloud SQL database. |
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
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — Wallos has no SQL database; the database_type is fixed to NONE by Wallos_Common. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance. Not referenced — Wallos has no SQL database. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced — Wallos has no SQL database. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_database_name` | `"wallosdb"` | Yes | Database name for Cloud SQL. Not referenced — Wallos has no SQL database. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"wallosuser"` | Yes | Database user for Cloud SQL. Not referenced — Wallos has no SQL database. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `enable_postgres_extensions` | `false` | Yes | Enable PostgreSQL extensions. Not referenced — Wallos has no SQL database. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not referenced — Wallos has no SQL database. |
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
| Lab 4 — Runtime & Scaling | Size the pod, see which runtime settings take effect only at creation, and see why this app stays at exactly one replica |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Shape the Service, the grace period and the StatefulSet rollout, and lock the namespace down with a NetworkPolicy without breaking the app |
| Lab 7 — StatefulSet / PVC | Inspect the StatefulSet and its persistent disk, and **prove** Wallos's SQLite database survives a pod replacement |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota, and see which quota values this module actually applies |
| Lab 9 — Reliability | See why a single-replica stateful app gets no PodDisruptionBudget, and what a second replica would really do |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share next to the persistent disk, and prove Wallos never writes to it |
| Lab 14 — Cloud Storage | Find the logos bucket the module already mounts, add a second bucket without losing it, and encrypt them with CMEK |
| Lab 15 — Redis Cache | Confirm the module switches Redis off for this app, and that the remaining Redis setting changes nothing |
| Lab 16 — Database Backend | Confirm from the running pod that Wallos has no Cloud SQL database, and which database settings reach nothing |
| Lab 17 — Backup & Maintenance | See how the disk and the buckets are backed up without a database, and stream a copy of Wallos's SQLite file into the backup bucket yourself |
| Lab 18 — Custom SQL Scripts | See what enabling custom SQL scripts does when there is no database to run them against |
| Lab 19 — Access & Networking | Inspect the Gateway, `nip.io` HTTPS certificate and static IP the baseline already runs behind, then move it to your own domain or switch it off |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
