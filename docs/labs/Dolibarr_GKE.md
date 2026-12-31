---
title: "Dolibarr on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Dolibarr on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Dolibarr on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Dolibarr_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the image
build, the first deploy, Dolibarr's first-boot installer and the Gateway certificate; each
feature lab 15–40 minutes; every lab end to end about 9–10 hours.

Dolibarr is a free, open-source ERP and CRM suite: customers and prospects, quotes, orders,
invoices, products and stock, projects, HR and accounting, in one PHP web application backed by
MySQL. The **Dolibarr on GKE Autopilot** module builds a thin wrapper image with Cloud Build
(`FROM dolibarr/dolibarr:<tag>`; the default `latest` is mapped to the pinned `24.0.4`) and runs it
as a Kubernetes Deployment on the shared GKE Autopilot cluster, serving Apache on port 80. It
reaches a MySQL 8.0 database on Cloud SQL through a Cloud SQL Auth Proxy sidecar in the same pod,
mounts the shared NFS share at **`/var/www/documents`** — Dolibarr's own data root, holding
uploaded documents, generated PDFs and `install.lock` — and is published through a Gateway with a
Google-managed certificate on a `<a-b-c-d>.nip.io` hostname.

It is a thin wrapper: the Dolibarr-specific pieces come from the shared Dolibarr application
configuration — the wrapper Dockerfile, the `db-init` job that creates the MySQL database and
user, the `dolibarr-install` job that installs or upgrades Dolibarr's tables, the environment
`DOLI_DB_TYPE=mysqli`, `DOLI_INIT_DEMO=0`, `DOLI_PROD=1` and
`DOLI_ADMIN_LOGIN=admin`, and two generated secrets, the administrator password
(`DOLI_ADMIN_PASSWORD`) and `DOLI_INSTANCE_UNIQUE_ID`. Everything else — networking, secrets,
jobs, backups, security and monitoring — comes from the App_GKE foundation. Two pieces are
GKE-specific: Dolibarr reads `DOLI_DB_*` rather than the foundation's `DB_*` names, so the
`db_*_env_var_name` fields (Group 16) default to `DOLI_DB_HOST`, `DOLI_DB_NAME`, `DOLI_DB_USER`,
`DOLI_DB_PASSWORD` and `DOLI_DB_PORT`; and the image's entrypoint exports
`DOLI_URL_ROOT` from the foundation's `GKE_SERVICE_URL` before starting the image's own
`docker-run.sh`, because the public address is not known when the configuration is built.

This lab is about operating the **GKE module and the Google Cloud platform**, not Dolibarr's
business features. It is many labs in one: everyone deploys and verifies a baseline, then you
pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in as the generated administrator. Everyone does this.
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
| Task 1 | 1 | Deploy Dolibarr with defaults, sign in as the generated administrator, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see without touching resource names, rebuild the image at a pinned Dolibarr version, and understand which identity fields are immutable | 20 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size and scale the workload with the HPA, learn which runtime settings take effect only at creation, and see that the PHP limit fields change nothing | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Lock the namespace down with a NetworkPolicy, prove Dolibarr still reaches MySQL and NFS, and tune shutdown and rollout timing | 25 min | No | Service mesh / multi-cluster need platform features (optional) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Move `/var/www/documents` from the NFS share to a per-pod persistent disk and **prove** persistence with a write–restart–read | 35 min | Yes (a 10 GiB disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Keep the app available during node upgrades with a PodDisruptionBudget and spread replicas across zones | 20 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune the startup and liveness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Add jobs after the `db-init` job without displacing it, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Read back the NFS share at Dolibarr's data root and prove a document survives a pod replacement | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the web-server user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Read which Redis variables the module would inject, and why Dolibarr does not use them | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Find Dolibarr's real MySQL identity and its `DOLI_DB_*` aliases, and rotate the database password with a planned restart | 35 min | Small (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and walk through restoring it | 25 min | Small (backup bucket) | None (you restore a backup you take) |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the Dolibarr database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway API load balancer with its `nip.io` HTTPS certificate, add your own domain, and see how `DOLI_URL_ROOT` follows the address | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of Dolibarr with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Dolibarr from the RAD platform, sign in as the generated administrator, and locate every
  resource it provisions in the cluster and the project.
- Prove that Dolibarr's documents live on persistent storage and survive a pod replacement.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL, Artifact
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
export APP="dolibarr"           # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

Run the derived-name block again after Task 1, once the namespace exists. Two more variables come
from the running deployment and are set in Task 1: `HOST` (the public HTTPS hostname) and `URL`.

## How to change settings in the feature labs

- **The Update flow.** Open the deployment from the **Deployments** page, click **Update**, tick **Enable advanced mode** so every group is shown, change only the settings the lab names, then submit. The platform re-plans and applies the module against the same deployment. The HCL snippets in each lab show the values to enter; each line maps to one form field with the same name.
- **Update-safe vs not.** Each lab's settings table has an **Update-safe** column taken from the module's own metadata. A field flagged update-safe can be changed on a running deployment. A field **without** the flag shows a warning before you change it, because the change may destroy or replace a resource (a bucket, the workload, an IP address). When the deployment is set to **Enforce Update Safe**, unflagged fields are read-only — that is the platform protecting a production deployment, not a bug. In a lab project, read the warning, understand what will be replaced, then proceed.
- **Some fields are hidden in RAD-managed projects.** A few settings (VPC-SC, service mesh, `protect_sensitive_environment_variables`) are removed from the form when the project is RAD-managed and are reverted server-side on update. They are still documented below; run those parts in a bring-your-own project.
- **Plan-time validation is part of the lesson.** If a combination is invalid, the update fails at **plan** with an error naming the variables, and nothing is changed. Several labs deliberately show you one.
- **One lab at a time.** Apply one lab, verify it, then **Revert** (or keep it if a later lab says it builds on it). Mixing labs makes it hard to tell which change caused what.
- **Verify by reading back the deployed resource.** Every Verify step reads the live object — `kubectl get … -o jsonpath`, `gcloud … describe`, an env var inside the pod, a `curl` of the endpoint, or a write–restart–read for storage. When the App_GKE Foundation was tested group by group, several settings applied green while changing nothing (they are called out in each lab's *Watch out for*). A green apply is not proof.

---

## Task 1 — Deploy the baseline [Automated]

The baseline is the module's defaults. Group 1 (`project_id`, `tenant_id`, `region`) is the only
group you must set, so it is covered here rather than in its own lab.

What the defaults give you: one Dolibarr pod (1 vCPU / 2 GiB from `cpu_limit` / `memory_limit`)
with a Cloud SQL Auth Proxy sidecar, and exactly one replica (`min_instance_count =
max_instance_count = 1`); a Deployment with the `Recreate` update strategy (because NFS is
mounted); the NFS share mounted at `/var/www/documents`, Dolibarr's data root; a Gateway with a
reserved global IP, a Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); a MySQL 8.0 database and user named after the service; Redis
off; the administrator password, `DOLI_INSTANCE_UNIQUE_ID` and database-password secrets in
Secret Manager; buckets `gcs-<service>-data`, `gcs-<service>-dolibarr-documents` (added by the
Dolibarr configuration; nothing mounts it — documents go to the NFS share) and
`gcs-<service>-backups`; and a nightly database-export CronJob.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Dolibarr (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   Dolibarr wrapper image with Cloud Build (`FROM dolibarr/dolibarr:24.0.4` when
   `application_version = "latest"`) and pushes it to Artifact Registry, creates the secrets, the
   namespace, the Kubernetes Secrets synced from Secret Manager and the buckets, and runs the
   one-shot jobs: the foundation's `nfs-setup` and `db-create`, then Dolibarr's `db-init` (a
   `mysql:8.0-debian` job that creates the database and user, grants the user all privileges on
   it, checks the user can connect, and retries up to three times) and `dolibarr-install` (it creates
   Dolibarr's tables). Finally it creates the Deployment and the Gateway. A first deploy takes roughly **25–40 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a Deployment `$SERVICE` with one pod, completed jobs `…-nfs-setup`, `…-db-create`,
   `…-db-init` and `…-dolibarr-install`, a CronJob `…-db-export`, and a Gateway
   `${PREFIX}-gateway`. The pod shows `1/2` Ready for up to a minute after it starts.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Dolibarr Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The project ID of a Google Cloud project into which the GCP_Services module has been deployed. All resource names, IAM bindings, and API enablement are scoped to this project. (e.g., 'my-project-123') |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/` is Dolibarr's login page and needs no sign-in. It is the path of the liveness
   and readiness probes and of the Gateway health check, which needs a literal `200`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"              # 200 — the login page
   curl -s "${URL}/" | grep -o '<title>[^<]*</title>'
   ```

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour; the pod itself is
   > usually Ready within a minute. Meanwhile reach the pod through a port-forward:
   > `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, then `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/`.

2. **Check what Dolibarr was told** (names only for secrets):

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in DOLI_DB_TYPE DOLI_DB_HOST DOLI_DB_PORT DOLI_DB_NAME DOLI_DB_USER DB_HOST PHP_INI_MEMORY_LIMIT DOLI_PROD DOLI_ADMIN_LOGIN GKE_SERVICE_URL NFS_SERVER_IP REDIS_HOST; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^(DOLI_ADMIN_PASSWORD|DOLI_DB_PASSWORD|DOLI_INSTANCE_UNIQUE_ID)$"'
   # DOLI_URL_ROOT is exported by the entrypoint, so it is in PID 1's environment, not in a new shell:
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'tr "\0" "\n" < /proc/1/environ | grep ^DOLI_URL_ROOT='
   ```

   Expected: `DOLI_DB_TYPE=mysqli`; `DOLI_DB_HOST`, `DOLI_DB_NAME`, `DOLI_DB_USER` and
   `DOLI_DB_PORT` present — these are the foundation's copies of its `DB_*` values under the names
   set in Group 16 — with the name and user equal to the tenant-prefixed names the foundation
   created (not `dolibarr`); `DB_HOST=127.0.0.1` (the proxy sidecar); `PHP_INI_MEMORY_LIMIT=512M`,
   `DOLI_PROD=1`, `DOLI_ADMIN_LOGIN=admin`; `REDIS_HOST` empty; the three secrets present by name;
   and `DOLI_URL_ROOT` equal to `GKE_SERVICE_URL`. *`DOLI_URL_ROOT` = `GKE_SERVICE_URL` =
   `service_url` was verified in the 2026-09-10 baseline.*

3. **Sign in.** Read the generated administrator password, then open `$URL` in a browser and sign
   in as **`admin`**:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~${APP} AND name~admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   Then open **Home → Setup** and **Home → Admin tools → About Dolibarr**, which reports the
   running version. *Sign-in, the authenticated Setup page and `/admin/system/dolibarr.php`
   reporting `Dolibarr 23.0.3` were verified in the 2026-09-10 baseline.* Create a
   third-party record to confirm writes reach the database.

4. **See what the baseline provisioned, and where the documents live:**

   ```bash
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'
   # the Dolibarr container plus cloud-sql-proxy
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /var/www/documents        # the NFS share, not the node disk
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -l /var/www/documents/install.lock
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${APP}" --format="value(name)"
   ```

   Expect `/var/www/documents` on the NFS server's address, `install.lock` present (the installer
   writes it when it finishes), the three buckets listed in Task 1, and the
   `…-dolibarr-admin-password` and `…-dolibarr-instance-id` secrets. *In the 2026-09-10 baseline `/var/www/documents` was the NFS share holding `install.lock` owned by `www-data`;
   before that round's fix it had been the node's ephemeral disk.*

---

## Part 2 — Feature labs

### Lab 2 — Deployment Identity (Group 2)

> **Objective:** Send monitoring alerts to named people and apply cost-attribution labels to every resource the module creates.

**You will:** add `support_users` and see the notification channels, default alerts and GKE dashboard appear · add `resource_labels` and confirm they land on an **already existing** namespace, Deployment and bucket.
**Time:** 15 min · **Cost:** none beyond alert/dashboard objects · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email recipients of Cloud Monitoring alerts. A non-empty list also switches monitoring on: one email notification channel per address, CPU and memory utilisation alerts, and a GKE dashboard. Grants no IAM access. |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. Use to enforce organisational tagging policies such as cost centre, environment, or team ownership. (e.g., &#123; environment = "dev", team = "platform" }) |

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `App_GKE Application - GKE Dashboard (…)`. Google sends a verification email to new notification addresses.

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
| `application_name` | `"dolibarr"` | **No** | Internal identifier for the application. Used as a base name for the Kubernetes deployment, Artifact Registry repository, and Secret Manager secrets. Must be lowercase, start with a letter, and contain no spaces. (e.g., 'dolibarr', 'dolibarr-prod') |
| `application_display_name` | `"Dolibarr"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'Dolibarr', 'Dolibarr Production') |
| `application_description` | `"Dolibarr wiki on GKE Autopilot"` | Yes | Brief description of the application's purpose. Populates Kubernetes deployment annotations and platform documentation. (e.g., 'Dolibarr asset management on GKE') |
| `application_version` | `"latest"` | Yes | Image tag for the official dolibarr/dolibarr image and deployment-tracking version. Change to deploy a different release. (e.g., 'latest', 'version-v24.10') |

#### Step 1 — Configure

```hcl
application_display_name = "Dolibarr (lab)"                    # shows up in the dashboard title
application_description  = "Dolibarr lab deployment"           # inert on this module — see below
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Dolibarr (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Expected: the dashboard title contains `Dolibarr (lab)`; the workload is still `$SERVICE`. *Verified on `App_GKE`; not re-run on Dolibarr.*

#### Explore further

- **Version pin:** the default `latest` is **not** passed to Docker Hub as `latest`: the Dolibarr configuration maps it to the pinned `24.0.4` and hands that to the wrapper Dockerfile as the build argument `DOLIBARR_VERSION` (it is deliberately not `APP_VERSION`, which the foundation injects and would overwrite). Set `application_version` to an exact `dolibarr/dolibarr` tag and the image is **rebuilt** with Cloud Build `FROM dolibarr/dolibarr:<tag>`, then the pod is replaced; confirm with `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'` and **Home → Admin tools → About Dolibarr**. The `dolibarr-install` job upgrades the database first; if that fails, it puts the database back and the old pod keeps running. Take a backup first (Lab 17): going back to an older release is refused. The form's example tag `version-v24.10` is not a `dolibarr/dolibarr` tag format; use a plain version such as the pinned `24.0.4`.
- **`application_description` is inert here.** The Dolibarr application configuration declares a `description` input but never puts it in its configuration, so the foundation receives an empty one whatever you type. Its default text, *"Dolibarr wiki on GKE Autopilot"*, is copied from a wiki module.

#### Watch out for

- A tag that does not exist fails the Cloud Build step (`FROM` cannot pull it); the workload keeps the previous image.
- The baseline uses the **Recreate** strategy (NFS is mounted), so a version rollout has a brief outage while the old pod stops before the new one starts.

#### Revert

```hcl
application_display_name = "Dolibarr"
application_description  = "Dolibarr wiki on GKE Autopilot"
application_version      = "latest"     # only if you pinned a tag; rebuilds 24.0.4
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many pods run and how big they are, choose between horizontal (HPA) and vertical (VPA) autoscaling, and learn which runtime settings are applied only when the workload is created.

**You will:** raise the HPA floor and ceiling and watch a second pod appear · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see the plan refuse VPA with a minimum above 1.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | `false` provisions the supporting infrastructure (database, storage, namespace) without the workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA), which automatically adjusts CPU and memory requests for pods based on observed usage. Recommended for GKE Autopilot clusters, which bill by actual resource consumption — correct requests reduce cost. Leave false to manage resource requests manually via container_resources. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'prebuilt' to deploy the official dolibarr/dolibarr image directly, or 'custom' to build the image from source using Cloud Build. Defaults to 'prebuilt' — Dolibarr only supports the official image. (e.g., 'prebuilt' or 'custom') |
| `min_instance_count` | `1` | Yes | HPA `minReplicas`. The HPA floor is never below 1 — `0` is treated as 1 on GKE. |
| `max_instance_count` | `1` | Yes | HPA `maxReplicas`; also the cost ceiling. Must be ≥ min (plan-time check). |
| `container_image` | `""` | Yes | Container image URI override. Leave empty to use the official dolibarr/dolibarr image at the application_version tag. Override only if you build your own image. (e.g., 'dolibarr/dolibarr:latest') |
| `container_port` | `80` | Yes | Port the container listens on; the Service targets it. Must match the app (the sample's gunicorn binds 8080). |
| `container_resources` | `null` | Yes | CPU, memory, and optional ephemeral storage resource requests and limits for the container. Limits cap the maximum resources a container can consume; requests inform GKE Autopilot scheduling and billing. Overrides application defaults. Example: &#123; cpu_limit = "1000m", memory_limit = "2Gi", cpu_request = "500m", mem_request = "1Gi" }. |
| `timeout_seconds` | `300` | Yes | Backend timeout written to the Gateway's `GCPBackendPolicy` (`timeoutSec`). Takes effect once the Gateway exists (Labs 19–21). |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' for standard HTTP/1.1 (default for most applications), or 'h2c' for HTTP/2 cleartext (required for gRPC services). |
| `container_build_config` | see `variables.tf` | Yes | Cloud Build settings: `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `enable_image_mirroring` | `true` | **No** | Copies an external image into Artifact Registry before deploying (avoids Docker Hub rate limits). |
| `enable_cloudsql_volume` | `true` | Yes | Adds the Cloud SQL Auth Proxy sidecar; the app reaches the DB on `127.0.0.1`. Must be `false` when `database_type = "NONE"` (plan-time check). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Socket path setting. On GKE the proxy listens on TCP loopback and this path is not mounted into the app container, so it has no visible effect. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. Use for advanced GKE or load balancer configuration not exposed as a first-class Terraform attribute. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. These are in addition to resource_labels and can be used for service-level cost attribution or operational grouping. (e.g., &#123; category = "production", tier = "frontend" }) |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each Dolibarr container instance. Specified in millicores (e.g., '1000m' = 1 vCPU) or whole numbers (e.g., '2'). Increase for high-traffic sites or when WooCommerce or heavy plugins are used. (e.g., '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit allocated to each Dolibarr container instance. Specified in Mi or Gi (e.g., '512Mi', '2Gi'). Dolibarr with common plugins typically requires at least 512Mi; increase for large media libraries or high-concurrency sites. (e.g., '2Gi', '4Gi') |
| `php_memory_limit` | `"512M"` | Yes | PHP memory limit for the Dolibarr process. Increase when running memory-intensive plugins such as page builders or WooCommerce with large catalogues. Must be less than or equal to memory_limit. (e.g., '256M', '512M') |
| `upload_max_filesize` | `"64M"` | Yes | Maximum size of a single file that can be uploaded through the Dolibarr media uploader or WooCommerce product images. Must be equal to or less than post_max_size. (e.g., '64M', '256M') |
| `post_max_size` | `"64M"` | Yes | Maximum size of a complete HTTP POST request body accepted by PHP. Must be greater than or equal to upload_max_filesize to allow media uploads of the configured size. (e.g., '64M', '256M') |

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

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: the HPA shows `2/5` and two pods run. The resource columns show the sizes you set (Autopilot can round a size up to one it allows): the pods are replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`); the linked record is older.* *Verified on `App_GKE`, Group 4; not re-run on Dolibarr.*

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` while `min_instance_count = 2`. The update fails at plan with *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Then try `min_instance_count = 1` with VPA on: it applies, `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`, and `kubectl get hpa -n "$NS"` shows **No resources found**.
- **Prebuilt image:** Dolibarr is `container_image_source = "custom"` (the thin wrapper build). Switching to `"prebuilt"` with `container_image = "dolibarr/dolibarr:24.0.4"` mirrors the upstream image instead and skips the build. On GKE it should still start — the module's start command (`sh -c 'export DOLI_URL_ROOT=…; exec docker-run.sh apache2-foreground'`) calls the upstream script directly, and the `DOLI_DB_*` names come from the Group 16 aliases rather than the wrapper — but it is *code only*, not tested. That image installs itself at first start and never upgrades an existing database. Any other image must listen on port 80 and answer `GET /` with 200.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `max_instance_count` × the DB connections per pod must stay under Cloud SQL's `max_connections`.
- **Two pods and sign-in.** The module configures no shared session store for Dolibarr, so
  whether a browser moved to the other pod stays signed in has not been tested.
  `session_affinity = "ClientIP"` (Lab 6, the default) keeps a browser on one pod. Both pods share
  the NFS share and the database, so documents are visible from either.

**The Dolibarr-only fields in this group:**

- `cpu_limit` (default `1000m`) and `memory_limit` (default `2Gi`) size the Dolibarr container
  when `container_resources` is left `null`; set `container_resources` and they are ignored. As with
  `container_resources`, a change replaces the pod.
- `php_memory_limit`, `upload_max_filesize` and `post_max_size` set PHP's limits through the image's
  `PHP_INI_*` variables. A plan-time check refuses an `upload_max_filesize` larger than
  `post_max_size`. *Verified in the pod: 512M, 64M and 64M.*

#### Revert

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
container_resources = null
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
| `environment_variables` | `{}` | Yes | Plain env vars on the app container. `$(GKE_SERVICE_URL)` inside a value is replaced with the service URL. |
| `secret_environment_variables` | `{}` | Yes | Env var name → Secret Manager **secret name**. The value is synced into the namespace Secret `<PREFIX>-secrets` and injected with `secretKeyRef`; the workload SA is granted access to each named secret. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation-notification period on module-managed secrets (the `s` suffix is required). Publishes a notification; it rotates nothing by itself — see Lab 16 for real DB password rotation. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after creating/updating a secret before dependent steps run. |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/index.php"   # placeholder replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/index.php / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/index.php
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-${SERVICE}$" --format="value(name)" --limit=1)
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. Dolibarr ignores the `LAB_*` variables; they only demonstrate delivery. *Verified on `App_GKE`, Group 5; not re-run on Dolibarr.*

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

### Lab 6 — GKE Backend & Cluster (Group 6)

> **Objective:** isolate the Dolibarr namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the load balancer path working.

**You will:** enable network segmentation; prove Dolibarr still reaches Cloud SQL and its NFS share, and the public path still works; tune grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh — both optional and not required for this lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) by creating a ServiceExport for the application. Allows the service to be consumed from other GKE clusters in the same fleet. Requires the GKE Hub Multi-Cluster Services feature to be enabled on the cluster. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. When true, the module adds the 'istio-injection: enabled' label to the namespace, causing Istio to inject an Envoy sidecar into every pod. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | `LoadBalancer` (external L4 IP), `ClusterIP` (internal), `NodePort`. While a Gateway is in use (Lab 19, CDN or Cloud Armor), `LoadBalancer` is created as `ClusterIP`, so the Gateway is the only public entry. |
| `workload_type` | `null` | **No** | `Deployment` or `StatefulSet`. See Lab 7. |
| `termination_grace_period_seconds` | `30` | Yes | SIGTERM → SIGKILL grace period (0–3600). |
| `enable_network_segmentation` | `false` | **No** | Creates the NetworkPolicy `<PREFIX>-namespace-isolation` restricting ingress and egress. |
| `gke_cluster_name` | `""` | **No** | Target cluster; empty = discover the Services_GCP cluster. |
| `namespace_name` | `""` | **No** | Explicit namespace; empty = `SERVICE`. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | `ClientIP` (sticky per client IP) or `None`. |
| `deployment_timeout` | `1800` | Yes | How long the apply waits for the rollout to finish. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Step 2 — Apply

Creates one NetworkPolicy; the pod template changes (grace period), so Dolibarr restarts (about half a minute without an answer). 5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Dolibarr can still reach the database through the proxy and the NFS share, and the public path still works
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                                   # 200 (the login page)
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r \
  '$m = new mysqli(getenv("DOLI_DB_HOST"), getenv("DOLI_DB_USER"), getenv("DOLI_DB_PASSWORD"), getenv("DOLI_DB_NAME")); echo $m->query("select 1")->fetch_row()[0], PHP_EOL;'   # 1
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls /var/www/documents        # still readable over NFS
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges, DNS, the Cloud SQL instance's private IP, the NFS server and Redis.

#### Explore further

- Start a throwaway pod in another namespace and try to reach Dolibarr directly — it should time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`.
- Read the egress rules and note the Cloud SQL rule targets the instance's real private IP.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy = "RollingUpdate"` briefly runs two Dolibarr pods on the same NFS share and database during an update, one with the new files and one with the old. The field's form text says it is *"Not referenced"*; it is — the wrapper forwards it to the foundation. The inferred `Recreate` avoids exactly that; override it only if you accept the overlap. Check the result with `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Move Dolibarr's data root, `/var/www/documents`, from the shared NFS share to a per-pod persistent block disk by switching the workload to a StatefulSet, and prove the documents survive a pod replacement.

**You will:** turn NFS off and the PVC on at the same path · convert the Deployment to a StatefulSet with a 10 GiB HDD PVC · upload a document, delete the pod, and find it again in the replacement.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk (kept until you delete it) · **Prerequisites / external setup:** none. **This lab starts the data root empty** — see Step 2.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | `true` adds a per-pod PVC template and auto-selects `StatefulSet` (plan fails if `workload_type = "Deployment"`). |
| `stateful_pvc_size` | `"10Gi"` | Yes | PVC size, e.g. `"10Gi"` — required when enabled (plan-time check). |
| `stateful_pvc_mount_path` | `"/var/www/documents"` | **No** | Filesystem path inside each pod container where the per-pod PVC is mounted. Dolibarr persists uploaded documents, generated PDFs, and its config under /var/www/documents — set stateful_pvc_enabled = true to keep that data across pod restarts (auto-selects a StatefulSet). (e.g., '/var/www/documents') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. Determines the disk type and access mode. Leave null to use the cluster's default StorageClass. For GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) is the default. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates `<SERVICE>-headless` (`clusterIP: None`) for stable per-pod DNS. |
| `stateful_pod_management_policy` | `null` | Yes | `OrderedReady` or `Parallel`. |
| `stateful_update_strategy` | `null` | Yes | `RollingUpdate` or `OnDelete`. |
| `stateful_fs_group` | `0` | Yes | Pod `fsGroup`: Kubernetes makes the volume group-writable for this GID and adds it to every container's groups, so a non-root app can write. |

#### Step 1 — Configure

The module already carries the right path for this: `stateful_pvc_mount_path` defaults to
`/var/www/documents`, the same path as `nfs_mount_path`. One path can have only one volume — the
plan fails with *"A container cannot mount two volumes at one path"* if both are on — so NFS must
be switched off in the same update:

```hcl
enable_nfs                     = false                 # free /var/www/documents for the PVC
stateful_pvc_enabled           = true                  # auto-selects a StatefulSet
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/var/www/documents"  # the default — Dolibarr's data root
stateful_pvc_storage_class     = "rad-hdd-rwo"            # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 33                    # read the web-server group first — see below
```

Read the group Apache writes as before you apply; the 2026-09-10 baseline recorded `install.lock`
owned by `www-data:www-data`, but the numeric ID was not recorded:

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- id www-data
```

#### Step 2 — Apply

The form warns: `stateful_pvc_enabled` (and with it the workload type) is not update-safe. The
Deployment `$SERVICE` is **destroyed** and a StatefulSet `$SERVICE` is created, so expect a short
outage. ~10 minutes. Then:

```bash
export WL="sts/$SERVICE"
```

**The new disk is empty.** Nothing copies the NFS share to it, so the documents, generated PDFs
and `install.lock` you had on NFS are not there. With `install.lock` gone the image's installer
runs again on start against a database that is already installed — the same situation the
2026-09-10 baseline recorded before its fix (the app came back and served normally, but the
installer had re-run). Do this lab on a fresh deployment, or copy the share's contents first
(`kubectl cp` out of the old pod, then into the new one) if you want to keep them.

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 33
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /var/www/documents          # a block device, not NFS
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -l /var/www/documents/install.lock

# Persistence: attach a document in Dolibarr (for example to a third party), then
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'find /var/www/documents -type f -newer /var/www/documents/install.lock | head'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'find /var/www/documents -type f -newer /var/www/documents/install.lock | head'   # same files
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # 200 once the pod is Ready again (~5 min)
```

Open the document in Dolibarr again after the replacement. *The StatefulSet, PVC and
write–restart–read were verified on `App_GKE`,
Group 7; Dolibarr's documents on a PVC have not been tested — the 2026-09-10 baseline proved the
same survival test on the NFS share instead (Lab 13).*

#### Explore further

- Leave `enable_nfs = true` and apply: the plan fails on the shared path, before anything changes.
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails.
- Raise `min_instance_count` and `max_instance_count` to 2 with this layout: the second pod `$SERVICE-1` gets its **own**
  empty PVC, so each replica sees different documents and its own installer state. Per-pod storage
  is not shared storage — for more than one replica, NFS (the default) is the right layout.

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- Changing `stateful_pvc_storage_class` later affects only new PVCs; existing disks keep their class with no plan diff.
- The default class `standard-rwo` is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on lab projects; scaling to zero **keeps** PVCs.
- With NFS off and Redis on, `redis_host` must be set: the default Redis host is the NFS server (Lab 15).
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a provider bug). The change has usually landed: run **Update** again unchanged; it completes.

#### Revert

```hcl
enable_nfs                     = true
stateful_pvc_enabled           = null       # back to Deployment
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/var/www/documents"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = 0
```

The StatefulSet is replaced by a Deployment on the NFS share (`export WL="deploy/$SERVICE"`); the
share still holds whatever was there before the lab, and anything written to the PVC stays on the
PVC. **PVCs are not deleted with the StatefulSet** — remove them to stop paying:
`kubectl delete pvc data-$SERVICE-0 -n "$NS"`.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, sized so normal rollouts still fit.

**You will:** create a ResourceQuota with headroom · read live usage against it · see the plan reject a bare-integer memory value.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates the ResourceQuota `app-quota` in the namespace. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests across all pods (empty = no limit). |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits; ≥ requests. |
| `quota_memory_requests` | `""` | Yes | Total memory requests. **Binary suffix required** — a bare integer means bytes and is rejected at plan time. |
| `quota_memory_limits` | `""` | Yes | Total memory limits; ≥ requests. Binary suffix required. |

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

The object-count caps (`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`) are not on this
module's form and the wrapper does not pass them on, so the quota covers CPU and memory only.

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Expected: `Used` shows the running pod(s) — app plus proxy sidecar — well under `Hard`. *Verified on `App_GKE`, Group 8; not re-run on Dolibarr.*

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

> **Objective:** Keep the app serving through voluntary disruptions such as Autopilot node upgrades, and spread replicas across failure domains.

**You will:** run two replicas with a PDB that allows exactly one eviction · add topology spread constraints and see them on the pod spec · learn which PDB values block drains forever.
**Time:** 20 min · **Cost:** a second pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | Yes | Creates a Kubernetes PodDisruptionBudget (PDB) that limits how many pods can be simultaneously unavailable during voluntary disruptions such as node upgrades or cluster maintenance. Prevents the application from becoming fully offline during rolling operations. Disabled by default because the default max_instance_count is 1, and a PDB with min_available equal to the replica count permanently blocks node drains. |
| `pdb_min_available` | `"1"` | Yes | Count or percentage that must stay up. A number must be strictly below `max_instance_count` (plan-time check). |
| `enable_topology_spread` | `false` | Yes | Adds zone and node `topologySpreadConstraints` to the pod spec. |
| `topology_spread_strict` | `false` | Yes | `true` = `DoNotSchedule` (pods can stay Pending); `false` = `ScheduleAnyway`. |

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

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Verified on `App_GKE`, Group 9 (after a provider-bug retry); not re-run on Dolibarr.*

#### Explore further

- Set `pdb_min_available = "50%"` with `min_instance_count = 1`: `ALLOWED DISRUPTIONS` is `0` — 50% of one replica rounds up to one, so a single pod can never be evicted voluntarily.
- Set `pdb_min_available = "5"` with `max_instance_count = 5`: the plan fails — a PDB requiring every replica would block node drains permanently.
- `topology_spread_strict = true` with two replicas usually still schedules on Autopilot; with more replicas than zones, watch for `FailedScheduling` events.

#### Watch out for

- A PDB whose minimum equals the replica count blocks every drain and GKE upgrade. Keep a margin.
- `pdb_min_available = "1"` on a single replica allows zero disruptions; that is why the module skips the PDB when `max_instance_count` is 1.

#### Revert

```hcl
min_instance_count     = 1
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a pod is started, alive and ready, and add synthetic and metric-based monitoring.

**You will:** set probe timings and see them on the live pod · create an uptime check against the default `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness **and** readiness probes (same fields; defaults 15/5/30/3). When the Gateway is active (Labs 19–21) it also drives the load balancer's `HealthCheckPolicy`. When App_GKE is deployed directly this is the live variable. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe: `type` (`HTTP`/`TCP`), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (3). |
| `uptime_check_config` | see `variables.tf` | **No** | Cloud Monitoring uptime check: `enabled`, `path`, `check_interval` (`"60s"`), `timeout` (`"10s"`). Created only when there is a stable public host (see Watch out). |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe, which determines when the Dolibarr container is ready to receive traffic after starting. Kubernetes will not route requests to the pod until this probe succeeds. Dolibarr requires a generous failure_threshold to allow time for the database connection and initial setup on first boot. Example: &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe, which periodically checks whether the running Dolibarr container is healthy. If the probe fails failure_threshold consecutive times, Kubernetes restarts the container. The '/' path (login page) confirms Dolibarr is serving requests. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3 }. |

#### Step 1 — Configure

**Which probe fields are live on this module.** Dolibarr's probes come from `startup_probe` and
`liveness_probe`, which the Dolibarr application configuration hands to the foundation.
`liveness_probe` drives the liveness **and** readiness probes, and the Gateway's
`HealthCheckPolicy` mirrors it. `startup_probe_config` and `health_check_config` are declared and
forwarded but the foundation does not read them while the application configuration supplies
probes, so changing them applies green and changes nothing on the pod. The defaults:

- `startup_probe` — **TCP** on port 80, every 3 s, 100 failures allowed (five
  minutes). Its `path = "/"` is ignored because the type is TCP.
- `liveness_probe` — **HTTP** `GET /` (the login page), **300 s** initial delay, 60 s timeout,
  every 60 s, 3 failures.

Shorten the readiness wait once your deployment has installed, and add monitoring:

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"         # the login page: public, returns a literal 200
  initial_delay_seconds = 60
  timeout_seconds       = 10
  period_seconds        = 30
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"           # Dolibarr's unauthenticated login page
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

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: httpGet /, initialDelaySeconds 60, timeoutSeconds 10, periodSeconds 30, failureThreshold 5
# startup:            tcpSocket 80, initialDelaySeconds 30, periodSeconds 15, failureThreshold 20
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions. *Verified on `App_GKE`, Group 10 — the module-level `liveness_probe` wiring is the Foundation's default path; not re-run on Dolibarr.*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the pod's probes do not change — read them back as above. That is the inert field, demonstrated.
- Break the liveness probe on purpose (`liveness_probe.path = "/nope"`): a path that does not exist returns a non-200, kubelet restarts the container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts climbing. Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check (which needs a literal 200). Dolibarr's `/` returned 200 at the pod IP in the 2026-09-10 baseline because the schema was installed, so there is no installer redirect. Keep it that way: do not point the probe at a page that requires sign-in, which redirects.
- An uptime check on a slow-booting app alerts during every restart while the pod waits out its readiness delay.

#### Revert

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"
  initial_delay_seconds = 300
  timeout_seconds       = 60
  period_seconds        = 60
  failure_threshold     = 3
}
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
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs `<SERVICE>-<name>`. Fields: `name`, `image`, `command`, `args`, `script_path`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `mount_nfs`, `mount_gcs_volumes`, `depends_on_jobs`, `execute_on_apply`, `needs_db` (default true), `needs_secrets` (default true). Your jobs run alongside the built-in ones; the same name replaces one. |
| `cron_jobs` | `[]` | Yes | CronJobs `<SERVICE>-<name>`: `schedule` (UTC), `image`, `command`, `args`, resources, `concurrency_policy` (`Forbid`), history limits, `suspend`, `mount_nfs`, `mount_gcs_volumes`, `script_path`. |
| `additional_services` | `[]` | **No** | Extra Deployments + Services `<SERVICE>-<name>` in the namespace. The app gets `<NAME>_URL = http://<SERVICE>-<name>:<port>` (or `output_env_var_name`). Fields include `image`, `port`, `env_vars`, `secret_env_vars`, resources, scaling, `persistent_volume`, probes. Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create Dolibarr Database and User"
    image            = "mysql:8.0-debian"
    script_path      = "../Dolibarr_Common/scripts/db-init.sh"
    execute_on_apply = true
    max_retries      = 3
    timeout_seconds  = 600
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

*Verified on `App_GKE`, Group 11; `needs_db` / `needs_secrets` reach the foundation on this wrapper; not re-run on Dolibarr.*

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init` and `dolibarr-install`. A job with the same name **replaces** the built-in one, so it must do the same work. `script_path` is resolved relative to the foundation's directory, hence `../Dolibarr_Common/…`.
- Dolibarr ignores `NGINX_URL`; the sibling only demonstrates the injected URL.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []          # the module's own db-init comes back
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
| `enable_cicd_trigger` | `false` | Yes | Creates a Cloud Build GitHub connection and a trigger that builds and deploys on push. Requires `github_repository_url` (plan-time check). |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | PAT used to create the connection on the first apply; stored in Secret Manager (`secret-<SERVICE>-github-token`) and reused. |
| `github_app_installation_id` | `""` | Yes | Cloud Build GitHub App installation (preferred for organisations). |
| `cicd_trigger_config` | see `variables.tf` | Yes | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **No** | Replaces direct deploys with a Cloud Deploy pipeline. Requires `enable_cicd_trigger` (plan-time check). |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Stages: `name`, `target_name`, `namespace` (default `<SERVICE>-<stage>`), `cluster`, `project_id`, `region`, `require_approval`, `auto_promote`. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` is not on this module's form and the wrapper does not pass it on, so
the foundation's own default, `ALWAYS_ALLOW` (every image runs), always applies.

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

*Verified on `App_GKE`, Group 12; not re-run on Dolibarr.*

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster.

#### CI/CD walkthrough (read-only unless you have a repository)

Dolibarr is a custom build, so a CI/CD trigger fits naturally: put the wrapper `Dockerfile` and `entrypoint.sh` from the Dolibarr configuration's `scripts/` directory in your repository (with any changes of your own), and every push rebuilds and rolls out the image. With a repository and token you would set:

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

> **Objective:** Prove that Dolibarr's data root is on the shared NFS share and that a document survives a pod replacement — the exact test that found this module's storage defect — and see why NFS also provides Redis.

**You will:** read back the mount at `/var/www/documents` · upload a document, replace the pod, and read it back · see what moving the mount would do.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Mounts the Services_GCP NFS share (app-scoped subtree `/share/<SERVICE>`) into the pod and Jobs that ask for it. Also makes the default Redis host available. |
| `nfs_mount_path` | `"/var/www/documents"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Must be '/var/www/documents': that is Dolibarr's own data root (dolibarr_main_data_root in the generated conf.php) and the path the upstream image declares as a VOLUME, holding uploaded documents, generated PDFs, the ECM tree and install.lock. The earlier default '/var/lib/dolibarr' is a directory the image never writes to, so the share stayed empty while all real data sat on the container's ephemeral disk and was lost on every restart -- verified by replacing the pod: a planted document vanished and install.lock was regenerated, re-running the installer against a populated database. Only used when enable_nfs is true. (e.g., '/var/www/documents') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Kubernetes volume name for the mount. |
| `nfs_instance_name` | `""` | **No** | Use a specific NFS VM instead of discovering one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for an inline NFS VM (standalone deployments only). Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

#### Step 1 — Configure

Nothing to change: the default mount is already the right one. Confirm the form shows

```hcl
enable_nfs      = true
nfs_mount_path  = "/var/www/documents"   # Dolibarr's data root — leave it here
nfs_volume_name = "nfs-data-volume"
```

(`job_active_deadline_seconds`, which the foundation lab sets here, is not on this module's form
and the wrapper does not pass it on; the foundation default of 3600 seconds applies.)

**Why this path.** Dolibarr writes uploaded documents, generated PDFs and `install.lock` under its
data root, `dolibarr_main_data_root`, which its generated `conf.php` sets to `/var/www/documents`;
the upstream image also declares that directory as a `VOLUME`. The module used to mount the share
at `/var/lib/dolibarr`, a directory Dolibarr never writes to.

#### Step 2 — Apply

No update is needed; go straight to Verify.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /var/www/documents   nfs-data-volume
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /var/www/documents      # an NFS filesystem (server:/share/<SERVICE>)
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -l /var/www/documents      # the baseline recorded install.lock, users/ and initdb.log here

# Persistence: attach a document in Dolibarr (for example to a third party), then
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'find /var/www/documents -type f -newer /var/www/documents/install.lock | head'
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'md5sum /var/www/documents/install.lock'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'find /var/www/documents -type f -newer /var/www/documents/install.lock | head'   # same files
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'md5sum /var/www/documents/install.lock'                                          # same checksum

kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # REDIS empty: Redis is off by default
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

An unchanged `install.lock` matters as much as the document: if it is regenerated, the installer
ran again against your populated database. *Verified in the 2026-09-10 baseline: with the share at `/var/www/documents` a planted document
survived a pod replacement with an identical md5 and `install.lock` persisted; with the old path a
document vanished and `install.lock` was regenerated. The NFS mount mechanics are verified on
`App_GKE`, Group 13.*

#### Explore further

- **See the old failure without breaking your data** — read, do not apply: setting
  `nfs_mount_path` to any other directory gives you a healthy, mounted, *empty* share while
  `/var/www/documents` falls back to the pod's ephemeral disk. Everything in Task 2 still looks
  fine; only a write–restart–read shows the loss.
- Set `enable_nfs = false` while `enable_redis = true` and no `redis_host`: the plan fails, because the default Redis host **is** the NFS server.
- With `enable_nfs = false` (and no PVC — Lab 7) the inferred strategy becomes `RollingUpdate` and Dolibarr's data root is on ephemeral disk: documents are lost on every restart. Do not run it that way.

#### Watch out for

- Mount the share where the app **actually writes**. For Dolibarr that is `/var/www/documents`. A mount at the wrong path gives you a healthy, empty share while the data stays on the pod's ephemeral disk — only a write–restart–read proves it.
- Two replicas share this one share and the same `install.lock`; that is the supported multi-pod layout (a per-pod PVC in Lab 7 is not).

#### Revert

Nothing to revert. The share keeps Dolibarr's documents; it is removed when the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Master switch for the buckets in `storage_buckets`. |
| `storage_buckets` | see `variables.tf` | **No** | Buckets named `gcs-<SERVICE>-<name_suffix>`: `location`, `storage_class`, `force_destroy` (default **true**), `versioning_enabled`, `lifecycle_rules`, `public_access_prevention`, `uniform_bucket_level_access`, `cors`. **Removing an entry destroys that bucket and its objects.** |
| `gcs_volumes` | `[]` | **No** | GCS Fuse mounts: `name`, `bucket_name` (empty = the `storage_buckets` entry whose `name_suffix` equals `name`), `mount_path`, `readonly`, `mount_options` (default `implicit-dirs`, `stat-cache-ttl=60s`, `type-cache-ttl=60s`). |
| `manage_storage_kms_iam` | `false` | **No** | Creates (or reuses) a KMS keyring and `storage-key`, grants the GCS service agent access, and sets CMEK as the buckets' default key. |
| `enable_artifact_registry_cmek` | `false` | **No** | Creates an Artifact Registry key; it is applied only to a registry this module creates itself, which it does not do on a Services_GCP foundation. |
| `max_images_to_retain` | `7` | Yes | Image retention guard — only for a module-created registry; no effect on the shared Services_GCP registry. |
| `delete_untagged_images` | `true` | Yes | Same scope as above. |
| `image_retention_days` | `30` | Yes | Same scope as above. |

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
  # writable by Dolibarr's web-server user (www-data) — read it first (see below)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

Before you apply, read the numeric IDs of `www-data` — the owner of the files Dolibarr writes, as recorded in the 2026-09-10 baseline — and put them in place of `<uid>` / `<gid>`: `kubectl exec -n "$NS" "$WL" -c "$APP" -- id www-data`.

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket and possibly a KMS key are created, and the pod is recreated with the Fuse sidecar. ~8 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves it. *Verified on `App_GKE`, Group 14 (as uid 999); not re-run on Dolibarr.*

The `storage_buckets` list above **replaces** the default `data` bucket entry; restate `{ name_suffix = "data" }` if you want to keep it. The Dolibarr configuration's own `dolibarr-documents` bucket is added separately and stays. Nothing mounts or writes to it — Dolibarr's documents go to the NFS share (Lab 13).

Do **not** mount a bucket over `/var/www/documents`. A GCS Fuse mount does not give the file
locking and rename behaviour a PHP application's data directory expects, and it would also
collide with the NFS mount at the same path.

#### Explore further

- Remove the `uid`/`gid`/mode options and write again. On a Deployment the mount is then owned by root and a non-root process typically gets `Permission denied` — the GKE Fuse driver does not default to a writable owner for non-root users. (On a StatefulSet with `stateful_fs_group` set, the fsGroup makes it group-writable instead — that is how it worked in testing.)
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
storage_buckets        = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** Point the app at a Redis server and understand exactly which variables the module injects, with and without a password.

**You will:** change the Redis port · set `redis_auth` and see `REDIS_URL` disappear and `REDIS_AUTH` appear as a secret.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none. Redis is **off** by default for Dolibarr, and this lab inspects only what the module injects — see the note below on whether Dolibarr uses it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis as the Dolibarr object cache backend. When true, configure redis_host and redis_port to point to your Redis instance. Strongly recommended for production Dolibarr deployments to reduce database load and improve page load times via persistent object caching. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server used by Dolibarr for object caching. Required when enable_redis is true. Leave empty to use the default Redis configuration. Override with an external Redis host such as a Memorystore instance. (e.g., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. Must match the port configured on the Redis instance. Dolibarr uses this to connect for object cache operations. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

```hcl
enable_redis = true                        # off by default for Dolibarr
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Step 2 — Apply

**Update**. The explicit-secrets Secret is updated and the pod rolls. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

With `enable_redis = true` and no password, `REDIS_URL=redis://<nfs-ip>:<port>` is present and `REDIS_AUTH` absent; the baseline has none of these. *Verified on `App_GKE`, Group 15; not re-run on Dolibarr.*

**Does Dolibarr use it?** No, as far as the module is concerned. The foundation injects the
`REDIS_*` variables, but nothing in the Dolibarr configuration, its wrapper image or its start
command reads them, and the Dolibarr configuration accepts `enable_redis`, `redis_host` and
`redis_port` without using them. The form text — *"Enables Redis as the Dolibarr object cache
backend … persistent object caching"* — describes WordPress's object-cache plugin, not Dolibarr.
Turning Redis on here adds environment variables and nothing else; this lab is about the
foundation's injection, not a Dolibarr feature.

#### Explore further

- Set `enable_redis = false`: all `REDIS_*` variables disappear. That is Dolibarr's default.
- Point `redis_host` at a Memorystore instance's private IP (`gcloud redis instances list --region="$REGION"`) for a managed Redis.

#### Watch out for

- An app that reads `REDIS_URL` must build it itself once `redis_auth` is set, because the module stops composing a URL rather than embed the password in it.
- Pointing `redis_host` at a non-existent address deploys fine and fails only inside the app. With network segmentation (Lab 6) on, the NetworkPolicy allows egress to the configured Redis host.

#### Revert

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** find Dolibarr's real MySQL identity, understand the five `DOLI_DB_*` aliases that
> make Dolibarr able to connect at all, and rotate the database password with a planned restart.

**You will:** confirm which variables really name the database · read the aliases and learn which
one Dolibarr ignores · enable automatic rotation and run one rotation end to end.
**Time:** 35 min · **Cost:** small (a Cloud Run rotation job, dispatcher and Eventarc trigger) ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | **No** | Cloud SQL database engine to provision. Dolibarr supports MySQL. Use 'MYSQL' or 'MYSQL_8_0' for version-pinned deployments, or 'NONE' to skip database provisioning. |
| `application_database_name` | `"dolibarr"` | Yes | Name of the database to create within the Cloud SQL instance. Injected into Dolibarr as the DB_DATABASE environment variable. Only used when database_type is not 'NONE'. (e.g., 'dolibarr', 'dolibarr_production') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"dolibarr"` | Yes | Username of the database user created for the Dolibarr application. Injected into the application as the DB_USERNAME environment variable. Only used when database_type is not 'NONE'. (e.g., 'dolibarr', 'dolibarr_svc') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length of the generated password (16–64). **Changing it on a running deployment breaks DB authentication** until the `db-create` job is re-run. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Only applies when database_type is a PostgreSQL variant (e.g., 'POSTGRES', 'POSTGRES_15'). |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database. Only used when enable_postgres_extensions is true and database_type is a PostgreSQL variant. (e.g., ['postgis', 'uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins listed in mysql_plugins after the database is provisioned. Only applies when database_type is a MySQL variant (e.g., 'MYSQL', 'MYSQL_8_0'). |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database. Only used when enable_mysql_plugins is true and database_type is a MySQL variant. (e.g., ['audit_log', 'validate_password']) |
| `enable_auto_password_rotation` | `false` | Yes | Deploys a rotator Cloud Run Job `<SERVICE>-pw-rotator`, a dispatcher service and an Eventarc trigger fired by the secret's rotation schedule (`secret_rotation_period`). |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds the rotator waits after adding the new secret version before disabling the old one. |
| `db_host_env_var_name` | `"DOLI_DB_HOST"` | Yes | Additional environment variable name to expose the database host alongside the standard DB_HOST. (e.g., 'DB_HOSTNAME') |
| `db_name_env_var_name` | `"DOLI_DB_NAME"` | Yes | Additional environment variable name to expose the database name alongside the standard DB_NAME. (e.g., 'DB_DATABASE') |
| `db_password_env_var_name` | `"DOLI_DB_PASSWORD"` | Yes | Additional env var name to expose the database password secret alongside the standard DB_PASSWORD. Set by wrapper modules for applications that expect a non-standard name. (e.g., 'DOLI_DB_PASSWORD') |
| `db_port_env_var_name` | `"DOLI_DB_PORT"` | Yes | Additional environment variable name to expose the database port alongside the standard DB_PORT. (e.g., 'DB_PORT_NUMBER') |
| `db_user_env_var_name` | `"DOLI_DB_USER"` | Yes | Additional environment variable name to expose the database user alongside the standard DB_USER. (e.g., 'DB_USERNAME') |

**You can leave the aliases alone.** Dolibarr reads `DOLI_DB_*`, not the foundation's `DB_*` names.
The image's entrypoint copies `DB_*` onto the `DOLI_DB_*` names at every start, so Dolibarr connects
with or without these fields. They matter only with `container_image_source = "prebuilt"`, which has no
such entrypoint. `DOLI_DB_PORT` is not a name Dolibarr reads (that is `DOLI_DB_HOST_PORT`).

**Fields that do not name anything.** `application_database_name` and
`application_database_user` (default `dolibarr`) do not choose the names: the foundation always
names the database and user after the service, and `printenv DOLI_DB_NAME` in the pod shows the
real name. The `postgres_extensions` pair is for PostgreSQL only. `mysql_plugins` installs MySQL
server plugins; Dolibarr needs none. `database_type` must stay MySQL: the Dolibarr configuration
sets `DOLI_DB_TYPE=mysqli` and its `db-init` job uses the MySQL client, so although the form
offers `POSTGRES`, choosing it provisions a database Dolibarr is not configured to use.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Step 2 — Apply

**Update**. Creates the rotation job `<service>-pw-rotator`, a dispatcher service, an Eventarc
trigger and a dedicated rotator service account. About 8–15 minutes.

#### Step 3 — Verify

```bash
# The real database identity, and the aliases (the host points at the proxy sidecar)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DOLI_DB_NAME $DOLI_DB_USER $DB_HOST=$DOLI_DB_HOST $DOLI_DB_PORT"; printenv | cut -d= -f1 | grep -E "^(DB_PASSWORD|DOLI_DB_PASSWORD)$"'
# <service-derived name> <service-derived name> 127.0.0.1=127.0.0.1 3306, plus both password names
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

On GKE the host is `127.0.0.1`, the Cloud SQL Auth Proxy sidecar in the pod. *The aliases were
verified on `Odoo_GKE` (Group 16) and `App_GKE` (Group 16); Dolibarr connecting through them was verified in the 2026-09-10 baseline, which signed in and loaded database-backed admin pages.*

Now run one rotation, then restart Dolibarr yourself:

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-${SERVICE}$" --format="value(name)" --limit=1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

sleep 150    # the Kubernetes Secret follows Secret Manager within ~2 minutes
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"     # 200 once the new pod is Ready
```

Then **sign in** and open a database-backed page: a 200 from the login page alone does not prove
the new password is in use. Dolibarr's installer also writes the connection settings into its
`conf.php` at install time; whether a restart picks the new password up from the environment has
not been tested. The rotation itself was verified on PostgreSQL (`Odoo_GKE`, Group 16, after fixes). On Cloud SQL for MySQL the rotation has not been tested; the [WordPress lab](Wordpress_GKE.md) describes the
same path. Treat the MySQL rotation as *code only* for Dolibarr.

#### Explore further

- Compare fingerprints, not values, to see the Kubernetes Secret follow Secret Manager:
  `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum`
  against the `DB_PASSWORD` key of the synced Secret (`kubectl get secret -n "$NS"`).
- Set `application_database_name = "labdolibarr"` and confirm `printenv DOLI_DB_NAME` does not
  change and no such database appears (`gcloud sql databases list --instance="$INSTANCE"`).

#### Watch out for

- **Restart after a rotation**, then sign in. A pod keeps the password it started with; once the
  old password is disabled, database work fails until the pod restarts with the new one.
- **Do not change `database_password_length` on a running deployment.** It writes a new password to
  Secret Manager while the database keeps the old one, and the old secret version is destroyed —
  connections fail until the database setup job is re-run (Task 3). Rotation is the supported way
  to change the password.
- Rotation never touches the administrator password (`DOLI_ADMIN_PASSWORD`) or
  `DOLI_INSTANCE_UNIQUE_ID` (Task 6 notes).

#### Revert

`enable_auto_password_rotation = false`, then apply. The rotation job, dispatcher, trigger and
rotator account are removed; the database keeps the most recent password, which matches the
latest secret version.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the database export, take a backup on demand, and know how to restore it.

**You will:** move the backup CronJob schedule and retention · run an export now and find the file in the backup bucket · walk through (or run) a restore of that export.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none for the export. Dolibarr ships **no** sample `backup.sql` (its scripts directory holds only `db-init.sh`, the Dockerfile and `entrypoint.sh`), so a restore uses an export you take here, and it **restores over the live database**.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron (UTC) of the export CronJob `<SERVICE>-db-export`. |
| `backup_retention_days` | `7` | Yes | Days the backup job keeps its archives in `gcs-<SERVICE>-backups`: after a new backup is complete it removes older ones and keeps the newest three. Not a bucket lifecycle rule. |
| `enable_backup_import` | `false` | **No** | Runs the import Job `<SERVICE>-db-import`, restoring `backup_file` **over the live database**. Requires a database and a `backup_file` (plan-time checks). |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | A bare **filename** in the backup bucket — the module builds the `gs://` URI itself. |
| `backup_format` | `"sql"` | Yes | `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. The CronJob schedule and the backup job's retention setting are updated in
place; the workload is not touched. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
kubectl logs -n "$NS" job/lab-export-now --all-containers | tail -5
gcloud storage ls -r -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

*The schedule, retention and export were verified on `App_GKE` (Group 17) against
PostgreSQL. The MySQL export on GKE has not been tested — code only for
Dolibarr.* Download the file and check it contains Dolibarr's tables (they are prefixed
`llx_`, for example `llx_societe` and `llx_user`) before you rely on it.

**Restore (optional, lab deployments only).** Copy the export's name (its path inside the bucket)
and apply a second update:

```hcl
enable_backup_import = true            # restore once during this apply
backup_source        = "gcs"
backup_file          = "<path-inside-the-backups-bucket>"   # not a gs:// URI
backup_format        = "sql"           # match the file: sql, gz, tar, tgz …
```

Then confirm with `kubectl logs -n "$NS" job/"$SERVICE"-db-import --all-containers`, and set `enable_backup_import = false`. The same file is not restored twice: a note in the backups bucket stops it. The import path was verified on
`App_GKE` with PostgreSQL; on MySQL it is *code only*.

#### Explore further

- Try `enable_backup_import = true` with `backup_file = ""`: the plan fails.
- Move an existing Dolibarr in: upload a `mysqldump` of it to the backups bucket and restore it as above, and copy its documents directory onto the NFS share (`/var/www/documents`). Restoring the database without the documents leaves records pointing at files that are not there. Restoring a dump from another version is *code only*.

#### Watch out for

- An import never replaces the data of a running site by itself: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Restore into a new site. To replace the data on purpose, make the one-time permission that the error names; everything saved since the backup is then lost. The same file is not restored twice: a note in the backups bucket stops it. Set `enable_backup_import = false` once the restore has run.
- An import **restores over the live database**. Take an export first.
- The export holds the database only. Dolibarr's documents, generated PDFs and `install.lock` live on the NFS share (Lab 13), which no module backup covers — copy them separately if you need them.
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

> **Objective:** Run your own SQL scripts, in a guaranteed order, against the app database during deployment.

**You will:** stage two scripts whose order matters · run them as the app user · read the Job log proving the order.
**Time:** 20 min · **Cost:** negligible · **Prerequisites / external setup:** a GCS bucket you create (Step 1). The module grants the workload service account read access to it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs the Job `<SERVICE>-custom-sql-scripts`, executing every `.sql` file under the prefix in lexicographic order. Requires a database, a bucket and a path (plan-time checks). |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket holding the scripts; the module grants `roles/storage.objectViewer` on it to the workload SA. |
| `custom_sql_scripts_path` | `""` | Yes | Prefix inside the bucket; an empty value is refused because it would silently run nothing. |
| `custom_sql_scripts_use_root` | `false` | Yes | Run as the root DB user (for `CREATE EXTENSION`, roles…) instead of the app user. |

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

*The ordering and log lines above were verified on `App_GKE` (Group 18) against PostgreSQL; the MySQL custom-SQL path has not been tested — code only for Dolibarr.* The two scripts are plain SQL that MySQL accepts. Check the table from the app: `kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r '$m=new mysqli(getenv("DOLI_DB_HOST"),getenv("DOLI_DB_USER"),getenv("DOLI_DB_PASSWORD"),getenv("DOLI_DB_NAME")); echo $m->query("select count(*) from lab_order_check")->fetch_row()[0], PHP_EOL;'`.

#### Explore further

- Add `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) and change any script so the Job is re-created; the count grows on each run because `02` is not idempotent — design real scripts to be safe to re-run.
- `custom_sql_scripts_use_root = true` runs as the instance's root user — needed only for server-level statements, never for Dolibarr's own tables.
- Do not use custom SQL to change Dolibarr's `llx_` schema; its installer and upgrade step own it.

#### Watch out for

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

> **Objective:** Understand the Gateway API global load balancer Dolibarr is published through by default — its `nip.io` certificate, health check and static IP — and move it to your own domain.

**You will:** read back the Gateway the baseline already created · see its health check mirror Dolibarr's liveness probe · see `DOLI_URL_ROOT` follow the address · add your own domain · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods. Used to target VPC firewall rules. The default tag 'nfsserver' is required for NFS connectivity when enable_nfs is true. Add additional tags as needed for custom firewall rules. (e.g., ['allow-ingress', 'nfsserver']) Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Activates the Gateway (`gke-l7-global-external-managed`) with HTTP and HTTPS listeners and a Certificate Manager certificate. With no `application_domains`, the host is the dashed `<a-b-c-d>.nip.io` of the Gateway IP. |
| `application_domains` | `[]` | **No** | Your hostnames; each needs a DNS `A` record to the Gateway IP before the certificate can be issued. |
| `reserve_static_ip` | `true` | Yes | Reserves a static IP: `<SERVICE>-lb-ip` (regional) for a plain LoadBalancer, `<SERVICE>-gateway-ip` (global) for the Gateway. |
| `static_ip_name` | `""` | **No** | Overrides the IP resource name. Renaming releases the old address and reserves a **new** one — the IP and `nip.io` host change. |

#### Step 1 — Configure

The baseline already has the Gateway on (`enable_custom_domain = true`, `application_domains = []`,
`reserve_static_ip = true`), so start with Step 3 to read it back. To add your own domain:

```hcl
enable_custom_domain = true
application_domains  = ["erp.example.com"]    # your domain
reserve_static_ip    = true
```

#### Step 2 — Apply

**Update**. A Certificate Manager certificate for your domain is added to the Gateway's
certificate map; the Gateway IP does not change. After the apply, create an `A` record for the
domain pointing at the Gateway IP (`$GW_IP`). **`DOLI_URL_ROOT` follows the service URL**: the
foundation's `GKE_SERVICE_URL` becomes `https://erp.example.com`, so the pod restarts and the start
command exports the new value as `DOLI_URL_ROOT` before handing over to the image — browse the new
host once DNS resolves. Whether Dolibarr's installed `conf.php` takes the new root on that restart
has not been tested; check the links on the login page.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"                              # 200 — the login page
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL; tr "\0" "\n" < /proc/1/environ | grep ^DOLI_URL_ROOT='
# both https://<a-b-c-d>.nip.io (or your domain)
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. *Verified on `App_GKE`, Group 19; not re-run on Dolibarr.* The 2026-09-10 Dolibarr baseline recorded `DOLI_URL_ROOT` as `http://<ip>.nip.io` — the dotted, plain-HTTP form of the L4 LoadBalancer address — so this guide does not claim the Gateway path was measured on Dolibarr itself.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Turn the Gateway off** (`enable_custom_domain = false`): the Gateway, certificate and global IP are deleted, a regional `$SERVICE-lb-ip` is reserved, the Service becomes a `LoadBalancer`, and `DOLI_URL_ROOT` becomes `http://<ip>.nip.io` (dotted, plain HTTP) — the form recorded in the baseline. Read the new address with `kubectl get svc "$SERVICE" -n "$NS"`. Turn it back on afterwards.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags, NFS still mounted).

#### Watch out for

- Switching the Gateway on or off changes the public address: on, the regional LB IP is released; off, a new regional IP is reserved. Update DNS records and bookmarks accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host; DOLI_URL_ROOT follows
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

If you renamed the static IP, reverting re-addresses the Gateway again (new IP, new `nip.io` host,
new certificate) — re-read `HOST` and `URL` (Task 1, step 4). Remove any DNS record you created.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (the baseline default, `enable_custom_domain = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Adds `iap` to the `GCPBackendPolicy` and grants `roles/iap.httpsResourceAccessor` at **project** level to the listed identities (plus the deploying identity). |
| `iap_authorized_users` | `[]` | Yes | `user:…` or `serviceAccount:…` (a bare email gets `user:` added). |
| `iap_authorized_groups` | `[]` | Yes | `group:…`. At least one user or group is required (plan-time check). |
| `iap_oauth_client_id` | `""` | Yes | OAuth client ID. Required (plan-time check). |
| `iap_oauth_client_secret` | `""` | Yes | Stored as the Kubernetes Secret `<SERVICE>-iap-oauth`. Required (plan-time check). |
| `iap_support_email` | `""` | Yes | Support contact for the consent screen. Required (plan-time check). Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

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

Try it first **without** the client ID/secret: the plan fails with *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — and the companion check for an authorised identity. Then fill them in and **Update**. ~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Dolibarr's own login page — IAP is a second gate, not a replacement for Dolibarr accounts. A user not on the list sees an IAP access-denied page. *The plan-time guards were verified on `App_GKE` (Group 20) and the 302 to Google sign-in on `Odoo_GKE` (Group 20); not re-run on Dolibarr.*

#### Explore further

- Try `enable_cdn = true` with IAP on: the plan fails — *"Cloud CDN and IAP cannot be enabled together."*

#### Watch out for

- IAP protects only the **Gateway** path. With the Gateway on, a `LoadBalancer` Service is created as `ClusterIP`, so there is no second address (see Lab 19 *Explore further*); `service_type = "NodePort"` is not converted and is not behind IAP — don't combine them.
- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps in the same project to the same people.
- An empty allowlist is refused at plan time rather than locking everyone out.
- The Gateway health check bypasses IAP, so `/` keeps the backend healthy while users must sign in.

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

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor on the Gateway the baseline already has · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Creates the policy `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE at priorities 1000–1003; 500 req/min per IP rate-based ban at 2000; default allow) and attaches it via the `GCPBackendPolicy`. Activates the Gateway. Requires `service_type = "LoadBalancer"` or `enable_custom_domain` (plan-time check). |
| `admin_ip_ranges` | `[]` | Yes | CIDRs allowed at priority 100, ahead of the WAF rules. Also used as the VPC-SC admin access level (Lab 22). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Activates the Gateway path only. The `GCPBackendPolicy` has no CDN field, so the backend service keeps `enableCDN: false` until you enable CDN yourself. Mutually exclusive with IAP. |

#### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). The policy is created and attached to the existing Gateway backend; the address does not change. ~10 minutes.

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
# (Dolibarr answers "/" with its login page — any non-403 means the WAF let it through)
```

*Verified on `Odoo_GKE`, Group 21 — XSS/SQLi 403 after ~7 min; not re-run on Dolibarr.*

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
- CDN caching in front of an ERP can serve one user's page to another if Dolibarr's responses are cacheable; leave CDN off unless you have checked the cache headers.
- A CDN setting you add out-of-band is managed by GKE's Gateway controller, which may reset it when it reconciles the backend — re-check `enableCDN` after later updates.

#### Revert

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

The policy is detached and deleted. The Gateway stays, because `enable_custom_domain` is still `true`.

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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Verified on `App_GKE`, Group 22; not re-run on Dolibarr.*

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

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; the wrapper image is rebuilt `FROM dolibarr/dolibarr:<tag>` with Cloud Build and the pod is replaced after the `dolibarr-install` job has upgraded the database (Recreate while NFS is mounted, so expect a short gap). Back up the database and the documents first (Lab 17).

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
   curl -s -o /dev/null -w "HTTP %{http_code}\n" "$URL/"     # the login page; sign in to prove database reads
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # start, then Apache; for upgrades read job/$SERVICE-dolibarr-install
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="dolibarr"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

3. **Load-balancer view** — once the Gateway is active (Labs 19–21), **Network services → Load balancing** shows request rate, latency and backend health, and Cloud Armor decisions appear in the load balancer's request logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques, plus the failure modes observed when the App_GKE foundation was tested group by group on a live project, and Dolibarr's own.

- **The apply succeeded but there is no workload (no namespace, no pods).** The module discovers the cluster and reads its status by impersonating `resource_creator_identity`; if that impersonation is denied, the status read fails. Older versions treated that as "no cluster" and skipped every Kubernetes resource while reporting success. The module now **fails the plan** with *"Cluster '…' was discovered … but its status could not be read"* and the exact `gcloud … --impersonate-service-account` command to reproduce it. Fix the impersonation grant, or (outside the platform) use the caller identity.
- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path returns a literal 200 at the pod (Task 2, step 3).
- **Dolibarr shows a database error, or the log loops on *Waiting that SQL database is up*:** check the `DOLI_DB_*` aliases are present (Task 2; Lab 16) — without them Dolibarr tries host `mysql`. Then confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits its deadline (3600 s — `job_active_deadline_seconds` is not passed on by this wrapper) reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; raise the quota or use binary memory suffixes), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"`; an address quota (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) is exhausted — free unused addresses (`gcloud compute addresses list --filter="status=RESERVED"`).
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, test the health path at the pod — the Gateway health check needs a literal `200`, while kubelet accepts redirects. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), and misspelt object keys (dropped silently).
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug. Run **Update** again unchanged; in testing the second run completed both times.
- **Image mirror failed:** review **Cloud Build → History** (a non-existent `application_version` tag is the usual cause); the workload keeps its previous image.
- **Links or redirects point somewhere unreachable:** read `DOLI_URL_ROOT` from PID 1's environment (Task 2). It must equal `GKE_SERVICE_URL`, the public address; an empty value means the entrypoint found no service URL.
- **Gateway 503 for about half a minute at a restart:** expected — with `Recreate` the old pod stops before the new one starts.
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

### Dolibarr-specific notes for Tasks 3–6

- **The administrator password is in Secret Manager.** `DOLI_ADMIN_PASSWORD`
  (`secret-<tenant><hash>-dolibarr-admin-password`) is generated once and given to the installer
  when it creates the `admin` account. Once you change the password in Dolibarr, the secret no
  longer matches — the account lives in the database, and a backup restore brings back whatever
  password the backup had.
- **Do not change `DOLI_INSTANCE_UNIQUE_ID`.** It is generated once
  (`secret-<tenant><hash>-dolibarr-instance-id`); password rotation (Lab 16) never touches it.
  Dolibarr uses an instance key of this kind to protect stored values, so treat it like an
  encryption key: what a changed value would break has not been tested.
- **The first deploy looks slow.** The `dolibarr-install` job creates about 400 tables before the pod
  starts; follow it with `kubectl logs -n "$NS" job/$SERVICE-dolibarr-install -f`.
- **`install.lock` keeps the web installer closed.** It sits on the NFS share at
  `/var/www/documents/install.lock`; the entrypoint and the setup job write it again if it is missing.
- **Which database was used.** The pod's first log line is `[dolibarr] database … on 127.0.0.1:3306`.
- **Tear-down.** Deleting the deployment deletes the database, the buckets (`force_destroy`) and
  the NFS share's data. Export the database (Lab 17) and copy `/var/www/documents` first if you need
  the content.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose and capabilities. Used for documentation and UI display. Modify only when customising the module for your organisation. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. (e.g., 100) |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. If true, users must have sufficient credits to deploy this module. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. **Not passed on by this wrapper — no effect here.** |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. Must have the necessary IAM permissions in the target project. Override this with a project-specific service account for production deployments. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts (discovery scripts, image mirroring, NFS setup, etc.). Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | Path to the directory containing initialisation and utility scripts. Defaults to the module's built-in scripts directory when left blank. Override when providing custom scripts from a wrapper module. Not referenced — setting this variable has no effect on deployment in this application module. |
| `network_name` | `""` | Yes | Name of the VPC network to use for this deployment. Leave empty to auto-discover a single Services_GCP-managed network. Required when more than one Services_GCP-managed network exists in the project. Not referenced — setting this variable has no effect on deployment in this application module. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Cluster Selection. Strategy for choosing target cluster. (e.g., 'explicit', 'round-robin', or 'primary') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pods` | `""` | Yes | Maximum number of pods allowed in the namespace. Leave empty to apply no pod count quota. Only used when enable_resource_quota is true. (e.g., '20') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_services` | `""` | Yes | Maximum number of Kubernetes Services allowed in the namespace. Leave empty to apply no service count quota. Only used when enable_resource_quota is true. (e.g., '10') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pvcs` | `""` | Yes | Maximum number of PersistentVolumeClaims allowed in the namespace. Leave empty to apply no PVC count quota. Only used when enable_resource_quota is true and workload_type is 'StatefulSet'. (e.g., '5') Not referenced — setting this variable has no effect on deployment in this application module. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance to use. When set, the deployment targets this instance directly instead of auto-discovering one. Leave empty to auto-discover a Services_GCP-managed instance or use the inline instance created by this deployment. Not referenced — setting this variable has no effect on deployment in this application module. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance created when no existing instance is found. The deployment ID is appended to ensure uniqueness across deployments. (e.g., 'app-sql') Not referenced — setting this variable has no effect on deployment in this application module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet created when a Services_GCP VPC exists but no GKE cluster is present. Must not overlap with other subnets in the VPC. Each App_GKE deployment sharing the same VPC must use a distinct CIDR. (e.g., '10.201.0.0/24') Not referenced — setting this variable has no effect on deployment in this application module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Use 'ALWAYS_ALLOW' (default) for initial setup, 'REQUIRE_ATTESTATION' to enforce signed images, or 'ALWAYS_DENY' for lockdown. Only used when enable_binary_authorization is true and Services_GCP has not pre-configured the policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. **Not passed on by this wrapper — no effect here.** |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. **Not passed on by this wrapper — no effect here.** |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. **Not passed on by this wrapper — no effect here.** |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. **Not passed on by this wrapper — no effect here.** |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see without touching resource names, rebuild the image at a pinned Dolibarr version, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size and scale the workload with the HPA, learn which runtime settings take effect only at creation, and see that the PHP limit fields change nothing |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend & Cluster | Lock the namespace down with a NetworkPolicy, prove Dolibarr still reaches MySQL and NFS, and tune shutdown and rollout timing |
| Lab 7 — StatefulSet / PVC | Move `/var/www/documents` from the NFS share to a per-pod persistent disk and **prove** persistence with a write–restart–read |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | Keep the app available during node upgrades with a PodDisruptionBudget and spread replicas across zones |
| Lab 10 — Observability | Tune the startup and liveness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Add jobs after the `db-init` job without displacing it, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Read back the NFS share at Dolibarr's data root and prove a document survives a pod replacement |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the web-server user, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Read which Redis variables the module would inject, and why Dolibarr does not use them |
| Lab 16 — Database Backend | Find Dolibarr's real MySQL identity and its `DOLI_DB_*` aliases, and rotate the database password with a planned restart |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and walk through restoring it |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the Dolibarr database |
| Lab 19 — Access & Networking | Read back the Gateway API load balancer with its `nip.io` HTTPS certificate, add your own domain, and see how `DOLI_URL_ROOT` follows the address |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of Dolibarr with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
