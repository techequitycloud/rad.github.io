---
title: "Speedtest Tracker on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Speedtest Tracker on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Speedtest Tracker on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/SpeedtestTracker_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 9–10 hours.

Speedtest Tracker is an open-source, self-hosted internet speed monitor: it runs speed tests on a
schedule, stores every result, and charts download, upload, ping and jitter over time. It is a
Laravel (PHP) application. The **Speedtest Tracker on GKE Autopilot** module deploys the prebuilt
LinuxServer image (`linuxserver/speedtest-tracker:<application_version>`, pulled from Docker Hub —
there is no custom build) as a Kubernetes Deployment on the shared GKE Autopilot
cluster, listening on port 80, with a Cloud SQL Auth Proxy sidecar in the pod that gives it the
MySQL 8.0 database on `127.0.0.1:3306`. It is a thin wrapper: the Speedtest Tracker-specific pieces
come from the shared Speedtest Tracker application configuration — the image, the generated Laravel
`APP_KEY` secret, the `db-init` job that creates the database and user, the `secure-admin` job that
gives the first administrator a generated password, `DB_CONNECTION = mysql`, the
Laravel database names `DB_USERNAME` / `DB_PASSWORD` / `DB_DATABASE`, `APP_URL` (the
`$(GKE_SERVICE_URL)` placeholder, which the foundation replaces with the public address), and the
two scheduler settings `SPEEDTEST_SCHEDULE` and `PRUNE_RESULTS_OLDER_THAN`. Everything else — the
namespace, Gateway, secrets sync, jobs, backups, security and monitoring — comes from the App_GKE
foundation. The image runs its own Laravel migrations on start-up, so there is no separate migrate
job; on a new site `secure-admin` creates the tables first.

**This is a background-loop app.** The product is the *scheduled* speed test, which Laravel's
in-process scheduler fires with no inbound request. On GKE a running pod always has its CPU, so the
Cloud Run concern about request-based CPU throttling does not arise; what matters is that a pod
**exists**. The module defaults to exactly one replica (`min_instance_count = 1`,
`max_instance_count = 1`). One is also the ceiling while a schedule is set: the scheduler has no
cross-pod lock, so a plan-time check refuses `max_instance_count > 1` unless `speedtest_schedule`
is empty.

This lab is about operating the **GKE module and the Google Cloud platform**, not Speedtest
Tracker's charts and notifications. It is many labs in one: everyone deploys and verifies a
baseline, then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including the
  first sign-in to Speedtest Tracker. Everyone does this.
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
| Task 1 | 1 | Deploy Speedtest Tracker with defaults, sign in, run a speed test, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the pod, see the scheduler guardrail refuse a second replica, choose VPA vs HPA, and learn which runtime settings take effect only at creation | 30 min | Small | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Lock the namespace down with a NetworkPolicy, prove Speedtest Tracker still reaches MySQL (and check whether speed tests still reach the internet), and tune shutdown and rollout timing | 25 min | No | Service mesh / multi-cluster need platform features (optional) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Keep the app serving through node upgrades with a PodDisruptionBudget and zone spread — and see that it needs two replicas, which a scheduled app cannot have | 20 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Turn on the shared NFS share at `/config`, prove files survive a restart, and confirm results do not live there | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Point the app at a Redis host/port and see how setting a password changes what is injected | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Find Speedtest Tracker's real MySQL identity, add connection aliases, and rotate the database password | 35 min | Small (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and walk through restoring it | 25 min | Small (backup bucket) | None (you restore a backup you take) |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the app database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Put the app behind the Gateway API load balancer with a zero-config `nip.io` HTTPS certificate (or your own domain) and control its static IP | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Speedtest Tracker from the RAD platform, sign in, and locate every resource it provisions
  in the cluster and the project.
- Explain why a scheduled-work app runs as exactly one replica, and read the settings that keep it
  that way.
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
export APP="speedtesttracker"   # application_name (Group 3) — change if you chose another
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
- **Verify by reading back the deployed resource.** Every Verify step reads the live object — `kubectl get … -o jsonpath`, `gcloud … describe`, an env var inside the pod, a `curl` of the endpoint, or a write–restart–read for storage. When this module was tested group by group, several settings applied green while changing nothing (they are called out in each lab's *Watch out for*). A green apply is not proof.

---

## Task 1 — Deploy the baseline [Automated]

The baseline is the module's defaults. Group 1 (`project_id`, `tenant_id`, `region`) is the only
group you must set, so it is covered here rather than in its own lab.

What the defaults give you: one Speedtest Tracker pod (1 vCPU / 1 GiB) with a Cloud SQL Auth Proxy
sidecar, and exactly one replica (`min_instance_count = max_instance_count = 1`); a Deployment with
the `RollingUpdate` strategy (NFS is off); a Gateway with a reserved global IP, a Google-managed
certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); a MySQL
8.0 database and user named after the service; no NFS and no Redis; the `APP_KEY`,
administrator-password and database-password secrets in Secret Manager; buckets `gcs-<service>-data` (the app does not use
it) and `gcs-<service>-backups`; a nightly database-export CronJob; a speed test every hour on the
hour (`speedtest_schedule = "0 * * * *"`) and results kept forever
(`prune_results_older_than = "0"`).

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Speedtest Tracker (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then
   creates the secrets, the
   namespace, the Kubernetes Secrets synced from Secret Manager and the buckets, and runs the
   one-shot jobs: the foundation's `db-create`, then Speedtest Tracker's `db-init` (it creates the
   MySQL database and user, checks the user can connect, and retries up to three times) and
   `secure-admin` (on a new site it creates the tables and replaces the application's well-known
   first password with the generated one). Finally it creates the Deployment, from
   `linuxserver/speedtest-tracker:v1.16.1-ls190` (the tested release that `latest` stands for), and the Gateway. A
   first deploy takes roughly **25–40 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a Deployment `$SERVICE` with one pod, completed jobs `…-db-create`, `…-db-init` and `…-secure-admin`, a
   CronJob `…-db-export`, and a Gateway `${PREFIX}-gateway`. For the first five minutes the pod
   shows `1/2` Ready: the readiness check waits 300 seconds before its first `/api/healthcheck`
   request (Lab 10). That is expected.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Speedtest Tracker Service is created
   as `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The project ID of a Google Cloud project into which the GCP_Services module has been deployed. All resource names, IAM bindings, and API enablement are scoped to this project. (e.g., 'my-project-123') |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/api/healthcheck` is Speedtest Tracker's unauthenticated health endpoint. It is the
   path of the liveness and readiness probes and of the Gateway health check, which needs a literal
   `200`:

   ```bash
   curl -s -w "\nHTTP %{http_code}\n" "${URL}/api/healthcheck"   # expect HTTP 200 and a small JSON message
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"              # 302 — / redirects
   ```

   *The literal 200 at the pod IP and the 302 on `/` are from the 2026-09-14 test record.*

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour; the pod itself is not Ready
   > until about five minutes after it starts. Meanwhile reach the pod through a port-forward:
   > `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, then
   > `curl -s http://localhost:8080/api/healthcheck`.

2. **Check what Speedtest Tracker was told** (names only for secrets):

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in APP_URL DB_CONNECTION DB_HOST DB_PORT DB_DATABASE DB_USERNAME SPEEDTEST_SCHEDULE PRUNE_RESULTS_OLDER_THAN REDIS_HOST; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^(APP_KEY|DB_PASSWORD)$"'
   ```

   Expected: `APP_URL` = your public address (the `$(GKE_SERVICE_URL)` placeholder replaced, not
   left literal, and no `svc.cluster.local`), `DB_CONNECTION=mysql`, `DB_HOST=127.0.0.1` (the proxy
   sidecar), `DB_PORT=3306`, `DB_DATABASE` and `DB_USERNAME` equal to the tenant-prefixed names the
   foundation created (not `speedtesttracker`), `SPEEDTEST_SCHEDULE=0 * * * *`,
   `PRUNE_RESULTS_OLDER_THAN=0`, `REDIS_HOST` empty, and `APP_KEY` and `DB_PASSWORD` present.
   *The resolved `APP_URL` was verified in the 2026-09-14 baseline over `http://<ip>.nip.io` with
   the Gateway off; the Gateway path is the Foundation's, verified on `App_GKE`. Whether `APP_URL` carries `https://` through
   the Gateway was not recorded — read it back.*

3. **Sign in.** Open `$URL` in a browser. The test record shows `/` leading to a **Getting
   Started** page. Sign in at `$URL/admin/login` as **`admin@example.com`** with the password the
   deployment generated. It is in the secret
   `secret-<tenant><hash>-speedtesttracker-admin-password` (output `admin_password_secret`); the
   `secure-admin` job set it before the pod started:

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~speedtesttracker-admin-password" --format="value(name.basename())" --limit=1)"; echo
   ```

   The job replaces only the application's well-known first password. A password that you choose
   later is never changed, and the secret does not follow it.

4. **Prove the product works — the step the tests did not do.** Start a speed test from the
   dashboard, wait for it to finish, and confirm a result row appears. Then leave the deployment
   alone past the next hour boundary and confirm a scheduled result appeared without anyone
   opening the page:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --since=2h | grep -i -E "speedtest|schedul|ookla"
   ```

   The test measures the path from **Google's network** to a public test server, not your own
   internet line. Treat the numbers as a demonstration of scheduling.

5. **See what the baseline provisioned:**

   ```bash
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # RollingUpdate
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'
   # the Speedtest Tracker container plus cloud-sql-proxy
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE} OR name~speedtesttracker" --format="value(name)"
   ```

   Expect the two buckets listed in Task 1, the `APP_KEY` secret
   (`secret-<tenant><hash>-speedtesttracker-app-key`), the administrator password secret
   (`secret-<tenant><hash>-speedtesttracker-admin-password`) and the database password secret.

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
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/api/healthcheck" >/dev/null; done`) to see request and CPU panels move.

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
| `application_name` | `"speedtesttracker"` | **No** | Internal identifier for the application. Used as a base name for the Kubernetes deployment, Artifact Registry repository, and Secret Manager secrets. Must be lowercase, start with a letter, and contain no spaces. (e.g., 'speedtesttracker', 'speedtesttracker-prod') |
| `application_display_name` | `"Speedtest Tracker"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'Speedtest Tracker', 'Speedtest Tracker Production') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. Populates Kubernetes deployment annotations and platform documentation. (e.g., 'Speedtest Tracker on GKE') |
| `application_version` | `"latest"` | Yes | Image tag for the official linuxserver/speedtest-tracker image and deployment-tracking version. Change to deploy a different release. (e.g., 'latest', 'version-v1.6.3') |
| `speedtest_schedule` | `"0 * * * *"` | Yes | Cron expression controlling how often the in-process Laravel scheduler fires an automated speed test. See crontab.guru for syntax. On GKE the pod runs continuously (no Cloud Run scale-to-zero concern), so this fires reliably as long as min_instance_count >= 1. (e.g., '0 * * * *' = hourly, '*/30 * * * *' = every 30 minutes) |
| `prune_results_older_than` | `"0"` | Yes | Automatically delete speed test results older than this many days. 0 disables pruning (keep all results indefinitely). (e.g., '90', '365', '0') |

#### Step 1 — Configure

```hcl
application_display_name = "Speedtest Tracker (lab)"                   # shows up in the dashboard title
application_description  = "Speedtest Tracker lab deployment"          # inert on this module — see below
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Speedtest Tracker (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Expected: the dashboard title contains `Speedtest Tracker (lab)`; the workload is still `$SERVICE`. *Verified on `App_GKE`; not re-run on Speedtest Tracker.*

#### Explore further

- **Version pin:** set `application_version` to an exact tag from Docker Hub's `linuxserver/speedtest-tracker` page (the default `latest` stands for the tested release `v1.16.1-ls190` and does not move when LinuxServer publishes). The image is prebuilt and pulled from Docker Hub — no Cloud Build compile — and the pod is replaced; confirm with `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. The new image runs its migrations on its first start. Take a backup first (Lab 17): a migration cannot be undone by going back to the old tag.
- **`application_description` is inert here.** The Speedtest Tracker application configuration carries no description, so the foundation receives an empty one whatever you type.
- **The scheduler fields.** `speedtest_schedule` becomes the `SPEEDTEST_SCHEDULE` environment
  variable (a cron expression the app's in-process scheduler reads) and `prune_results_older_than`
  becomes `PRUNE_RESULTS_OLDER_THAN` (days; `0` keeps everything). Both are live: set
  `speedtest_schedule = "*/30 * * * *"` and `prune_results_older_than = "90"`, apply, and read them
  back with `kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv SPEEDTEST_SCHEDULE PRUNE_RESULTS_OLDER_THAN`.
  Then wait past the next half hour and look for a new result. *The env vars are wiring you can read
  back; the scheduler honouring a new interval has not been measured in any test.* An empty
  `speedtest_schedule` stops scheduled tests and is the only value that lets the plan accept more
  than one replica (Lab 4).

#### Watch out for

- A tag that does not exist cannot be pulled: the new pod shows `ImagePullBackOff` and the previous one keeps running.
- The baseline uses the **RollingUpdate** strategy (NFS is off), so during a version rollout the new pod starts before the old one stops. For that short overlap two schedulers run; a test that falls due in that window may run twice.

#### Revert

```hcl
application_display_name = "Speedtest Tracker"
application_description  = "Speedtest Tracker — automated internet speed test monitoring and history"
speedtest_schedule       = "0 * * * *"
prune_results_older_than = "0"
application_version      = "latest"     # only if the tag you pinned is not newer than v1.16.1-ls190
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many pods run and how big they are, choose between horizontal (HPA) and vertical (VPA) autoscaling, and learn which runtime settings are applied only when the workload is created.

**You will:** see the plan refuse a second replica while a schedule is set · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see the plan refuse VPA with a minimum above 1.
**Time:** 30 min · **Cost:** small (Autopilot bills requested CPU/memory) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false to provision supporting infrastructure only (VPC, database, storage, GKE namespace) without deploying the Speedtest Tracker application container. Useful for staged rollouts or infrastructure-first workflows. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA), which automatically adjusts CPU and memory requests for pods based on observed usage. Recommended for GKE Autopilot clusters, which bill by actual resource consumption — correct requests reduce cost. Leave false to manage resource requests manually via container_resources. |
| `container_image_source` | `"prebuilt"` | **No** | Determines how the container image is sourced. Use 'prebuilt' to deploy the official linuxserver/speedtest-tracker image directly, or 'custom' to build the image from source using Cloud Build. Defaults to 'prebuilt' — Speedtest Tracker only supports the official image (or its Alpine-based ghcr.io/alexjustesen/speedtest-tracker fallback, set via container_image). (e.g., 'prebuilt' or 'custom') |
| `min_instance_count` | `1` | Yes | HPA `minReplicas`. The HPA floor is never below 1 — `0` is treated as 1 on GKE. |
| `max_instance_count` | `1` | Yes | HPA `maxReplicas`; also the cost ceiling. Must be ≥ min (plan-time check). |
| `container_image` | `""` | Yes | Container image URI override. Leave empty to use the official linuxserver/speedtest-tracker image at the application_version tag. Override with 'ghcr.io/alexjustesen/speedtest-tracker:&lt;tag>' (Alpine-based, no s6-overlay) or your own custom image. (e.g., 'linuxserver/speedtest-tracker:latest') |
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
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each Speedtest Tracker container instance. Specified in millicores (e.g., '1000m' = 1 vCPU) or whole numbers (e.g., '2'). Speedtest Tracker with MySQL requires a minimum of 1 vCPU. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to each Speedtest Tracker container instance. Specified in Mi or Gi (e.g., '512Mi', '2Gi'). Speedtest Tracker (PHP 8.x/Laravel) requires a minimum of 512Mi; 1Gi is comfortable for the scheduler plus web requests. (e.g., '1Gi', '2Gi') |

#### Step 1 — Configure

First try to scale out, to see the guardrail:

```hcl
max_instance_count = 3          # refused at plan while speedtest_schedule is set
```

The update fails at plan with *"max_instance_count is greater than 1 while speedtest_schedule is
set …"*: each pod would run its own scheduler and fire every test independently, because Laravel's
scheduler has no cross-pod lock. Nothing is changed. Then apply the change that is allowed:

```hcl
max_instance_count = 1
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "2Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Step 2 — Apply

**Update**. The HPA and backend policy are updated in place; the Deployment is not replaced. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa -n "$NS"                                             # MINPODS 1  MAXPODS 1
kubectl get pods -n "$NS" -l app="$APP"                              # one pod, 2/2 Running

# The size of the running pod
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: still one pod. The resource columns show the sizes you set (Autopilot can round a size up to one it allows): the pods are replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`); the linked record is older.* *Verified on
`App_GKE`, Group 4; not re-run on Speedtest
Tracker. The scheduler guardrail is a plan-time check in this module's `validation.tf`; its
rejection was not recorded in a test.*

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` while `min_instance_count = 2`. The update fails at plan with *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Then try `min_instance_count = 1` with VPA on: it applies, `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`, and `kubectl get hpa -n "$NS"` shows **No resources found**.
- **Prebuilt image:** Speedtest Tracker is already `container_image_source = "prebuilt"`; leaving `container_image` empty uses `linuxserver/speedtest-tracker:<application_version>`. Pointing it at another image (the upstream `ghcr.io/alexjustesen/speedtest-tracker`, for example) only works if that image listens on port 80 and answers `/api/healthcheck`, or the rollout never becomes Ready. No test has run an alternative image.
- **Dashboard-only scale-out.** Set `speedtest_schedule = ""` together with `max_instance_count = 3`:
  the plan now accepts it, because without a schedule there is nothing to duplicate. You lose
  scheduled tests; on-demand tests still work. Revert both together.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `max_instance_count` × the DB connections per pod must stay under Cloud SQL's `max_connections`.
- **One replica is the design, not a default to tune.** The scheduler is the product; a second
  replica doubles every scheduled test, and zero replicas runs none. `min_instance_count` is the
  number of pods that keep the scheduler alive.

**The Speedtest Tracker-only fields in this group:**

- `cpu_limit` (default `1000m`) and `memory_limit` (default `1Gi`) size the Speedtest Tracker
  container when `container_resources` is left `null`; set `container_resources` and they are
  ignored. As with `container_resources`, a change replaces the pod.


#### Revert

```hcl
max_instance_count  = 1
speedtest_schedule  = "0 * * * *"     # if you cleared it
timeout_seconds     = 300
container_resources = null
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/healthcheck"   # placeholder replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/api/healthcheck / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/healthcheck
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-${SERVICE}$" --format="value(name)" --limit=1)
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. Speedtest Tracker ignores the `LAB_*` variables; they only demonstrate delivery. *Verified on `App_GKE`, Group 5; not re-run on Speedtest Tracker.*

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

> **Objective:** isolate the Speedtest Tracker namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the load balancer path working.

**You will:** enable network segmentation; prove Speedtest Tracker still reaches Cloud SQL and the public path still works; tune grace period and rollout timeout.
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
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. |

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Step 2 — Apply

Creates one NetworkPolicy; the pod template changes (grace period), so Speedtest Tracker restarts (and is not Ready again for about five minutes — Lab 10). 5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Speedtest Tracker can still reach the database through the proxy, and the public path still works
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/healthcheck"                    # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r \
  '$p = new PDO("mysql:host=".getenv("DB_HOST").";port=".getenv("DB_PORT").";dbname=".getenv("DB_DATABASE"), getenv("DB_USERNAME"), getenv("DB_PASSWORD")); echo $p->query("select 1")->fetchColumn(), PHP_EOL;'   # 1
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges, DNS, the Cloud SQL instance's private IP, the NFS server and Redis — and outbound **TCP 443
only** to the internet.

**Then run a speed test from the dashboard.** A speed test talks to public test servers, and not
every test server listens on 443. If tests fail with the policy on and pass with it off, the
NetworkPolicy is the cause. *Not measured in any test — this is the check that matters for this
app.*

#### Explore further

- Start a throwaway pod in another namespace and try to reach Speedtest Tracker directly — it should time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/api/healthcheck`.
- Read the egress rules and note the Cloud SQL rule targets the instance's real private IP.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy` takes effect, although its description says that it is not referenced. Left `null`, the foundation infers it: `RollingUpdate` with NFS off (the baseline), `Recreate` with NFS on. During a `RollingUpdate` two pods overlap for a moment, and both run the scheduler. Check with `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Give each replica its own persistent block disk by switching the workload to a StatefulSet, and prove the data survives a pod replacement.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD PVC · add a headless Service · write a marker file, delete the pod, and read the marker back from the replacement.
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
stateful_fs_group              = 1000            # any non-zero GID makes the PVC group-writable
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata   # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/healthcheck"   # 200 once the pod is Ready again (~5 min)
```

*Verified on `App_GKE`, Group 7 — persistence proven by write–restart–read; not re-run on Speedtest Tracker.*

#### Explore further

- With NFS on (Lab 13, mounted at `/config`), try `stateful_pvc_mount_path = "/config"`: the plan fails — *"A container cannot mount two volumes at one path."*
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- A second replica would get its **own** PVC `data-$SERVICE-1` — per-pod storage is not shared storage. For this app a second replica is refused anyway while a schedule is set (Lab 4).

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- **This lab proves the disk, not Speedtest Tracker's data — and Speedtest Tracker does not need one.** Its results, users and settings are in Cloud SQL (confirmed in the 2026-09-14 baseline). The module's default `stateful_pvc_mount_path` is the foundation's generic `/data`, which the app does not write to; a StatefulSet adds a disk cost and buys this app nothing.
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

Expected: `Used` shows the running pod(s) — app plus proxy sidecar — well under `Hard`. *Verified on `App_GKE`, Group 8; not re-run on Speedtest Tracker.*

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

A PodDisruptionBudget only helps with two or more replicas, and this module refuses a second replica
while a schedule is set (Lab 4). To run the lab you must therefore turn scheduled tests **off**:

```hcl
speedtest_schedule           = ""     # REQUIRED for more than one replica; stops scheduled tests
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

On a deployment whose history you care about, read this lab instead of running it.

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

*Verified on `App_GKE`, Group 9 (after a provider-bug retry); not re-run on Speedtest Tracker.*

#### Explore further

- Set `pdb_min_available = "50%"` with `min_instance_count = 1`: `ALLOWED DISRUPTIONS` is `0` — 50% of one replica rounds up to one, so a single pod can never be evicted voluntarily.
- Set `pdb_min_available = "5"` with `max_instance_count = 5`: the plan fails — a PDB requiring every replica would block node drains permanently.
- `topology_spread_strict = true` with two replicas usually still schedules on Autopilot; with more replicas than zones, watch for `FailedScheduling` events.

#### Watch out for

- A PDB whose minimum equals the replica count blocks every drain and GKE upgrade. Keep a margin.
- `pdb_min_available = "1"` on a single replica allows zero disruptions; that is why the module skips the PDB when `max_instance_count` is 1.
- **For Speedtest Tracker the honest answer is one replica and no PDB.** A node upgrade evicts the
  single pod and briefly stops the dashboard and the scheduler; a test that falls due in that gap is
  skipped, not queued. That is the trade-off of a scheduler without a cross-pod lock.

#### Revert

```hcl
speedtest_schedule     = "0 * * * *"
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
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe, which determines when the Speedtest Tracker container is ready to receive traffic after starting. Kubernetes will not route requests to the pod until this probe succeeds. A generous failure_threshold allows time for the database connection and Laravel migrations on first boot. Example: &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe, which periodically checks whether the running Speedtest Tracker container is healthy. If the probe fails failure_threshold consecutive times, Kubernetes restarts the container. The '/api/healthcheck' path confirms Speedtest Tracker is fully initialised and serving requests. Example: &#123; enabled = true, type = "HTTP", path = "/api/healthcheck", initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3 }. |

#### Step 1 — Configure

**Which probe fields are live on this module.** Speedtest Tracker's probes come from `startup_probe` and
`liveness_probe`, which the Speedtest Tracker application configuration hands to the foundation.
`liveness_probe` drives the liveness **and** readiness probes, and the Gateway's
`HealthCheckPolicy` mirrors it. `startup_probe_config` and `health_check_config` are declared and
forwarded but the foundation does not read them while the application configuration supplies
probes, so changing them applies green and changes nothing on the pod. The defaults:

- `startup_probe` — **TCP** on port 80, 30 s initial delay, every 15 s, 20 failures allowed (about
  five minutes). Its `path = "/api/healthcheck"` is ignored because the type is TCP.
- `liveness_probe` — **HTTP** `GET /api/healthcheck`, **300 s** initial delay, 60 s timeout, every 60 s,
  3 failures. The long initial delay leaves room for first-boot migrations; it is also why a new
  pod shows `1/2` Ready for about five minutes and the Gateway answers 503 meanwhile.

Shorten the readiness wait once your deployment has migrated, and add monitoring:

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/healthcheck"   # public, returns a literal 200
  initial_delay_seconds = 60
  timeout_seconds       = 10
  period_seconds        = 30
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/healthcheck"     # a real, unauthenticated Speedtest Tracker endpoint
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
# liveness/readiness: httpGet /api/healthcheck, initialDelaySeconds 60, timeoutSeconds 10, periodSeconds 30, failureThreshold 5
# startup:            tcpSocket 80, initialDelaySeconds 30, periodSeconds 15, failureThreshold 20
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/healthcheck

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/healthcheck   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions. *Verified on `App_GKE`, Group 10 — the module-level `liveness_probe` wiring is the Foundation's default path; not re-run on Speedtest Tracker.*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the pod's probes do not change — read them back as above. That is the inert field, demonstrated.
- Break the liveness probe on purpose (`liveness_probe.path = "/nope"`): Speedtest Tracker returns 404, kubelet restarts the container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts climbing. Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check (which needs a literal 200). Speedtest Tracker's `/` returns 302, so never probe `/`.
- An uptime check on a slow-booting app alerts during every restart while the pod waits out its readiness delay.
- **The module's own `uptime_check_config` default path is `/status`**, which is not an endpoint
  this guide or any test has seen Speedtest Tracker serve (the health endpoint is
  `/api/healthcheck`). If you enable the check, set the path explicitly as in Step 1. The inert
  `health_check_config` and `startup_probe_config` defaults carry the same `/status`.
- **A green uptime check does not prove the product works.** `/api/healthcheck` answers 200 while
  the scheduler is stalled. For this app, alert on the absence of new results — for example a
  `cron_jobs` entry (Lab 11) that fails when the newest result is older than two schedule
  intervals. *Code only: no test has built such a check.*

#### Revert

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/healthcheck"
  initial_delay_seconds = 300
  timeout_seconds       = 60
  period_seconds        = 60
  failure_threshold     = 3
}
uptime_check_config = { enabled = false, path = "/status" }   # the module default; see Watch out for
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs next to the module's own · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs `<SERVICE>-<name>`. Fields: `name`, `image`, `command`, `args`, `script_path`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `mount_nfs`, `mount_gcs_volumes`, `depends_on_jobs`, `execute_on_apply`, `needs_db` (default true), `needs_secrets` (default true). **A list you supply replaces the default.** |
| `cron_jobs` | `[]` | Yes | CronJobs `<SERVICE>-<name>`: `schedule` (UTC), `image`, `command`, `args`, resources, `concurrency_policy` (`Forbid`), history limits, `suspend`, `mount_nfs`, `mount_gcs_volumes`, `script_path`. |
| `additional_services` | `[]` | **No** | Extra Deployments + Services `<SERVICE>-<name>` in the namespace. The app gets `<NAME>_URL = http://<SERVICE>-<name>:<port>` (or `output_env_var_name`). Fields include `image`, `port`, `env_vars`, `secret_env_vars`, resources, scaling, `persistent_volume`, probes. Removing an entry that has a persistent_volume deletes that disk with its data. |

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"'
# 200
```

*Verified on `App_GKE`, Group 11; `needs_db` / `needs_secrets` reach the foundation on this wrapper; not re-run on Speedtest Tracker.*

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- The module's own jobs always run; your list is added to them, so you do not restate them. A job of yours named `db-init` or `secure-admin` **replaces** the built-in one, so use other names.
- Speedtest Tracker ignores `NGINX_URL`; the sibling only demonstrates the injected URL.
- A `cron_jobs` entry is a separate Kubernetes CronJob with its own pod; it is **not** how Speedtest Tracker runs its speed tests, which happen inside the app pod's own scheduler (`speedtest_schedule`, Lab 3).
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []          # the module's own jobs stay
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

*Verified on `App_GKE`, Group 12; not re-run on Speedtest Tracker.*

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster.

#### CI/CD walkthrough (read-only unless you have a repository)

Speedtest Tracker's image is prebuilt, so a CI/CD trigger only makes sense if you maintain your own Speedtest Tracker image in a repository with a Dockerfile. With a repository and token you would set:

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

> **Objective:** Turn on the shared NFS share, prove files survive a pod replacement, and confirm that Speedtest Tracker's results do not depend on it.

**You will:** enable NFS at the module's `/config` path · write, restart, read · see what the LinuxServer image keeps there · set the Job deadline.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod as a shared persistent volume. Not required by default — Speedtest Tracker stores all results and configuration in Cloud SQL (MySQL), with no user-file-upload workflow. Enable only if you need to persist /config (e.g. custom SSL certs) across pod restarts. |
| `nfs_mount_path` | `"/config"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/config') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Kubernetes volume name for the mount. |
| `nfs_instance_name` | `""` | **No** | Use a specific NFS VM instead of discovering one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for an inline NFS VM (standalone deployments only). Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

#### Step 1 — Configure

NFS is **off** in this module's baseline: the app's state is in Cloud SQL. Turn it on at the
module's default path, the LinuxServer image's own config directory:

```hcl
enable_nfs                  = true
nfs_mount_path              = "/config"            # the module default
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Step 2 — Apply

**Update**. With no NFS server in the project the module creates one first. The pod template
changes, and the inferred strategy switches from `RollingUpdate` to `Recreate`, so the old pod
stops before the new one starts. ~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /config   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /config        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /config/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /config/marker.txt   # lab13-marker

# What the LinuxServer image keeps under /config
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -la /config
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # REDIS empty: Redis is off by default
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Verified on `App_GKE`, Group 13 — mount moved and write–restart–read proven; not re-run on Speedtest Tracker.*

**Where the results live.** Every speed test result, user and setting is written to Cloud SQL, not
to a file: the 2026-09-14 baseline confirmed the module's claim that results live in the database,
and found `/config` (the LinuxServer config directory) is the right path for this share rather
than a generic default. Nothing the app depends on is a database file on network storage, so the
SQLite and lock-based-store warnings below do not apply to Speedtest Tracker as configured. What NFS
adds is that anything the image writes under `/config` survives a pod replacement. *Which files the
image writes there was not recorded in any test — the `ls` above shows you.*


#### Explore further

- Set `enable_nfs = false` while `enable_redis = true` and no `redis_host`: the plan fails, because the default Redis host **is** the NFS server. Equal `NFS_SERVER_IP` and `REDIS_HOST` values mean NFS is load-bearing even if the share is empty.
- Set `enable_nfs = false` again (and Redis off or pointed elsewhere): the inferred strategy returns to `RollingUpdate` — check `.spec.strategy.type`.

#### Watch out for

- Mount the share where the app **actually writes**. For Speedtest Tracker that is `/config` for the image's own files; its results are in Cloud SQL either way. A mount at the wrong path gives you a healthy, empty share — only a write–restart–read proves it.
- Lock-based stores (SQLite, LevelDB, bbolt, LMDB) misbehave on NFS; use a per-pod disk (Lab 7) for those.

#### Revert

```hcl
enable_nfs                  = false
nfs_mount_path              = "/config"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

The marker file stays on the share (`/share/<SERVICE>`); it is removed when the deployment is
deleted. The shared NFS server, if the module created it, is tenant-shared and stays.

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
  # writable by Speedtest Tracker's web-server user — read it first (see below)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

Before you apply, read the user Speedtest Tracker's PHP processes run as and put its numbers in place of `<uid>` / `<gid>`: `kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ps -o user,comm | grep -m1 php; id abc'` (`abc` is the LinuxServer images' application user). Not verified for this image.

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

The write must reach the **bucket**, not just succeed in the container — the last command proves it. *Verified on `App_GKE`, Group 14 (as uid 999); not re-run on Speedtest Tracker.*

The `storage_buckets` list above **replaces** the default `data` bucket entry; restate `{ name_suffix = "data" }` if you want to keep it. The Speedtest Tracker configuration adds no bucket of its own, and the app does not need one: its results are in Cloud SQL.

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
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none. Redis is **off** by default for Speedtest Tracker, and this lab inspects only what the module injects — see the note below on whether Speedtest Tracker uses it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis as the Laravel cache/session backend. Not required by default — Speedtest Tracker works fine with the file/sync cache driver for a single-replica deployment. When true, configure redis_host and redis_port to point to your Redis instance. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server used by Speedtest Tracker for caching. Required when enable_redis is true. Leave empty to use the default Redis configuration. Override with an external Redis host such as a Memorystore instance. (e.g., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. Must match the port configured on the Redis instance. Speedtest Tracker uses this to connect for cache operations. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

```hcl
enable_redis = true                        # off by default for Speedtest Tracker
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

With `enable_redis = true` and no password, `REDIS_URL=redis://<nfs-ip>:<port>` is present and `REDIS_AUTH` absent; the baseline has none of these. *Verified on `App_GKE`, Group 15; not re-run on Speedtest Tracker.*

**Does Speedtest Tracker use it?** Not on its own. `enable_redis`'s form text says it "enables
Redis as the Laravel cache/session backend", but the Speedtest Tracker configuration adds only
`REDIS_HOST` and `REDIS_PORT`; it sets no Laravel cache, session or queue driver, so the app keeps
its default drivers. Check what the app actually uses:
`kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv | grep -E "^(CACHE_STORE|CACHE_DRIVER|SESSION_DRIVER|QUEUE_CONNECTION)="'`
— empty output means none is set by the module. Setting a driver yourself through
`environment_variables` (Lab 5) is *code only*, not run in any test. With one replica there is
no shared state to put in Redis, so leaving it off is the sensible default.

#### Explore further

- Set `enable_redis = false`: all `REDIS_*` variables disappear. That is Speedtest Tracker's default.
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

> **Objective:** find Speedtest Tracker's real MySQL identity, expose its connection under extra env-var
> names, and rotate its password.

**You will:** confirm which variables really name the database · add host/port aliases · enable
automatic rotation and run one rotation end to end.
**Time:** 35 min · **Cost:** small (a Cloud Run rotation job, dispatcher and Eventarc trigger) ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | **No** | Cloud SQL database engine to provision. Speedtest Tracker supports MySQL/MariaDB (and SQLite by default inside the container, which this module does not use). Use 'MYSQL' or 'MYSQL_8_0' for version-pinned deployments, or 'NONE' to skip database provisioning. |
| `application_database_name` | `"speedtesttracker"` | Yes | Name of the database to create within the Cloud SQL instance. Injected into Speedtest Tracker as the DB_DATABASE environment variable. Only used when database_type is not 'NONE'. (e.g., 'speedtesttracker', 'speedtesttracker_production') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"speedtesttracker"` | Yes | Username of the database user created for the Speedtest Tracker application. Injected into the application as the DB_USERNAME environment variable. Only used when database_type is not 'NONE'. (e.g., 'speedtesttracker', 'speedtesttracker_svc') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length of the generated password (16–64). **Changing it on a running deployment breaks DB authentication** until the `db-create` job is re-run. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Only applies when database_type is a PostgreSQL variant (e.g., 'POSTGRES', 'POSTGRES_15'). |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database. Only used when enable_postgres_extensions is true and database_type is a PostgreSQL variant. (e.g., ['postgis', 'uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins listed in mysql_plugins after the database is provisioned. Only applies when database_type is a MySQL variant (e.g., 'MYSQL', 'MYSQL_8_0'). |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database. Only used when enable_mysql_plugins is true and database_type is a MySQL variant. (e.g., ['audit_log', 'validate_password']) |
| `enable_auto_password_rotation` | `false` | Yes | Deploys a rotator Cloud Run Job `<SERVICE>-pw-rotator`, a dispatcher service and an Eventarc trigger fired by the secret's rotation schedule (`secret_rotation_period`). |
| `rotation_propagation_delay_sec` | `90` | Yes | Time in seconds to wait after a new database password is written to Secret Manager before restarting the GKE pods. Allows Secret Manager global replication to complete so the new password is available to all pods before the old one is invalidated. Only used when enable_auto_password_rotation is true. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |

#### Step 1 — Configure

```hcl
db_host_env_var_name           = "STLAB_DB_HOST"
db_port_env_var_name           = "STLAB_DB_PORT"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Step 2 — Apply

**Update**. Adds the aliases (a rollout — Speedtest Tracker is not Ready again for about five minutes),
and creates the rotation job `<service>-pw-rotator`, a dispatcher service, an Eventarc trigger and
a dedicated rotator service account. About 8–15 minutes.

#### Step 3 — Verify

```bash
# The real database identity, and the aliases (both point at the proxy sidecar)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_DATABASE $DB_USERNAME $DB_HOST=$STLAB_DB_HOST $DB_PORT=$STLAB_DB_PORT"'
# <service-derived name> <service-derived name> 127.0.0.1=127.0.0.1 3306=3306
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

On GKE the host is `127.0.0.1`, the Cloud SQL Auth Proxy sidecar in the pod. *The aliases were
verified on `Odoo_GKE` (Group 16) and `App_GKE` (Group 16).*

Now run one rotation. The job also restarts Speedtest Tracker on the new password:

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-${SERVICE}$" --format="value(name)" --limit=1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/healthcheck"     # 200 once the new pod is Ready
```

The rotation itself was verified on PostgreSQL (`Odoo_GKE`, Group 16, after fixes). On
Cloud SQL for MySQL rotation was not tested on GKE; the [WordPress lab](Wordpress_GKE.md)
describes the same path. Treat the MySQL rotation as *code only* for Speedtest Tracker, and sign in
afterwards to prove the database accepts the new password.

#### Explore further

- Compare fingerprints, not values, to see the Kubernetes Secret follow Secret Manager:
  `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum`
  against the `DB_PASSWORD` key of the synced Secret (`kubectl get secret -n "$NS"`).
- Set `application_database_name = "labspeedtest"` and confirm `printenv DB_DATABASE` does not
  change and no such database appears (`gcloud sql databases list --instance="$INSTANCE"`).

#### Watch out for

- **The rotation job restarts the app.** MySQL accepts the old password as well until the job ends, so the
  running pod keeps working until it is replaced. The job waits for the Kubernetes Secret first
  (`App restarted on the new password` in its log). If the log says that the restart did not finish, run
  `kubectl rollout restart "$WL" -n "$NS"`.
- **Do not change `database_password_length` on a running deployment.** It writes a new password to
  Secret Manager while the database keeps the old one, and the old secret version is destroyed —
  connections fail until the database setup job is re-run (Task 3). Rotation is the supported way
  to change the password.
- Rotation never touches Speedtest Tracker's `APP_KEY`, and you should never rotate that one (Task 6 notes).

#### Revert

Set both `*_env_var_name` fields back to `""` and `enable_auto_password_rotation = false`, then
apply. The rotation job, dispatcher, trigger and rotator account are removed; the database keeps
the most recent password, which matches the latest secret version.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the database export, take a backup on demand, and know how to restore it.

**You will:** move the backup CronJob schedule and retention · run an export now and find the file in the backup bucket · walk through (or run) a restore of that export.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none for the export. Speedtest Tracker ships **no** sample `backup.sql` (its scripts directory holds only `db-init.sh` and `secure-admin.sh`), so a restore uses an export you take here, and it **restores over the live database**.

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
PostgreSQL. The MySQL export on GKE was not tested — code only for
Speedtest Tracker.* Download the file and check it contains Speedtest Tracker's tables (its results table and
`users`) before you rely on it.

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

#### Step 4 — Switch the import off

The same file is not restored twice: a note in the backups bucket stops it. Switch the import off again:

```hcl
enable_backup_import = false
```

#### Explore further

- Try `enable_backup_import = true` with `backup_file = ""`: the plan fails.
- Move history in: upload a `mysqldump` of another Speedtest Tracker (MySQL) to the backups bucket and restore it as above. Bring that instance's `APP_KEY` too, or anything it encrypted cannot be read; the image migrates an older schema on its next start.

#### Watch out for

- An import never replaces the data of a running site by itself: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Restore into a new site. To replace the data on purpose, make the one-time permission that the error names; everything saved since the backup is then lost. The same file is not restored twice: a note in the backups bucket stops it. Set `enable_backup_import = false` once the restore has run.
- An import **restores over the live database**. Take an export first.
- The export holds the database only — for Speedtest Tracker that is every result, user and setting. Anything under `/config` (Lab 13) is not in the dump.
- A scheduled speed test can write a result while a restore runs. Restore in a quiet period, or clear `speedtest_schedule` (Lab 3) for the duration.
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

*The ordering and log lines above were verified on `App_GKE` (Group 18) against PostgreSQL; the MySQL custom-SQL path was not tested — code only for Speedtest Tracker.* The two scripts are plain SQL that MySQL accepts. Check the table from the app: `kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r '$m=new mysqli(getenv("DB_HOST"),getenv("DB_USERNAME"),getenv("DB_PASSWORD"),getenv("DB_DATABASE")); echo $m->query("select count(*) from lab_order_check")->fetch_row()[0], PHP_EOL;'`.

#### Explore further

- Add `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) and change any script so the Job is re-created; the count grows on each run because `02` is not idempotent — design real scripts to be safe to re-run.
- `custom_sql_scripts_use_root = true` runs as the instance's root user — needed only for server-level statements, never for Speedtest Tracker's own tables.
- Do not use custom SQL to change Speedtest Tracker's schema; its own migrations own it and run on every start.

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

> **Objective:** Understand the Gateway API global load balancer Speedtest Tracker is published through by default — its `nip.io` certificate, health check and static IP — and move it to your own domain.

**You will:** read back the Gateway the baseline already created · see its health check mirror Speedtest Tracker's liveness probe · add your own domain · learn what renaming the static IP does.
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
application_domains  = ["speed.example.com"]   # your domain
reserve_static_ip    = true
```

#### Step 2 — Apply

**Update**. A Certificate Manager certificate for your domain is added to the Gateway's
certificate map; the Gateway IP does not change. After the apply, create an `A` record for the
domain pointing at the Gateway IP (`$GW_IP`). **`APP_URL` follows the service URL**, which becomes
`https://speed.example.com`, so the pod restarts and links Speedtest Tracker generates without a request (notifications) use the new host —
browse the new host once DNS resolves.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/healthcheck

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/healthcheck"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $APP_URL'   # both https://<a-b-c-d>.nip.io (or your domain)
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. *Verified on `App_GKE`, Group 19; not re-run on Speedtest Tracker.* The 2026-09-14 Speedtest Tracker baseline ran with the Gateway off, so the Gateway path has not been exercised on Speedtest Tracker itself.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Turn the Gateway off** (`enable_custom_domain = false`, the setting the test record used): the Gateway, certificate and global IP are deleted, a regional `$SERVICE-lb-ip` is reserved, the Service becomes a `LoadBalancer`, and `APP_URL` becomes `http://<ip>.nip.io` (dotted, plain HTTP). Read the new address with `kubectl get svc "$SERVICE" -n "$NS"`. Turn it back on afterwards.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags, NFS still mounted).

#### Watch out for

- Switching the Gateway on or off changes the public address: on, the regional LB IP is released; off, a new regional IP is reserved. Update DNS records and bookmarks accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host; APP_URL follows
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

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Speedtest Tracker's own login page — IAP is a second gate, not a replacement for Speedtest Tracker accounts. A user not on the list sees an IAP access-denied page. *The plan-time guards were verified on `App_GKE` (Group 20) and the 302 to Google sign-in on `Odoo_GKE` (Group 20); not re-run on Speedtest Tracker.*

#### Explore further

- Try `enable_cdn = true` with IAP on: the plan fails — *"Cloud CDN and IAP cannot be enabled together."*

#### Watch out for

- IAP protects only the **Gateway** path. With the Gateway on, a `LoadBalancer` Service is created as `ClusterIP`, so there is no second address (see Lab 19 *Explore further*); `service_type = "NodePort"` is not converted and is not behind IAP — don't combine them.
- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps in the same project to the same people.
- An empty allowlist is refused at plan time rather than locking everyone out.
- The Gateway health check bypasses IAP, so `/api/healthcheck` keeps the backend healthy while users must sign in.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/api/healthcheck"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
# (the probes use "/", which Speedtest Tracker itself answers with a 302 — a 302 means the WAF let it through)
```

*Verified on `Odoo_GKE`, Group 21 — XSS/SQLi 403 after ~7 min; not re-run on Speedtest Tracker.*

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/healthcheck"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. A remaining external L4 IP on the Service (Lab 19 *Explore further*) is not protected.
- CDN caching in front of a signed-in dashboard can serve one user's page to another if Speedtest Tracker's responses are cacheable; leave CDN off unless you have checked the cache headers.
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

*Verified on `App_GKE`, Group 22; not re-run on Speedtest Tracker.*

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

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; the new `linuxserver/speedtest-tracker` tag is pulled from Docker Hub (no build) and the pod is replaced (RollingUpdate in the baseline; Recreate once NFS is on). The image runs its migrations on the first start, so take a backup first (Lab 17).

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
   curl -s -w "\nHTTP %{http_code}\n" "$URL/api/healthcheck"     # Speedtest Tracker checks its database here
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # LinuxServer init, migrations, nginx/php-fpm
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="speedtesttracker"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

3. **Load-balancer view** — once the Gateway is active (Labs 19–21), **Network services → Load balancing** shows request rate, latency and backend health, and Cloud Armor decisions appear in the load balancer's request logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques, plus the failure modes observed when the App_GKE foundation was tested group by group on a live project, and Speedtest Tracker's own.

- **The apply succeeded but there is no workload (no namespace, no pods).** The module discovers the cluster and reads its status by impersonating `resource_creator_identity`; if that impersonation is denied, the status read fails. Older versions treated that as "no cluster" and skipped every Kubernetes resource while reporting success. The module now **fails the plan** with *"Cluster '…' was discovered … but its status could not be read"* and the exact `gcloud … --impersonate-service-account` command to reproduce it. Fix the impersonation grant, or (outside the platform) use the caller identity.
- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path returns a literal 200 at the pod (Task 2, step 3).
- **Speedtest Tracker returns 500 or the log shows `SQLSTATE[HY000]` / `Access denied`:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init`/`secure-admin` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation whose restart did not finish, restart the pods (Lab 16).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; raise the quota or use binary memory suffixes), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"`; an address quota (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) is exhausted — free unused addresses (`gcloud compute addresses list --filter="status=RESERVED"`).
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, test the health path at the pod — the Gateway health check needs a literal `200`, while kubelet accepts redirects. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), and misspelt object keys (dropped silently).
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug. Run **Update** again unchanged; in testing the second run completed both times.
- **Image cannot be pulled (`ImagePullBackOff`):** a non-existent `application_version` tag is the usual cause; Docker Hub can also be unreachable or rate-limited.
- **Notification links point somewhere unreachable:** read `APP_URL` in the pod (Task 2). It must be the public address; a literal `$(GKE_SERVICE_URL)` or a `svc.cluster.local` host means the placeholder was not resolved. Pages still look fine in that state, because they are built from the request — only links generated without a request are wrong.
- **Gateway 503 for the first five minutes after any restart:** expected — the readiness probe waits 300 s (Lab 10).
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

### Speedtest Tracker-specific notes for Tasks 3–6

- **"Healthy but no new results" is the failure to look for.** `/api/healthcheck`, the pod status
  and the Gateway all stay green while the scheduler is not producing results. Check the
  dashboard's newest result time, then that exactly one pod is running
  (`kubectl get pods -n "$NS" -l app="$APP"`). Parking the app with `kubectl scale --replicas=0`
  stops scheduled tests until you scale it back.
- **Upgrading.** Set `application_version` to an exact LinuxServer tag (Lab 3). The image runs its
  migrations on the first start of the new pod; a migration cannot be undone by going back to the
  old tag, so export first (Lab 17).
- **Database errors at start-up.** Read the `db-init` Job's logs; the script ends by connecting as
  the app user, so a password mismatch fails the Job rather than the app. The script shuts the
  proxy sidecar down on every exit, so a failed Job finishes instead of hanging.
- **Never rotate `APP_KEY` by hand.** Laravel encrypts stored values with it; a new key makes them
  unreadable.
- **Teardown** deletes the database and every result with it. Export first (Lab 17) if you want the
  history.

---


## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose and capabilities. Used for documentation and UI display. Modify only when customising the module for your organisation. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. |
| `credit_cost` | `75` | **No** | Number of platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. (e.g., 100) |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. If true, users must have sufficient credits to deploy this module. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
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
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Additional env var name to expose the database password secret alongside the standard DB_PASSWORD. Set by wrapper modules for applications that expect a non-standard name. Leave empty to inject only DB_PASSWORD. (e.g., 'DB_PASSWORD') |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |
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
| Lab 4 — Runtime & Scaling | Size the pod, see the scheduler guardrail refuse a second replica, choose VPA vs HPA, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend & Cluster | Lock the namespace down with a NetworkPolicy, prove Speedtest Tracker still reaches MySQL (and check whether speed tests still reach the internet), and tune shutdown and rollout timing |
| Lab 7 — StatefulSet / PVC | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | Keep the app serving through node upgrades with a PodDisruptionBudget and zone spread — and see that it needs two replicas, which a scheduled app cannot have |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Turn on the shared NFS share at `/config`, prove files survive a restart, and confirm results do not live there |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Point the app at a Redis host/port and see how setting a password changes what is injected |
| Lab 16 — Database Backend | Find Speedtest Tracker's real MySQL identity, add connection aliases, and rotate the database password |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and walk through restoring it |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the app database |
| Lab 19 — Access & Networking | Put the app behind the Gateway API load balancer with a zero-config `nip.io` HTTPS certificate (or your own domain) and control its static IP |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
