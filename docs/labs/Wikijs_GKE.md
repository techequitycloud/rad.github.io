---
title: "Wiki.js on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Wiki.js on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Wiki.js on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Wikijs_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the image
build, the first deploy and the Gateway certificate; each feature lab 10–40 minutes; every lab
end to end about 8–9 hours.

Wiki.js is an open-source wiki for teams: Markdown and visual editing, page history, search and
fine-grained access control. The **Wiki.js on GKE Autopilot** module builds a custom image with
Cloud Build (`FROM requarks/wiki:2`, adding Chromium for PDF export and a small entrypoint) and
runs it as a Kubernetes **Deployment** on the shared GKE Autopilot cluster, listening on port
**3000**, with an HPA from 1 to 3 pods. It is backed by Cloud SQL for **PostgreSQL 15** through a
Cloud SQL Auth Proxy sidecar (the app reaches the database on `127.0.0.1`), and the `pg_trgm`
extension is installed in its database. It is published through a Gateway with a
Google-managed certificate on a `<a-b-c-d>.nip.io` hostname. It is a thin wrapper: the
Wiki.js-specific pieces (the Dockerfile and entrypoint, the `DB_TYPE=postgres` /
`DB_SSL=false` environment, the `db-init` job that creates the database role and database, and the
`pg_trgm` request) come from the shared Wiki.js application configuration, and everything else —
networking, secrets, jobs, backups, security and monitoring — comes from the App_GKE foundation.

**Where Wiki.js keeps its data.** Pages, page history, uploaded assets, users and site settings
all live in PostgreSQL. The module also mounts the shared **NFS** share at `/mnt/nfs`
(`enable_nfs = true`) and creates `gcs-<service>-data` and `gcs-<service>-storage` buckets, but
nothing in the module points Wiki.js at any of them, and the 2026-09-08 test found the share empty
throughout (see *What was tested*). The environment variable `HA_STORAGE_PATH = "/wiki-storage"`
that the module sets is not read by Wiki.js and that path does not exist in the container.

This lab is about operating the **GKE module and the Google Cloud platform**, not Wiki.js's
editing features. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as the administrator the deployment created. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. This module has no Group 8 (resource quota), so
  there is no Lab 8.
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
| Task 1 | 1 | Deploy Wiki.js with defaults, sign in over HTTPS, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic | 30 min | No | None |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Keep Wiki.js available during node upgrades with a PodDisruptionBudget, and learn which PDB values block drains | 20 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | See that Wiki.js writes nothing to the NFS share it mounts, prove the share itself persists, and weigh turning it off | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Turn Redis on and see exactly which variables reach the Wiki.js pod — which Wiki.js itself does not use | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | See why `pg_trgm` cannot be switched off here, which database settings are inert, add connection aliases, and run a real password rotation | 40 min | Small (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see what a restore needs | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the app database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the Gateway API load balancer Wiki.js already runs behind, move it to your own domain, and control its static IP | 30 min | Yes (global LB + IP, already in the baseline) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Wiki.js from the RAD platform, reach it over HTTPS, sign in, and
  locate every resource it provisions in the cluster and the project.
- Explain where Wiki.js keeps its data (PostgreSQL) and why the NFS share and buckets the module
  creates are not part of it.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed Kubernetes object, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use, and the ones that apply only when
  the workload is created.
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
export APP="wikijs"             # application_name (Group 3) — also the container name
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
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" \
  --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~secret-.*-${SERVICE}$" --format="value(name.basename())" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE  DBSecret=$DB_SECRET"
```

`NS`, `SERVICE`, `PREFIX` and `DB_SECRET` are empty until the first deploy has finished; re-run the
block after Task 1. Task 1 adds `HOST` and `URL` (the public HTTPS address). The Wiki.js
image is Node.js on Alpine; in-pod checks below use only `sh`, `wget` and `node` — do not count on
`python3` or `psql` being in the image.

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

What the defaults give you: one Wiki.js pod (1 vCPU / 2 GiB) autoscaled from 1 to 3 pods by an
HPA (`min_instance_count = 1`, `max_instance_count = 3`); a Deployment with the `Recreate` update
strategy (because NFS is mounted); a Cloud SQL Auth Proxy sidecar; a PostgreSQL 15 database and
user named after the service, with `pg_trgm` installed; a Gateway with a reserved global IP, a
Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); the NFS share mounted at `/mnt/nfs`; buckets
`gcs-<service>-data` (this module's `storage_buckets` default), `gcs-<service>-storage` (added by
the Wiki.js configuration) and the foundation's `gcs-<service>-backups`, none of them mounted; the
database password in Secret Manager; a nightly database-export CronJob; and a
PodDisruptionBudget. Redis is off.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Wiki.js (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. If a Wiki.js already runs on the same tenant in this project (for example the Cloud Run variant), set `tenant_id` to a different value — the two variants share a namespace on one tenant — and update `TENANT` in your shell variables. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   Wiki.js image with Cloud Build, creates the database password secret, the namespace, the
   Kubernetes Secrets synced from Secret Manager and the buckets, and runs the one-shot jobs: the
   foundation's `nfs-setup`, `db-create` and `db-extensions` (`pg_trgm`), and Wiki.js's `db-init`
   (`postgres:15-alpine` running `db-init.sh`, which creates or re-passwords the role and makes it
   owner of the database). Finally it creates the Deployment and the Gateway. Wiki.js creates its
   own schema when it first connects. A first deploy takes roughly **25–40 minutes**.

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
   echo "$URL"
   ```

   Expect a Deployment `$SERVICE` with one pod (`2/2`: Wiki.js plus `cloud-sql-proxy`), completed
   jobs `…-nfs-setup`, `…-db-create`, `…-db-extensions` and `…-db-init`, a CronJob
   `…-db-export`, a PDB, and a Gateway `${PREFIX}-gateway`. The deployment's **Outputs** show the
   same address as `service_url`.

   The Gateway is the only public entry point: with it on, the Wiki.js Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21). A fresh Gateway can return `404`/`502` or refuse TLS for
   5–15 minutes after it reports `PROGRAMMED`, and the `nip.io` certificate typically takes
   10–60 minutes to become `ACTIVE`; wait before diagnosing anything.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The project ID of a Google Cloud project into which the GCP_Services module has been deployed. All resource names, IAM bindings, and API enablement are scoped to this project. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/healthz` on port 3000 is the path of the startup, liveness and readiness probes
   and of the Gateway health check, which needs a literal `200`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthz"     # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"            # 200
   ```

   Check the probe path at the pod too, the way kubelet calls it (no redirects followed):

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
     "require('http').get('http://127.0.0.1:3000/healthz',r=>console.log(r.statusCode))"   # 200
   ```

   *The 2026-09-08 baseline recorded the GKE variant
   healthy but does not quote these responses; `/healthz` answering the probes is what keeps the
   pod Ready and the Gateway serving.* Until the certificate is `ACTIVE`, reach the pod through a
   port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 3000:80`, then
   `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/healthz`.

2. **Check what Wiki.js was told** (names only for secrets):

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in DB_TYPE DB_HOST DB_PORT DB_NAME DB_USER DB_SSL HA_STORAGE_PATH GKE_SERVICE_URL NFS_SERVER_IP REDIS_HOST; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^DB_PASS(WORD)?$"'
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'
   ```

   Expected: `DB_TYPE=postgres`, `DB_HOST=127.0.0.1` (the proxy sidecar), `DB_PORT=5432`,
   `DB_NAME` and `DB_USER` equal to the service name with hyphens as underscores (not `wikijs` —
   the module's `DB_USER`/`DB_NAME` defaults are overridden by the foundation), `DB_SSL=false`,
   `GKE_SERVICE_URL` = your `https://<a-b-c-d>.nip.io` URL, `REDIS_HOST` empty, and `DB_PASSWORD`
   among the names. Wiki.js reads its password from `DB_PASS`; the image's entrypoint copies
   `DB_PASSWORD` into `DB_PASS` at start-up, so `DB_PASS` is not in the pod spec — that is
   expected. Containers: `wikijs` and `cloud-sql-proxy`.

3. **Sign in as the administrator.** The deployment created the account with the email in `admin_email`. Read its password,
   then open `$URL/login`:

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~wikijs-admin-password" --format="value(name)" | head -1)"
   ```

   Create a page to confirm that writes work.

4. **Prove the page lives in the database, not the pod.** Restart the workload and reload your
   page:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls /mnt/nfs | wc -l; ls /wiki-storage 2>&1 | head -1'
   ```

   The page is still there and you are still signed in or can sign in again; `/mnt/nfs` holds
   `0` entries and `/wiki-storage` does not exist. *Exactly this — a page created through the
   GraphQL API surviving a rollout restart, an empty `/mnt/nfs`, and no `/wiki-storage` — was
   observed in the 2026-09-08 baseline.*

5. **See what the baseline provisioned:**

   ```bash
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate
   kubectl get hpa,pdb -n "$NS"
   kubectl logs -n "$NS" job/"$SERVICE"-db-extensions --all-containers | tail -5   # pg_trgm installed
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Expect the three buckets listed in Task 1 (nothing mounts them) and the database password
   secret `secret-<instance>-$SERVICE`. The administrator's password is in the
   secret that ends in `-wikijs-admin-password`.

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a GKE dashboard whose title carries the application display name. Google sends a verification email to new notification addresses. *Verified on `App_GKE` (Group 2); not re-run on Wiki.js.*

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
| `application_name` | `"wikijs"` | **No** | Base of every app-scoped name (`SERVICE`, namespace, database, buckets, image name). Changing it creates a brand-new deployment beside the old one with an empty database. Set it only at create time. |
| `application_display_name` | `"Wiki.js"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'Customer Portal', 'Wiki.js Knowledge Base') |
| `application_description` | see `variables.tf` | Yes | Free-text description for the platform and documentation. |
| `application_version` | `"2.5.311"` | Yes | Image tag. With `container_image_source = "custom"`, a new value triggers a Cloud Build and a rollout. |

#### Step 1 — Configure

```hcl
application_display_name = "Wiki.js (lab)"                     # shows up in the dashboard title
application_description  = "Wiki.js lab deployment"            # documentation only
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Wiki.js (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Expected: the dashboard title contains `Wiki.js (lab)`; the workload is still `$SERVICE`. The site
title Wiki.js shows in the browser is set in Wiki.js's own **Administration → General**, not by
this field. *Verified on `App_GKE` (Group 3); not re-run on Wiki.js.*

#### Explore further

- **Version bump:** set `application_version = "2.5.312"` (any new value). Watch **Cloud Build → History** for a new build, then confirm the new tag: `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. **The value only names the image tag.** The Wiki.js Dockerfile is `FROM requarks/wiki:2` with no build argument, so every build pulls whatever upstream `wiki:2` is at that moment — `application_version` does not select a Wiki.js release, and bumping it can upgrade Wiki.js to a newer 2.x even if you meant to stay put. Read the running version under **Administration → System Info** after the rollout. The pods use `imagePullPolicy: Always` for custom images, so a rebuilt image under a reused tag is still pulled.

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. If the build fails the workload keeps the previous image.
- The baseline uses the **Recreate** strategy (NFS is mounted), so a version rollout has a brief outage while the old pod stops before the new one starts.

#### Revert

```hcl
application_display_name = "Wiki.js"
application_description  = "Wiki.js - The most powerful and extensible open source Wiki software"
application_version      = "2.5.311"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many Wiki.js pods run and how big they are, and learn which runtime settings are applied only when the workload is created.

**You will:** raise the HPA floor and ceiling and watch a second pod appear · change the size of the pod and see it replaced · learn which runtime fields this module shows but does not use.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | `false` provisions the supporting infrastructure (database, storage, namespace) without the workload. |
| `container_image_source` | `"custom"` | **No** | `custom` builds with Cloud Build; `prebuilt` deploys `container_image` as-is (plan fails if it is empty). |
| `min_instance_count` | `1` | Yes | HPA `minReplicas`. The HPA floor is never below 1 — `0` is treated as 1 on GKE. |
| `max_instance_count` | `3` | Yes | HPA `maxReplicas`; also the cost ceiling. Must be ≥ min (plan-time check). |
| `container_image` | `"requarks/wiki:2"` | Yes | Image URI for `prebuilt`, or the source image when mirroring. |
| `container_port` | `3000` | Yes | Port the container listens on; the Service targets it. Wiki.js listens on 3000. |
| `container_resources` | see `variables.tf` | Yes | Limits plus optional `cpu_request`, `mem_request` (note: `mem_request`, not `memory_request`), `ephemeral_storage_limit`, `ephemeral_storage_request`. Requests default to the limits. |
| `container_build_config` | see `variables.tf` | Yes | Cloud Build settings: `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `enable_image_mirroring` | `true` | **No** | Copies an external image into Artifact Registry before deploying (avoids Docker Hub rate limits). |
| `enable_cloudsql_volume` | `true` | Yes | Adds the Cloud SQL Auth Proxy sidecar; the app reaches the DB on `127.0.0.1`. Must be `false` when `database_type = "NONE"` (plan-time check). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Socket path setting. On GKE the proxy listens on TCP loopback and this path is not mounted into the app container, so it has no visible effect. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. Use for advanced GKE or load balancer configuration not exposed as a first-class Terraform attribute. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. These are in addition to resource_labels and can be used for service-level cost attribution or operational grouping. (e.g., &#123; category = "production", tier = "frontend" }) |

#### Step 1 — Configure

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "3Gi"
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

Expected: the HPA shows `2/5` and two pods run. The resource columns show the sizes you set (Autopilot can round a size up to one it allows): the pods are replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`); the linked record is older.* *Verified on `App_GKE` (Group 4); not re-run on Wiki.js.*

**More than one Wiki.js pod.** The module's default ceiling is already 3, but it does not set
Wiki.js's `HA_ACTIVE` switch, which upstream Wiki.js documents as required when several instances
share one database (it makes them exchange configuration changes through PostgreSQL). Without it,
a setting changed through one pod may not be seen by another until that pod restarts. Pages
themselves are read from the shared database. This was **not measured** on this module; on a
multi-pod deployment, check a settings change from a second browser session, or add
`HA_ACTIVE = "true"` through `environment_variables` (Lab 5) and test it yourself.

#### Explore further

- **Not on this form:** `enable_vertical_pod_autoscaling`, `timeout_seconds` (the load-balancer backend timeout) and `container_protocol` are declared by this module but not passed to the foundation (see the Appendix), so the VPA and the backend timeout stay at the foundation defaults whatever you set.
- **Prebuilt image:** `container_image_source = "prebuilt"` with `container_image = "requarks/wiki:2"` would deploy the upstream image mirrored into Artifact Registry, without this module's entrypoint. That entrypoint is what copies `DB_PASSWORD` into the `DB_PASS` variable Wiki.js reads, so the upstream image would start without a database password. *Code only — not run.*

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `max_instance_count` × the DB connections per pod must stay under Cloud SQL's `max_connections`.
- `container_port` must stay `3000`: it is where Wiki.js listens and where the probes point.

#### Revert

```hcl
min_instance_count = 1
max_instance_count = 3
container_resources = { cpu_limit = "1000m", memory_limit = "2Gi" }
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
| `environment_variables` | see `variables.tf` | Yes | Plain env vars on the app container. `$(GKE_SERVICE_URL)` inside a value is replaced with the service URL. |
| `secret_environment_variables` | `{}` | Yes | Env var name → Secret Manager **secret name**. The value is synced into the namespace Secret `<PREFIX>-secrets` and injected with `secretKeyRef`; the workload SA is granted access to each named secret. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after creating/updating a secret before dependent steps run. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Configures a Pub/Sub notification to alert when rotation is due. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days, '7776000s' for 90 days) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/healthz"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/healthz / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/healthz
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. *Verified on `App_GKE` (Group 5); not re-run on Wiki.js.*

**Wiki.js's own variables survive your map.** The module's `environment_variables` default lists
`DB_TYPE`, `DB_PORT`, `DB_USER`, `DB_NAME`, `DB_SSL` and `HA_STORAGE_PATH`, but the Wiki.js
configuration supplies the ones Wiki.js needs itself and merges your map on top, so replacing the
map with the three `LAB_*` keys does not remove `DB_TYPE=postgres`. Do not set `DB_TYPE`,
`DB_HOST` or `DB_SSL` here unless you mean to change how Wiki.js connects.

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `secret_rotation_period` does not rotate anything — it only schedules notifications.
- Rotated values reach the Kubernetes Secret in ~2 minutes but reach the **pod** only on restart.

#### Revert

```hcl
environment_variables        = {}   # or restate the module default; Wiki.js's own keys come from its configuration either way
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Then delete the lab secret: `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — GKE Backend Config (Group 6)

> **Objective:** Shape how the workload is exposed inside the cluster and how it rolls out, and isolate the namespace with a NetworkPolicy without cutting off real traffic.

**You will:** switch session affinity · set the grace period · enable network segmentation and prove Wiki.js still serves and still reaches its database.
**Time:** 30 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `service_type` | `"LoadBalancer"` | **No** | `LoadBalancer` (external L4 IP), `ClusterIP` (internal), `NodePort`. While a Gateway is in use (Lab 19, CDN or Cloud Armor), `LoadBalancer` is created as `ClusterIP`, so the Gateway is the only public entry. |
| `workload_type` | `null` | **No** | `Deployment` or `StatefulSet`. See Lab 7. |
| `termination_grace_period_seconds` | `30` | Yes | SIGTERM → SIGKILL grace period (0–3600). |
| `enable_network_segmentation` | `false` | **No** | Creates the NetworkPolicy `<PREFIX>-namespace-isolation` restricting ingress and egress. |
| `namespace_name` | `""` | **No** | Explicit namespace; empty = `SERVICE`. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | `ClientIP` (sticky per client IP) or `None`. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
enable_network_segmentation      = true
```

`extra_service_ports` and `deployment_timeout` are declared by this module but not passed to the
foundation (see the Appendix): Wiki.js serves everything on one port, and the rollout timeout stays
at the foundation default.

#### Step 2 — Apply

**Update**. The Service is updated in place, a NetworkPolicy is created, and the pod template change triggers a rollout. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->3000/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic and the database still work
curl -s -o /dev/null -w "%{http_code}\n" "$URL/healthz"            # 200
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                   # 200 — Wiki.js reconnected to PostgreSQL through the proxy
```

Then sign in to Wiki.js and open a page: that read goes through the Cloud SQL proxy, so it proves
the database egress rule. The NetworkPolicy explicitly allows the load balancer and health-check
ranges, client traffic on the container port, DNS, HTTPS to Google APIs, egress to the real Cloud
SQL private IP and to a Redis host if one is configured. *Verified on `Odoo_GKE`, which added the Cloud SQL and Redis
rules; not re-run on Wiki.js.*

**`deployment_strategy` does work here**, despite its description saying it is not referenced:
the module passes it to the foundation. Left `null`, the strategy is `Recreate` because NFS is
mounted.

#### Explore further

- Set `deployment_strategy = "RollingUpdate"` and restart the workload: two pods briefly overlap. Wiki.js writes nothing to the share, so the overlap does not contend for files — `Recreate` is inferred only because a share is mounted. Both pods do use the database at once, so avoid this during a version upgrade, when the new pod migrates the schema.
- While the Gateway is on (the baseline), `service_type` has no visible effect: a `LoadBalancer` setting is created as `ClusterIP`. Reach the Service directly with `kubectl port-forward -n "$NS" svc/"$SERVICE" 3000:80`.
- `namespace_name = "lab-shared"` (on a fresh deployment) places the app in a namespace you name; `NS` and `SERVICE` then differ.

#### Watch out for

- Enable segmentation only after mapping the app's real traffic. The module covers DB, Redis, DNS, Google APIs and the LB; anything else (a third-party API on a non-443 port, another namespace) is blocked.
- `configure_service_mesh` is declared by this module but not passed to the foundation, so there is no service-mesh option here.

#### Revert

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 30
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Give each replica its own persistent block disk by switching the workload to a StatefulSet, and prove the data survives a pod replacement.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD PVC · add a headless Service · write a marker file, delete the pod, and read the marker back from the replacement. Wiki.js itself does not need a disk — its data is in PostgreSQL — so this lab exercises the platform, not a Wiki.js requirement.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk per replica (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | `true` adds a per-pod PVC template and auto-selects `StatefulSet` (plan fails if `workload_type = "Deployment"`). |
| `stateful_pvc_size` | `"10Gi"` | Yes | PVC size, e.g. `"10Gi"` — required when enabled (plan-time check). |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Where the PVC is mounted — required when enabled; must differ from `nfs_mount_path` and any GCS mount (plan-time check). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. Determines the disk type and access mode. Leave null to use the cluster's default StorageClass. For GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) is the default. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates `<SERVICE>-headless` (`clusterIP: None`) for stable per-pod DNS. |
| `stateful_pod_management_policy` | `null` | Yes | `OrderedReady` or `Parallel`. |
| `stateful_update_strategy` | `null` | Yes | `RollingUpdate` or `OnDelete`. |
| `stateful_fs_group` | `0` | Yes | Pod `fsGroup`: Kubernetes makes the volume group-writable for this GID and adds it to every container's groups, so a non-root app can write. |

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
stateful_fs_group              = 1000            # Wiki.js runs as uid 1000 (the image's USER); a non-zero GID makes the PVC writable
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
curl -s -o /dev/null -w "%{http_code}\n" "$URL/healthz"   # 200 — still serving
```

*Verified on `Odoo_GKE` (StatefulSet + HDD PVC,
`stateful_fs_group` matching the app uid); not re-run on Wiki.js.*

#### Explore further

- Try `stateful_pvc_mount_path = "/mnt/nfs"` (the NFS path): the plan fails — *"A container cannot mount two volumes at one path."*
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- Raise `min_instance_count` to 2: a second pod `$SERVICE-1` starts only after `-0` is Ready (`OrderedReady`) and gets its **own** PVC `data-$SERVICE-1` — per-pod storage is not shared storage. Wiki.js's pages are unaffected either way, because both pods read the same database.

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

### Lab 9 — Reliability (Group 9)

> **Objective:** Keep the app serving through voluntary disruptions such as Autopilot node upgrades, and spread replicas across failure domains.

**You will:** run two replicas with a PDB that allows exactly one eviction · learn which PDB values block drains forever.
**Time:** 20 min · **Cost:** a second pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates the PDB `<PREFIX>-pdb`. Skipped automatically when `max_instance_count` is 1. |
| `pdb_min_available` | `"1"` | Yes | Count or percentage that must stay up. A number must be strictly below `max_instance_count` (plan-time check). |

#### Step 1 — Configure

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
```

`enable_topology_spread` and `topology_spread_strict` are declared by this module but not passed
to the foundation (see the Appendix), so no spread constraints are added here.

#### Step 2 — Apply

**Update**. The PDB is updated and the HPA scales to 2. ~5 minutes. On a StatefulSet (if you kept Lab 7) you may see the provider's "Missing Resource Identity" error — re-run **Update**.

#### Step 3 — Verify

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
```

The baseline already has a PDB (`enable_pod_disruption_budget = true` with
`max_instance_count = 3`). *Verified on `App_GKE` (Group 9); not re-run on Wiki.js.* Read Lab 4's note on `HA_ACTIVE` before keeping two Wiki.js pods.

#### Explore further

- Set `pdb_min_available = "50%"` with `min_instance_count = 1`: `ALLOWED DISRUPTIONS` is `0` — 50% of one replica rounds up to one, so a single pod can never be evicted voluntarily.
- Set `pdb_min_available = "5"` with `max_instance_count = 5`: the plan fails — a PDB requiring every replica would block node drains permanently.

#### Watch out for

- A PDB whose minimum equals the replica count blocks every drain and GKE upgrade. Keep a margin.
- `pdb_min_available = "1"` on a single replica allows zero disruptions; that is why the module skips the PDB when `max_instance_count` is 1.

#### Revert

```hcl
min_instance_count = 1
max_instance_count = 3
pdb_min_available  = "1"
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a pod is started, alive and ready, and add synthetic and metric-based monitoring.

**You will:** set probe timings and see them on the live pod · create an uptime check against the default `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | **Live on this module.** The wrapper passes it to the Wiki.js configuration as its liveness probe, which drives the liveness **and** readiness probes and the Gateway's `HealthCheckPolicy`. Default `HTTP /healthz`, 60/5/30/3 (initial delay / timeout / period / failure threshold). |
| `startup_probe_config` | see `variables.tf` | Yes | **Live on this module** (passed to the Wiki.js configuration as its startup probe). Default `HTTP /healthz`, 60/5/10/3. |
| `uptime_check_config` | see `variables.tf` | **No** | Cloud Monitoring uptime check: `enabled`, `path`, `check_interval` (`"60s"`), `timeout` (`"10s"`). Created only when there is a stable public host (see Watch out). |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

On most wrappers these two settings are inert and a separate `liveness_probe` drives the probes;
on Wiki.js the wrapper maps `health_check_config` into the liveness probe and
`startup_probe_config` into the startup probe, so editing them here really changes the pod.

#### Step 1 — Configure

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/healthz"
  initial_delay_seconds = 30
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/healthz"   # must return a literal 200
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

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 30, timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions. *Probe timings reaching the pod, the uptime check and the alert were verified on `App_GKE` (Group 10); not re-run on Wiki.js.*

#### Explore further

- Change `uptime_check_config.path` to `/healthz` and compare — on GKE it passes (unlike Cloud Run, where the front end intercepts `/healthz`), but a probe-only path proves less than a real page.
- Break the liveness probe on purpose (`path = "/nope"`): the app returns 404, kubelet restarts the container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts climbing. Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check, which needs a literal 200 — and on this module the Gateway is on from the start, so a wrong path makes the site answer 503 behind a Ready pod. Keep `/healthz`.
- Do not shorten the startup probe's initial delay much below the default: on its first start Wiki.js creates its schema in PostgreSQL before it answers.

#### Revert

```hcl
startup_probe_config = { enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 3 }
health_check_config  = { enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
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
    image            = "postgres:15-alpine"
    script_path      = "db-init.sh"   # from the Wiki.js configuration's scripts folder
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'wget -qO- "$NGINX_URL" | head -c 60; echo'
# <!DOCTYPE html>...
```

*Ordering, the CronJob and an injected sibling URL were verified on `App_GKE`
(Group 11) and a caller-supplied three-level chain
on `Odoo_GKE`; not re-run on Wiki.js.*

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init` and `wiki-prepare`. A job with the same name **replaces** the built-in one, so it must do the same work.
- Sibling services and extra Jobs are not Wiki.js features; Wiki.js does not read `NGINX_URL`.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []    # empty restores Wiki.js's own db-init job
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

> **Objective:** See that Wiki.js writes nothing to the NFS share the module mounts, prove the share itself persists across a pod replacement, and decide whether this app needs it.

**You will:** confirm the share is mounted and empty · prove the share itself persists across a pod replacement · see what turning it off would change for Wiki.js.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Mounts the Services_GCP NFS share (app-scoped subtree `/share/<SERVICE>`) into the pod and Jobs that ask for it. Also makes the default Redis host available. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Mount path in the container. Must not equal `stateful_pvc_mount_path` (plan-time check). |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Kubernetes volume name for the mount. |
| `nfs_instance_name` | `""` | **No** | Use a specific NFS VM instead of discovering one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for an inline NFS VM (standalone deployments only). Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

#### Step 1 — Configure

First look at the baseline share — Wiki.js has been running on it since Task 1:

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /mnt/nfs; ls -A /mnt/nfs | wc -l'   # an NFS mount, 0 entries
```

Then move the mount, to see the platform behaviour:

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"
nfs_volume_name = "lab-nfs-vol"
```

`job_active_deadline_seconds` is declared by this module but not passed to the foundation.

#### Step 2 — Apply

**Update**. The pod template changes and the pod is recreated (Recreate strategy). ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# Nothing else uses it here: Redis is off
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # REDIS empty
```

*An empty `/mnt/nfs` and a page surviving a rollout restart with the data in PostgreSQL were
observed in the 2026-09-08 baseline; the write–restart–read
on the share itself is verified on `Odoo_GKE`.*

#### Explore further

- **Turning the share off.** On Wiki.js with Redis off, nothing depends on the share, so `enable_nfs = false` removes a mount that holds no data and the inferred strategy becomes `RollingUpdate` (check `.spec.strategy.type`). It is not update-safe: the pod is recreated. The module keeps it on by default; the 2026-09-08 record judged it wasteful but harmless and deliberately left it. *Code only on Wiki.js.*
- If you also turn Redis on (Lab 15) with no `redis_host`, keep NFS on: the default Redis host **is** the NFS server.

#### Watch out for

- Mount the share where the app **actually writes**. A mount at the wrong path gives you a healthy, empty share while the data stays on the pod's ephemeral disk — only a write–restart–read proves it.
- Lock-based stores (SQLite, LevelDB, bbolt, LMDB) misbehave on NFS; use a per-pod disk (Lab 7) for those.

#### Revert

```hcl
enable_nfs      = true
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

The marker file stays on the share (`/share/<SERVICE>`); it is removed when the deployment is deleted.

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
  # writable by Wiki.js's non-root user (uid 1000)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves it. *Verified on `App_GKE` (Group 14); not re-run on Wiki.js.*

**What Wiki.js does with a bucket.** Nothing, by default: uploaded images and files are stored in
PostgreSQL, and none of the module's buckets (`-data`, `-storage`, `-backups`) is mounted or given
to Wiki.js. Wiki.js can sync content to Google Cloud Storage through its own **Administration →
Storage** module, configured in the Wiki.js UI with credentials you supply; that is outside this
module.

#### Explore further

- Remove the `uid`/`gid`/mode options and write again. On a Deployment the mount is then owned by root and the uid-1000 Wiki.js process typically gets `Permission denied` — the GKE Fuse driver does not default to a writable owner for non-root users. (On a StatefulSet with `stateful_fs_group` set, the fsGroup makes it group-writable instead — that is how it worked in testing.)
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
storage_buckets        = [{ name_suffix = "data" }]   # the module default; DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** Point the app at a Redis server and understand exactly which variables the module injects, with and without a password.

**You will:** change the Redis port · set `redis_auth` and see `REDIS_URL` disappear and `REDIS_AUTH` appear as a secret.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none. Wiki.js 2 does not use Redis, so this lab inspects the configuration the platform injects; it changes nothing in Wiki.js's behaviour.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis as the application session store and cache backend. When true, configure redis_host and redis_port to point to your Redis instance. Recommended for production deployments requiring persistent sessions or application-level caching. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server used by the application for session storage and caching. Required when enable_redis is true. Override with an external Redis host such as a Memorystore instance. (e.g., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. Must match the port configured on the Redis instance. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

```hcl
enable_redis = true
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

In the baseline (`enable_redis = false`) none of these variables exist. With `enable_redis = true` and no password, the pod gets `REDIS_HOST` (the NFS server), `REDIS_PORT` and `REDIS_URL`; setting `redis_auth` replaces `REDIS_URL` with a `REDIS_AUTH` secret. *Verified on `App_GKE` (Group 15); not re-run on Wiki.js.*

#### Explore further

- Set `enable_redis = false` (the default): all `REDIS_*` variables disappear. This is the right setting for Wiki.js.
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

> **Objective:** See how Wiki.js's PostgreSQL database is wired, which database settings are inert or locked by the Wiki.js configuration, and rotate the database password without breaking Wiki.js.

**You will:** read back the `pg_trgm` extension and see why it cannot be switched off · add connection aliases · confirm `application_database_name`/`_user` rename nothing · enable automatic rotation and run one rotation end to end.
**Time:** 40 min · **Cost:** small (a rotation Cloud Run job and an Eventarc trigger) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job using Cloud Run and Eventarc. When enabled, the database password is rotated on the schedule defined by secret_rotation_period, and the new value is propagated to the application via Secret Manager. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the application to pick up the new secret value. Allows Secret Manager replication to complete before the application reconnects. (e.g., 90) |
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine to provision. Use 'POSTGRES' or 'MYSQL' to deploy the latest supported version, a specific version such as 'POSTGRES_15' or 'MYSQL_8_0' for version-pinned deployments, or 'NONE' to skip database provisioning entirely. |
| `application_database_name` | `"wikijs"` | Yes | **Inert**: the database is always named after `SERVICE`. |
| `application_database_user` | `"wikijs"` | Yes | **Inert**: the user is always named after `SERVICE`. |
| `database_password_length` | `32` | **No** | Length of the generated password (16–64). **Changing it on a running deployment breaks DB authentication** until the `db-create` job is re-run. |
| `enable_postgres_extensions` | `true` | Yes | Runs the `db-extensions` Job. **Cannot be switched off here:** the Wiki.js configuration also requests extensions, and the foundation ORs the two, so `false` changes nothing. |
| `postgres_extensions` | `["pg_trgm"]` | Yes | Extensions to create in the app database. A non-empty list replaces the Wiki.js configuration's `["pg_trgm"]`; an empty list falls back to it. Keep `pg_trgm` in any list you set. |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins listed in mysql_plugins after the database is provisioned. Only applies when database_type is a MySQL variant (e.g., 'MYSQL', 'MYSQL_8_0'). |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database. Only used when enable_mysql_plugins is true and database_type is a MySQL variant. (e.g., ['audit_log', 'validate_password']) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**How Wiki.js gets its database.** The foundation's `db-create` job makes the database and role
named after the service; Wiki.js's `db-init` job then (re)sets the role's password from the secret
and makes it the database owner; `db-extensions` creates `pg_trgm`. The pod gets `DB_HOST=127.0.0.1`
(the proxy sidecar), `DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD`; the image's entrypoint
copies `DB_PASSWORD` into `DB_PASS`, which is the name Wiki.js reads, and `DB_TYPE=postgres` /
`DB_SSL=false` come from the Wiki.js configuration.

#### Step 1 — Configure

```hcl
enable_postgres_extensions     = false               # try to switch the extension job off (see Verify)
db_host_env_var_name           = "WIKI_DB_HOST_ALIAS"
db_port_env_var_name           = "WIKI_DB_PORT_ALIAS"
db_user_env_var_name           = "WIKI_DB_USER_ALIAS"
db_password_env_var_name       = "WIKI_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "WIKI_DB_NAME_ALIAS"
application_database_name      = "labwikidb"         # set to prove it is inert
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

Wiki.js itself never reads the alias names; they show the mechanism you would use for an app that
expects different variable names.

#### Step 2 — Apply

**Update**. The rotation job `<service>-pw-rotator` and the Eventarc trigger
`<service>-pw-rot-trigger` are created and Wiki.js restarts with the alias env vars. 8–15 minutes.

#### Step 3 — Verify

```bash
# The extension job is still there and pg_trgm is still installed
kubectl get job "$SERVICE-db-extensions" -n "$NS"
kubectl logs -n "$NS" job/"$SERVICE"-db-extensions --all-containers | tail -5

# Aliases equal the standard variables; DB_NAME is still the service name, not labwikidb
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
  'echo "$DB_HOST=$WIKI_DB_HOST_ALIAS $DB_NAME=$WIKI_DB_NAME_ALIAS $DB_USER=$WIKI_DB_USER_ALIAS"; [ "$DB_PASSWORD" = "$WIKI_DB_PASSWORD_ALIAS" ] && echo "password alias matches"'
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labwikidb   # 0

# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Expected: the extensions job still exists — `enable_postgres_extensions = false` is ORed with the
Wiki.js configuration's own `true`, so the extension stays requested; this is the module's code,
read here rather than measured. The aliases match; `labwikidb` was never created.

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

# Restart Wiki.js so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                     # 200
```

Then sign in and open a page: a page read after the restart proves Wiki.js authenticated with the
rotated password. The entrypoint re-copies `DB_PASSWORD` into `DB_PASS` on every start, so no
Wiki.js configuration file has to be edited. *A real rotation followed by a restart was verified
on `Odoo_GKE` (Group 16); not
re-run on Wiki.js.*

#### Explore further

- Set `postgres_extensions = ["pg_trgm", "unaccent"]` (keep `pg_trgm`) and read the
  `db-extensions` job log for both. An empty list does not remove anything — it falls back to the
  Wiki.js configuration's `["pg_trgm"]`. *Extensions on GKE verified on `Odoo_GKE`.*
- Watch the restart log for Wiki.js's database connection lines with
  `kubectl logs -n "$NS" "$WL" -c "$APP" | head -40`.

#### Watch out for

- **Restart after a rotation.** The running pod keeps the password it started with; once the old
  password is disabled, new database connections from that pod can fail until it restarts.
- **Do not change `database_password_length` on a running deployment.** It writes a new password to
  Secret Manager while the database keeps the old one, and the old secret version is destroyed —
  database connections fail until the database setup job is re-run. Rotation (above) is the
  supported way to change the password.
- `application_database_name` / `application_database_user` change nothing; the database and user
  are always named after the service (`printenv DB_NAME` shows the real name). The `DB_USER` and
  `DB_NAME` entries in the module's `environment_variables` default are overridden the same way.
- `database_type = "NONE"` would also require `enable_cloudsql_volume = false` (a plan-time rule),
  and Wiki.js is configured here for PostgreSQL only (`DB_TYPE=postgres`). The MySQL settings in
  this group do not apply to it.

#### Revert

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]
db_host_env_var_name           = ""
db_port_env_var_name           = ""
db_user_env_var_name           = ""
db_password_env_var_name       = ""
db_name_env_var_name           = ""
application_database_name      = "wikijs"
enable_auto_password_rotation  = false
rotation_propagation_delay_sec = 90
```

Disabling rotation removes the job and trigger; the current (rotated) password stays valid.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the database export, take a backup on demand, and know how to restore one.

**You will:** move the backup CronJob schedule and retention · run an export now and find the file in the backup bucket · see what a restore needs.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none. A restore (Step 4) needs a second deployment.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_backup_import` | `false` | **No** | Runs the import Job `<SERVICE>-db-import`, restoring `backup_file` into an **empty** database. It refuses a database that already has tables. Requires a database and a `backup_file` (plan-time checks). |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | A bare **filename** in the backup bucket — the module builds the `gs://` URI itself. |
| `backup_format` | `"sql"` | Yes | `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. |
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database and NFS backup job runs. Uses standard Unix cron format in UTC. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC, '0 */6 * * *' for every 6 hours) |
| `backup_retention_days` | `7` | Yes | Days the backup job keeps its archives in `gcs-<SERVICE>-backups`: after a new backup is complete it removes older ones and keeps the newest three. Not a bucket lifecycle rule. |

Because every Wiki.js page, asset, user and setting is in PostgreSQL, the database export is a
complete backup of the wiki's content.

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

*Schedule, retention and export verified on `Odoo_GKE`, Group 17; not re-run on Wiki.js.*

#### Step 4 — A restore, if you need one

A backup made by this module holds the database, and with it the wiki's whole content: pages, assets, users and settings. A backup can only be restored into an **empty** database; on a site that already has data the import stops and changes nothing. So restore into a new deployment, and keep the old one until you have checked the result.

1. Find the newest backup file: `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Create a second deployment with **another `application_name`**, the `application_version` of the old
   site and `deploy_application = false`. This makes the empty database and the backups bucket, but does
   not start Wiki.js.
3. Copy the file from bucket to bucket. `<NEW_SERVICE>` is the service name of the new
   deployment:
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Update the new deployment. The job `<NEW_SERVICE>-db-import` restores the backup before Wiki.js starts:

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Sign in with an account of the **old** site, and open the page you created in Task 2. The old site's
   passwords apply, the administrator's too; the password in the new site's secret does not.
6. Set `enable_backup_import = false` and update once more. The restored data stays.

The Site URL is a setting in the database, so it is still the address of the old site: change it under **Administration → General**.

*These steps are read from the code; the restore was not run on Wiki.js.*

#### Explore further

- Download the export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) and list what is inside (`tar tzf <file>`): `database.sql`, and the shared disk (Wiki.js keeps nothing there) under `nfs_files/`.
- Try `enable_backup_import = true` with `backup_file = ""`: the plan fails.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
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

*Verified on `Odoo_GKE` (Group 18 — a fix added the
dedicated bucket grant); not re-run on Wiki.js.* Use your own table names: Wiki.js owns the
tables in this database, and a script that alters them can break Wiki.js on its next start.

#### Explore further

- Add `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) and change any script so the Job is re-created; the count grows on each run because `02` is not idempotent — design real scripts to be safe to re-run.
- `custom_sql_scripts_use_root = true` and a `CREATE EXTENSION IF NOT EXISTS unaccent;` script shows when root is needed (`pg_trgm` is already installed by the module).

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

> **Objective:** Understand the Gateway API global load balancer Wiki.js is published through by default — its `nip.io` certificate, health check and static IP — and move it to your own domain.

**You will:** read back the Gateway the baseline already created · see its health check mirror Wiki.js's liveness probe · add your own domain and update Wiki.js's Site URL · learn what renaming the static IP does.
**Time:** 30 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP (already in the baseline) · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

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
application_domains  = ["wiki.example.com"]   # your domain
reserve_static_ip    = true
```

#### Step 2 — Apply

**Update**. A Certificate Manager certificate for your domain is added to the Gateway's
certificate map; the Gateway IP does not change. After the apply, create an `A` record for the
domain pointing at the Gateway IP (`$GW_IP`). Once it resolves, change **Site URL** in Wiki.js
under **Administration → General** to the new address: Wiki.js builds links from the URL you
that the deployment stored on the new site, not from the request.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /healthz

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthz"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. *The Gateway, `nip.io` certificate, mirrored health check, custom domains and static-IP renaming were verified on `App_GKE` (Group 19); not re-run on Wiki.js.*

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Turn the Gateway off** (`enable_custom_domain = false`): the Gateway, certificate and global IP are deleted, a regional `$SERVICE-lb-ip` is reserved, and the Service becomes an L4 `LoadBalancer` on plain HTTP. Read the new address with `kubectl get svc "$SERVICE" -n "$NS"`, and update Wiki.js's Site URL to match. Turn it back on afterwards. *Code only on Wiki.js.*
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags, NFS still mounted). Despite its description, the `nfsserver` tag is not what makes NFS work.

#### Watch out for

- Switching the Gateway on or off changes the public address: on, the regional LB IP is released; off, a new regional IP is reserved. Update DNS records, bookmarks and Wiki.js's Site URL accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

If you renamed the static IP, reverting re-addresses the Gateway again (new IP, new `nip.io` host,
new certificate) — re-read `HOST` and `URL` (Task 1, step 3) and update the Site URL. Remove any
DNS record you created.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (the baseline default, `enable_custom_domain = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access the Wiki.js application. When enabled, configure iap_authorized_users and iap_authorized_groups to grant access. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access to the application through IAP. Only applies when enable_iap is true. Use the format 'user:email@example.com' or 'serviceAccount:sa@project.iam.gserviceaccount.com'. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access to the application through IAP. Only applies when enable_iap is true. Use the format 'group:name@example.com'. At least one of iap_authorized_users or iap_authorized_groups must be specified when IAP is enabled. (e.g., ['group:engineering@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | OAuth client ID. Required (plan-time check). |
| `iap_oauth_client_secret` | `""` | Yes | Stored as the Kubernetes Secret `<SERVICE>-iap-oauth`. Required (plan-time check). |
| `iap_support_email` | `""` | Yes | Support email address displayed on the OAuth consent screen when users are redirected to authenticate through IAP. Required when enable_iap is true. Must be a valid email or Google Group address. (e.g., 'help@example.com') Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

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

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Wiki.js (its login page, or its start page) — IAP is a second gate, not a replacement for Wiki.js accounts. A user not on the list sees an IAP access-denied page. IAP is the simplest way to stop a stranger from reaching the setup wizard first. *The plan-time guards were verified on `App_GKE` (Group 20) and the 302 to Google sign-in on `Odoo_GKE` (Group 20); not re-run on Wiki.js.*

#### Explore further

- Try `enable_cdn = true` with IAP on: the plan fails — *"Cloud CDN and IAP cannot be enabled together."*

#### Watch out for

- IAP protects only the **Gateway** path. With the Gateway on, a `LoadBalancer` Service is created as `ClusterIP`, so there is no second address (see Lab 19 *Explore further*); `service_type = "NodePort"` is not converted and is not behind IAP — don't combine them.
- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps in the same project to the same people.
- An empty allowlist is refused at plan time rather than locking everyone out.
- Wiki.js's GraphQL API (`/graphql`) and any webhook or API key callers sit behind IAP too; callers without a Google identity on the list are refused.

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

**You will:** enable Cloud Armor on the Gateway the baseline already runs · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor Web Application Firewall (WAF) security policy fronted by a Global HTTPS Load Balancer. Provides protection against OWASP Top 10 threats, DDoS mitigation, and IP allowlist/denylist controls. When enabled, configure application_domains with your custom domain names. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted to bypass certain network restrictions for administrative access. Use to allowlist office or VPN IP ranges for direct access to the application or Cloud SQL. (e.g., ['203.0.113.0/24', '198.51.100.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Activates the Gateway path only. The `GCPBackendPolicy` has no CDN field, so the backend service keeps `enableCDN: false` until you enable CDN yourself. Mutually exclusive with IAP. |

#### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). The Gateway is already active in the baseline, so only the policy is created and attached. ~10 minutes.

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

*Verified on `App_GKE` (Group 21); not re-run on Wiki.js.* Wiki.js's editor posts Markdown and HTML that can look like an XSS probe to the WAF; if saving a page returns 403, read the request log's `enforcedSecurityPolicy` before loosening anything.

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthz"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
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

The policy is detached and deleted. The Gateway stays, because `enable_custom_domain = true` keeps it.

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** Turn on detailed Cloud Audit Logs for the project, and understand how the module builds — or honestly declines to build — a VPC Service Controls perimeter.

**You will:** enable data-access audit logs and read them back · request a VPC-SC perimeter in dry-run and read the module's own report of whether it was created.
**Time:** 15 min · **Cost:** increased Cloud Logging volume · **Prerequisites / external setup:** **[External setup required for VPC-SC]** the project must belong to an **organisation**, the deployer needs Access Context Manager admin at organisation scope, `admin_ip_ranges` must be non-empty, and a folder-nested project needs `organization_id`. In a RAD-managed project the VPC-SC fields are hidden. Audit logging needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement for this deployment. When true, access to GCP APIs is restricted to requests originating from within the configured VPC-SC perimeter, preventing data exfiltration. Requires an existing VPC-SC perimeter in the project. |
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

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and the pods are replaced (Recreate while NFS is mounted, so expect a short gap). Remember that the build always starts from upstream `requarks/wiki:2` (Lab 3), and export the database first (Lab 17): Wiki.js migrates its schema on start and there is no automatic way back.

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

7. **Inspect the database** — the shared instance uses private IP, so check it from gcloud and from Wiki.js's own **Administration → System Info** page rather than connecting from your workstation:

   ```bash
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Wiki.js server log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="wikijs"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open the GKE dashboard named after the deployment in **Monitoring → Dashboards**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

3. **Load-balancer view** — the Gateway is active in the baseline (Lab 19), so **Network services → Load balancing** shows request rate, latency and backend health, and Cloud Armor decisions appear in the load balancer's request logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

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
- **Wiki.js logs a database connection error or the page shows an error instead of the wiki:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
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

### Wiki.js-specific notes for Tasks 3–6

- **Day-2: the content is the database.** A database export (Lab 17) is the backup of every page,
  asset, user and setting. The NFS share and the `-data`/`-storage` buckets hold nothing of
  Wiki.js's, so there is nothing else to back up.
- **Day-2: Site URL.** Wiki.js stores the Site URL; the deployment sets it on a new site. Whenever the
  public address changes (Lab 19: a custom domain, a static-IP rename, turning the Gateway off),
  update it under **Administration → General**, or links and redirects point at the old host.
- **Day-2: upgrades.** The image is rebuilt from upstream `requarks/wiki:2` whenever
  `application_version` changes (Lab 3), so an upgrade can move Wiki.js to a newer 2.x release.
  Export first.
- **Troubleshoot: Wiki.js does not start and the log says that settings are missing.** Wiki.js is connected to an empty or
  damaged database: check `DB_NAME` and `DB_HOST` in the pod (Task 2, step 2) and the `db-init` job log.
- **Troubleshoot: `password authentication failed` in the Wiki.js log.** The pod's `DB_PASSWORD`
  and the database disagree — typically after a rotation without a restart, or after changing
  `database_password_length` (Lab 16). Restart the workload; if that is not enough, re-run the
  database setup job (Task 3, step 6) or the `db-init` job the same way, which re-sets the role's
  password from the current secret.
- **Troubleshoot: Gateway 503 with a Ready pod.** The Gateway health check calls the path in
  `health_check_config` and needs a literal 200; on Wiki.js that is `/healthz`. If you changed it
  (Lab 10), change it back.
- **Tear down: keep an export first.** The deployment's buckets, including
  `gs://gcs-$SERVICE-backups/`, are removed with it, and the database is dropped. Download any
  export you want to keep before you delete.


## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. |
| `module_documentation` | see `variables.tf` | **No** | The URL to the module documentation. |
| `module_dependency` | `["Services_GCP"]` | **No** | Specify the names of the modules this module depends on. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Specify the module services. |
| `credit_cost` | `110` | **No** | Specify the module cost. |
| `require_credit_purchases` | `false` | **No** | Set to true to require credit purchases. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. Must have the necessary IAM permissions in the target project. Override this with a project-specific service account for production deployments. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts (discovery scripts, image mirroring, NFS setup, etc.). Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_vertical_pod_autoscaling` | `false` | Yes | Enables Vertical Pod Autoscaling (VPA), which automatically adjusts CPU and memory requests for pods based on observed usage. Recommended for GKE Autopilot clusters, which bill by actual resource consumption — correct requests reduce cost. Leave false to manage resource requests manually via container_resources. Not referenced — setting this variable has no effect on deployment in this application module. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds the load balancer waits for a backend pod response before returning a timeout error. Increase for long-running operations such as file processing or batch imports. Valid range: 0–3600. (e.g., 300) Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' for standard HTTP/1.1 (default for most applications), or 'h2c' for HTTP/2 cleartext (required for gRPC services). Not referenced — setting this variable has no effect on deployment in this application module. |
| `network_name` | `""` | Yes | Name of the VPC network to use for this deployment. Leave empty to auto-discover a single Services_GCP-managed network. Required when more than one Services_GCP-managed network exists in the project. Not referenced — setting this variable has no effect on deployment in this application module. |
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) by creating a ServiceExport for the application. Allows the service to be consumed from other GKE clusters in the same fleet. Requires the GKE Hub Multi-Cluster Services feature to be enabled on the cluster. Not referenced — setting this variable has no effect on deployment in this application module. |
| `configure_service_mesh` | `false` | Yes | Enables Istio service mesh injection for the application namespace. When true, the module adds the 'istio-injection: enabled' label to the namespace, causing Istio to inject an Envoy sidecar into every pod. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. Not referenced — setting this variable has no effect on deployment in this application module. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy the application into. When set, targets this cluster directly. Leave empty to auto-discover a Services_GCP-managed cluster using gke_cluster_selection_mode, or allow the module to create an inline cluster if none exists. (e.g., 'gke-cluster-1') Not referenced — setting this variable has no effect on deployment in this application module. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Cluster Selection. Strategy for choosing target cluster. (e.g., 'explicit', 'round-robin', or 'primary') Not referenced — setting this variable has no effect on deployment in this application module. |
| `deployment_timeout` | `1800` | Yes | Maximum number of seconds Terraform waits for the Kubernetes Deployment or StatefulSet rollout to complete during apply. Increase for clusters that pull large images or for pods with long startup times. (e.g., 1800) Not referenced — setting this variable has no effect on deployment in this application module. |
| `enable_resource_quota` | `false` | Yes | Creates a Kubernetes ResourceQuota in the application namespace, limiting the total CPU, memory, and object counts the application can consume. Prevents a single workload from monopolising cluster resources in shared environments. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed across all pods in the namespace. Leave empty to apply no CPU request quota. Only used when enable_resource_quota is true. Accepts Kubernetes CPU quantity notation. (e.g., '4', '4000m') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed across all pods in the namespace. Leave empty to apply no CPU limit quota. Only used when enable_resource_quota is true. Must be greater than or equal to quota_cpu_requests. (e.g., '8', '8000m') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods in the namespace. Leave empty to apply no memory request quota. Only used when enable_resource_quota is true. Accepts Kubernetes memory quantity notation. (e.g., '4Gi', '8192Mi') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods in the namespace. Leave empty to apply no memory limit quota. Only used when enable_resource_quota is true. Must be greater than or equal to quota_memory_requests. (e.g., '8Gi', '16384Mi') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pods` | `""` | Yes | Maximum number of pods allowed in the namespace. Leave empty to apply no pod count quota. Only used when enable_resource_quota is true. (e.g., '20') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_services` | `""` | Yes | Maximum number of Kubernetes Services allowed in the namespace. Leave empty to apply no service count quota. Only used when enable_resource_quota is true. (e.g., '10') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pvcs` | `""` | Yes | Maximum number of PersistentVolumeClaims allowed in the namespace. Leave empty to apply no PVC count quota. Only used when enable_resource_quota is true and workload_type is 'StatefulSet'. (e.g., '5') Not referenced — setting this variable has no effect on deployment in this application module. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance to use. When set, the deployment targets this instance directly instead of auto-discovering one. Leave empty to auto-discover a Services_GCP-managed instance or use the inline instance created by this deployment. Not referenced — setting this variable has no effect on deployment in this application module. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance created when no existing instance is found. The deployment ID is appended to ensure uniqueness across deployments. (e.g., 'app-sql') Not referenced — setting this variable has no effect on deployment in this application module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet created when a Services_GCP VPC exists but no GKE cluster is present. Must not overlap with other subnets in the VPC. Each App_GKE deployment sharing the same VPC must use a distinct CIDR. (e.g., '10.201.0.0/24') Not referenced — setting this variable has no effect on deployment in this application module. |
| `enable_topology_spread` | `false` | Yes | Adds Kubernetes TopologySpreadConstraints to the pod spec, distributing pods evenly across GKE node zones. Improves availability by preventing all replicas from being co-located in a single failure domain. Recommended for production deployments with min_instance_count > 1. Not referenced — setting this variable has no effect on deployment in this application module. |
| `topology_spread_strict` | `false` | Yes | Controls the whenUnsatisfiable behaviour of the topology spread constraint. When true, pods are rejected with 'DoNotSchedule' if the spread constraint cannot be satisfied. When false, uses 'ScheduleAnyway', allowing pods to be placed even if the spread is imperfect. Only used when enable_topology_spread is true. Not referenced — setting this variable has no effect on deployment in this application module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Use 'ALWAYS_ALLOW' (default) for initial setup, 'REQUIRE_ATTESTATION' to enforce signed images, or 'ALWAYS_DENY' for lockdown. Only used when enable_binary_authorization is true and Services_GCP has not pre-configured the policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | Path to the directory containing initialisation and utility scripts. Defaults to the module's built-in scripts directory when left blank. Override when providing custom scripts from a wrapper module. Not referenced — setting this variable has no effect on deployment in this application module. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic |
| Lab 7 — StatefulSet / PVC | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read |
| Lab 9 — Reliability | Keep Wiki.js available during node upgrades with a PodDisruptionBudget, and learn which PDB values block drains |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | See that Wiki.js writes nothing to the NFS share it mounts, prove the share itself persists, and weigh turning it off |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Turn Redis on and see exactly which variables reach the Wiki.js pod — which Wiki.js itself does not use |
| Lab 16 — Database Backend | See why `pg_trgm` cannot be switched off here, which database settings are inert, add connection aliases, and run a real password rotation |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see what a restore needs |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the app database |
| Lab 19 — Access & Networking | Inspect the Gateway API load balancer Wiki.js already runs behind, move it to your own domain, and control its static IP |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
