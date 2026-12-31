---
title: "FreshRSS on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy FreshRSS on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# FreshRSS on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/FreshRSS_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it the image build, the
first deploy and the HTTPS certificate; each feature lab 10–45 minutes; every lab end to end about
9 hours.

FreshRSS is a free, self-hosted RSS and Atom feed aggregator written in PHP: a multi-user news
reader that also exposes the Google Reader and Fever APIs for mobile clients. The **FreshRSS on
GKE Autopilot** module builds a thin wrapper image with Cloud Build
(`FROM freshrss/freshrss:<tag>`; the default `latest` resolves to the pinned `1.31.1`) and runs it as a
single-replica **Deployment** on the shared GKE Autopilot cluster, with Apache listening on port
**80** and a Cloud SQL Auth Proxy sidecar on `127.0.0.1:5432`.

What the module wires together:

- **PostgreSQL 15** on the shared Cloud SQL instance. A `db-init` Job creates the database and
  user; FreshRSS's own installer creates the tables on first boot.
- **A platform entrypoint** baked into the image. On every start it builds FreshRSS's install
  arguments from the injected `DB_*` variables (host `127.0.0.1` on GKE), the admin password
  secret and the public URL, then hands over to the image's own entrypoint, which installs
  FreshRSS **only if `data/config.php` does not exist yet**, starts the feed-refresh cron
  (`CRON_MIN = "*/15"`), and runs Apache.
- **The data directory on NFS.** `enable_nfs` is on by default and the share is mounted at
  `/var/www/FreshRSS/data` — FreshRSS's own data directory, holding `config.php` (including the
  database connection), favicons, caches and per-user files. Because `config.php` survives pod
  replacements, the install runs **once**: later changes to the database password or public URL
  do not reach it (Labs 16 and 19).
- **An HTTPS Gateway by default.** `enable_custom_domain` defaults to `true` and
  `reserve_static_ip` to `true`, so the baseline is served at `https://<a-b-c-d>.nip.io` through a
  global load balancer with a Google-managed certificate, not at a bare IP.
- **A generated admin password** in Secret Manager, used for the `admin` account the entrypoint
  creates on first install.

The deployment uses the inferred **Recreate** strategy (NFS is mounted), so an update stops the
old pod before starting the new one: a short outage, but never two FreshRSS pods writing the
same share and running the same cron.

This lab is about operating the **GKE module and the Google Cloud platform**, not about reading
feeds. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults, sign in, and verify it.
  Everyone does this.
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
| Task 1 | 1 | Deploy FreshRSS with defaults, sign in as `admin`, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the FreshRSS pod, keep it at one replica, and learn which runtime settings take effect and which do not | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isolate the namespace with a NetworkPolicy without breaking feed fetching, and tune shutdown and rollout timing | 25 min | No | None |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the workload to a StatefulSet with a per-pod disk at a separate path, **prove** persistence, and see why the data directory stays on NFS | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica FreshRSS gets no PodDisruptionBudget, and add topology spread constraints | 20 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune the `liveness_probe` on `/i/` (which also drives the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs (and see what happens to `db-init`), a scheduled CronJob and a sibling service FreshRSS reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | See that FreshRSS's data directory is the NFS share, and prove `config.php` and your files survive a restart | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the web user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See which Redis variables the module injects — on an app that does not use Redis | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | See which database settings are live, where FreshRSS keeps its database credentials, and why password rotation needs care | 30–40 min | Small (rotation job and trigger) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see what a restore needs | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the app database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the baseline's HTTPS Gateway and `nip.io` certificate, and see what a domain or IP change does to FreshRSS's recorded base URL | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of FreshRSS with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy FreshRSS on GKE Autopilot from the RAD platform, sign in as the generated admin, and
  locate every resource it provisions.
- Explain where FreshRSS keeps its configuration and why the first-boot install pins the
  database password and public URL into `config.php`.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed object back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL, NFS
  server, Artifact Registry, and shared service accounts this module depends
  on). You do not need to deploy this yourself first — the platform
  automatically detects whether it already exists in the target project and
  provisions it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`; `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="freshrss"            # application_name (Group 3) — also the container name
export TENANT="demo"            # tenant_id (Group 1)

export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# service_name = application_name + tenant_id + an 8-character hash; the namespace has the same name
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix (Gateway, PDB, NetworkPolicy, admin secret)
export WL="deploy/$SERVICE"
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Two more come from the running deployment and are set in Task 1: `HOST` (the Gateway's `nip.io`
name) and `URL`.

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

What the defaults give you: one FreshRSS pod (1 vCPU / 2 GiB limits) plus the Cloud SQL Auth
Proxy sidecar, in a **Deployment** with `min_instance_count = max_instance_count = 1`; a
PostgreSQL 15 database and user on the shared Cloud SQL instance; the NFS share mounted at
`/var/www/FreshRSS/data`; a Gateway with a global static IP and a Google-managed certificate for
`<a-b-c-d>.nip.io`; a Secret Manager secret holding the admin password; and the bucket
`gcs-<service>-backups`.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **FreshRSS (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. If a FreshRSS deployment already runs on the same tenant in this project — including the Cloud Run variant, which shares the tenant's names — set a distinct `tenant_id` and update `TENANT`. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if needed, then builds the image, creates the database
   and user (`db-create` and `db-init` Jobs), the namespace, the Deployment, the Gateway and its
   certificate. A first deploy takes roughly **25–40 minutes**; the platform's create pipeline
   runs a second, Kubernetes-aware apply automatically on a fresh cluster.

3. Re-run the shell-variable block from **Prerequisites**, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,pvc,jobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy -n "$NS"
   ```

   Expect a Deployment `$SERVICE` with one pod `2/2` (FreshRSS and `cloud-sql-proxy`), a Service of
   type `ClusterIP` (while the Gateway is active a `LoadBalancer` setting is created as
   `ClusterIP`), an HPA pinned to 1, no PDB (skipped at one replica), completed `db-create` and
   `db-init` Jobs, and a Gateway `$PREFIX-gateway`.

4. Find the public address:

   ```bash
   export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
   export HOST="${GW_IP//./-}.nip.io"
   export URL="https://$HOST"
   echo "$URL"
   gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
     --format="table(name,managed.domains,managed.state)"          # wait for ACTIVE
   ```

   The deployment's **Outputs** show the same address as `service_url`. A fresh Gateway can take
   5–15 minutes after `PROGRAMMED`, and the certificate 10–60 minutes; meanwhile use
   `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80` and `http://localhost:8080/i/`.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The project ID of a Google Cloud project into which the GCP_Services module has been deployed. All resource names, IAM bindings, and API enablement are scoped to this project. (e.g., 'my-project-123') |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health through the load balancer.** `/i/` is the liveness probe's path and the Gateway's
   health-check path:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/i/"                     # 200
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$URL/"        # 302 .../i/?rid=...
   curl -s "$URL/i/" | grep -o "<title>[^<]*</title>"                      # Login · FreshRSS
   ```

   *All three were recorded through the Gateway on this module in an earlier test.* A 503 from the Gateway with a healthy pod means
   the health check is failing: see Task 5.

2. **Sign in.** The user is `admin`; the password is in Secret Manager:

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="secret-${PREFIX}-${APP}-admin-password"; echo
   ```

   Open `$URL` in a browser, sign in, and add a feed (for example an RSS feed you read). *Signing
   in and adding a feed were not exercised in the test record.*

3. **Read the wiring:**

   ```bash
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"\n"}'
   # Recreate   /i/
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME CRON_MIN=$CRON_MIN GKE_SERVICE_URL=$GKE_SERVICE_URL'
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -m1 "DB host resolved"   # FreshRSS DB host resolved to: 127.0.0.1
   ```

4. **Where the configuration lives:**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /var/www/FreshRSS/data      # an NFS filesystem
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ls /var/www/FreshRSS/data         # config.php, cache, favicons, users, ...
   ```

   `config.php` on the share is what makes FreshRSS skip the installer on every later start.

5. **The feed-refresh cron is running:**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'cat /proc/[0-9]*/comm | grep -c "^cron"'
   ```

   *An earlier test recorded two cron processes in the pod.* Feeds are refreshed every 15 minutes even
   with nobody signed in, because the GKE pod keeps running.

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `FreshRSS - GKE Dashboard (…)` (named after `application_display_name`, Lab 3). Google sends a verification email to new notification addresses. *Labels, channels and default alerts verified on `App_GKE`; not re-run on FreshRSS.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/i/" >/dev/null; done`) to see the CPU panels move.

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

> **Objective:** Change what operators see about the application without disturbing any resource name, pin a FreshRSS release, and know which identity field must never change.

**You will:** set a display name and description and find where they surface · pin `application_version` and watch a rebuild roll out · understand why `application_name` is fixed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"freshrss"` | **No** | Internal identifier for the application. Used as a base name for the Kubernetes deployment, Artifact Registry repository, and Secret Manager secrets. Must be lowercase, start with a letter, and contain no spaces. (e.g., 'freshrss', 'freshrss-prod') |
| `application_display_name` | `"FreshRSS"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'FreshRSS', 'FreshRSS Production') |
| `application_description` | `"FreshRSS wiki on GKE Autopilot"` | Yes | Brief description of the application's purpose. Populates Kubernetes deployment annotations and platform documentation. (e.g., 'FreshRSS asset management on GKE') |
| `application_version` | `"latest"` | Yes | Image tag for the official linuxserver/freshrss image and deployment-tracking version. Change to deploy a different release. (e.g., 'latest', 'version-v24.10') |

**What the FreshRSS fields in this group do.**

- `application_display_name` becomes the Cloud Monitoring dashboard's name. It does not change
  FreshRSS's own title, which is set in FreshRSS's configuration.
- `application_description` is documentation only (its default still calls FreshRSS a "wiki").
- `application_version` is the `freshrss/freshrss` tag the wrapper is built `FROM`, passed as the
  build argument `FRESHRSS_VERSION` (not `APP_VERSION`, which the foundation sets itself).
  `latest` is translated to the pinned `1.31.1`; any other value is used verbatim. The form's help
  text mentions `linuxserver/freshrss` and `version-v24.10`, which describe a different image —
  use a `freshrss/freshrss` tag.
- `application_name` (`freshrss`) is the base of every resource name and the container name.

#### Step 1 — Configure

```hcl
application_display_name = "FreshRSS (lab)"
application_description  = "FreshRSS feed reader - lab"
application_version      = "<an exact freshrss/freshrss tag, e.g. 1.31.1>"
```

#### Step 2 — Apply

**Update**. A changed version runs a Cloud Build build and replaces the pod (Recreate: a short
outage). On the next start FreshRSS finds `config.php` and applies its own schema migrations if
the new release has any. ~8–10 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "FreshRSS (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
curl -s -o /dev/null -w "%{http_code}\n" "$URL/i/"                      # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /var/www/FreshRSS/data/applied_migrations.txt | tail -3
```

*Version bump, build and rollout verified on `App_GKE`; a FreshRSS version change was not tested.*

#### Explore further

- Find `FRESHRSS_VERSION` among the build arguments in the latest **Cloud Build → History** log.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded in every resource name; a change creates a new namespace, database and buckets and removes the old ones — including the database.
- Moving to an older FreshRSS release than the one that last migrated the database is not supported by FreshRSS.
- A tag that does not exist fails the `FROM` step in Cloud Build; the pod keeps the previous image.

#### Revert

```hcl
application_display_name = "FreshRSS"
application_description  = "FreshRSS wiki on GKE Autopilot"
```

Leave `application_version` at the release you moved to.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Size the FreshRSS pod, understand why it stays at one replica, and learn which runtime settings take effect and which do not.

**You will:** read the HPA pinned to one replica · change the size of the pod and see it replaced · see the plan refuse VPA with a minimum above 1 · check the PHP size settings against what the container actually uses.
**Time:** 25–30 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | `false` provisions the supporting infrastructure (database, storage, namespace) without the workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA), which automatically adjusts CPU and memory requests for pods based on observed usage. Recommended for GKE Autopilot clusters, which bill by actual resource consumption — correct requests reduce cost. Leave false to manage resource requests manually via container_resources. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. FreshRSS ships a thin custom build layered on the official freshrss/freshrss image (a small platform entrypoint that resolves the Cloud SQL host and drives FreshRSS's install CLI), so this defaults to 'custom'. Use 'prebuilt' only with an externally supplied container_image. (e.g., 'prebuilt' or 'custom') |
| `min_instance_count` | `1` | Yes | HPA `minReplicas`. The HPA floor is never below 1 — `0` is treated as 1 on GKE. |
| `max_instance_count` | `1` | Yes | HPA `maxReplicas`; also the cost ceiling. Must be ≥ min (plan-time check). |
| `container_image` | `""` | Yes | Container image URI override. Leave empty to use the official linuxserver/freshrss image at the application_version tag. Override only if you build your own image. (e.g., 'linuxserver/freshrss:latest') |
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
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each FreshRSS container instance. Specified in millicores (e.g., '1000m' = 1 vCPU) or whole numbers (e.g., '2'). Increase for high-traffic sites or when FreshRSS or heavy plugins are used. (e.g., '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit allocated to each FreshRSS container instance. Specified in Mi or Gi (e.g., '512Mi', '2Gi'). FreshRSS with common plugins typically requires at least 512Mi; increase for large media libraries or high-concurrency sites. (e.g., '2Gi', '4Gi') |
| `php_memory_limit` | `"512M"` | Yes | PHP memory limit for the FreshRSS process. Increase when importing a large OPML subscription list or refreshing many feeds in one cron run. Must be less than or equal to memory_limit. (e.g., '256M', '512M') |
| `upload_max_filesize` | `"64M"` | Yes | Maximum size of a single file that can be uploaded through the FreshRSS media uploader or large feed favicons. Must be equal to or less than post_max_size. (e.g., '64M', '256M') |
| `post_max_size` | `"64M"` | Yes | Maximum size of a complete HTTP POST request body accepted by PHP. Must be greater than or equal to upload_max_filesize to allow media uploads of the configured size. (e.g., '64M', '256M') |

**How the FreshRSS fields here flow.**

- **Sizing.** With `container_resources` left `null`, the wrapper builds it from `cpu_limit`
  (`1000m`) and `memory_limit` (`2Gi`). Either way a changed value replaces the pod with the new
  size.
- **`php_memory_limit`, `upload_max_filesize`, `post_max_size`** are checked against each other at
  plan time (`upload_max_filesize` must not exceed `post_max_size`) and passed to the FreshRSS
  application configuration — which never uses them. Nothing sets them in PHP, so the image's own
  PHP defaults apply whatever you enter.
- **`container_port`** (80) must match Apache in the image.
- **`enable_cloudsql_volume = true`** is what adds the Cloud SQL Auth Proxy sidecar; FreshRSS
  connects to it at `127.0.0.1`. Do not turn it off.
- **`container_image_source = "custom"`** builds the wrapper with the platform entrypoint. With
  `"prebuilt"` and the plain upstream image there is no entrypoint to map `DB_*` into FreshRSS's
  installer, so a fresh install would not configure the database. *Untested.*
- **`min_instance_count` / `max_instance_count`** (1/1) drive the HPA. Keep one replica: every
  pod starts the feed-refresh cron, so two pods refresh every feed twice.

#### Step 1 — Configure

```hcl
container_resources = {
  cpu_limit    = "1000m"
  memory_limit = "3Gi"          # the pod is replaced with this size (see Verify)
  cpu_request  = "500m"
  mem_request  = "1Gi"
}
php_memory_limit    = "1024M"   # see Verify: nothing changes in PHP
upload_max_filesize = "128M"
post_max_size       = "128M"
```

#### Step 2 — Apply

**Update**. The apply is green. ~3–5 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                     # MINPODS 1  MAXPODS 1
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r 'echo ini_get("memory_limit"), " ", ini_get("upload_max_filesize"), " ", ini_get("post_max_size"), "\n";'
```

Expected: the resource columns show the sizes you set (`1` CPU / `3Gi`; Autopilot can round a size
up to one it allows): the pod is replaced with the new size (*read from the code,
`App_GKE/container_sizes.tf`*). PHP reports the image's own
values, not `1024M`/`128M`. *The PHP check reads the code path (the values are not consumed); it
was not run in the test record.* (`php -r` reports the CLI configuration; Apache's PHP uses
the image's web configuration, which the module does not touch either.)

#### Explore further

- **Prove the plan guard:** set `upload_max_filesize = "128M"` with `post_max_size = "64M"` — the
  plan fails. Then set `enable_vertical_pod_autoscaling = true` with `min_instance_count = 2`: the
  plan fails because VPA removes the HPA.

#### Watch out for

- On Autopilot you pay for **requests**; unset requests equal the limits (2 GiB here).
- `max_instance_count > 1` runs the cron in every pod and puts several Apache processes on one NFS share.

#### Revert

```hcl
container_resources = null
php_memory_limit    = "512M"
upload_max_filesize = "64M"
post_max_size       = "64M"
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

**Which environment variables FreshRSS reads.** FreshRSS takes its settings from `config.php`,
not the environment. The variables that matter are the ones the image's entrypoint reads at start:
`CRON_MIN` (feed-refresh schedule), `TZ`, and the `FRESHRSS_*` install variables — which act only
on a first install. Your values are merged over the module's (`FRESHRSS_ADMIN_USER = "admin"`,
`FRESHRSS_LANGUAGE = "en"`, `TZ = "UTC"`, `CRON_MIN = "*/15"`), so this lab changes the refresh
schedule as its visible effect.

Then in **Update**:

```hcl
environment_variables = {
  CRON_MIN      = "*/30"                    # FreshRSS feed refresh every 30 minutes
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/i/"   # sentinel replaced with the service URL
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv CRON_MIN LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> */30 / https://<a-b-c-d>.nip.io/i/ / lab-secret-value / not-really-secret
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'crontab -l 2>/dev/null || cat /etc/crontab' | grep -i actualize
# the refresh line now runs at */30

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/i/
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. *Plain, sentinel and secret-backed variables verified on `App_GKE`; the `CRON_MIN` effect relies on the upstream image's entrypoint writing the cron schedule at start, which was not tested here — the `crontab` check above is the proof.*

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `secret_rotation_period` does not rotate anything — it only schedules notifications.
- `FRESHRSS_*` install variables change nothing on a running deployment: the installer already ran and `config.php` exists.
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

> **Objective:** isolate the FreshRSS namespace with a NetworkPolicy without breaking feed fetching, and tune shutdown and rollout timing, while keeping the load balancer path working.

**You will:** enable network segmentation; prove FreshRSS still reaches Cloud SQL and the internet over HTTPS; see which feeds the policy would block; tune grace period and rollout timeout.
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

**What the policy allows.** With `enable_network_segmentation = true` the module's NetworkPolicy
denies everything not listed: ingress from Google's load-balancer and health-check ranges and
from inside the namespace; egress to DNS, **TCP 443 to any address**, the metadata server, the
Cloud SQL proxy loopback and the instance's private IP, and the NFS server. Feeds served over
**plain `http://`** (port 80) or an unusual port are therefore no longer fetched — FreshRSS shows
them as failing while the sites are fine. *Read from `App_GKE/network_policy.tf`; the FreshRSS
effect was not tested.*

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
```

#### Step 2 — Apply

Creates one NetworkPolicy; the pod template changes (grace period), so FreshRSS restarts
(Recreate). 5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

curl -s -o /dev/null -w "%{http_code}\n" "$URL/i/"                                          # 200: LB path and database work
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r 'echo @file_get_contents("https://www.google.com/robots.txt") ? "https ok\n" : "https blocked\n";'
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r 'echo @file_get_contents("http://www.google.com/robots.txt") ? "http ok\n" : "http blocked\n";'
# https ok / http blocked
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'   # 60
```

`/i/` renders from the database, so its 200 proves the Cloud SQL rule. *NetworkPolicy
enforcement verified on `App_GKE` and
`Odoo_GKE`; not re-run on FreshRSS.*

#### Explore further

- Start a throwaway pod in another namespace and try to reach FreshRSS directly — it should time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/i/`.
- In FreshRSS, add a feed that is only served over `http://` and refresh it: it fails until you turn segmentation off.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy` is forwarded and does take effect, although its form text says *"Not
  referenced"*. `RollingUpdate` would briefly run two FreshRSS pods on the same share, database and
  cron; the inferred `Recreate` avoids that. Check with `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- `service_type` is converted to `ClusterIP` while the Gateway is on (the default), so changing it
  has no visible effect here; `NodePort` is not converted and bypasses IAP and Cloud Armor.
- `network_tags` is forwarded but the foundation applies it to nothing.
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Give the pod its own persistent block disk by switching the workload to a StatefulSet, prove the data survives a pod replacement, and understand why FreshRSS's data directory stays on NFS.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD PVC at a separate path · write a marker file, delete the pod, and read it back · see the plan refuse two volumes on FreshRSS's data path.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | `true` adds a per-pod PVC template and auto-selects `StatefulSet` (plan fails if `workload_type = "Deployment"`). |
| `stateful_pvc_size` | `"10Gi"` | Yes | PVC size, e.g. `"10Gi"` — required when enabled (plan-time check). |
| `stateful_pvc_mount_path` | `"/var/www/FreshRSS/data"` | **No** | Filesystem path inside each pod container where the per-pod PVC is mounted. FreshRSS keeps its generated config (data/config.php) and per-user state under /var/www/FreshRSS/data — set stateful_pvc_enabled=true to give it a durable block PVC so it is not re-installed on every pod restart. Only used when stateful_pvc_enabled is true. (e.g., '/var/www/FreshRSS/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. Determines the disk type and access mode. Leave null to use the cluster's default StorageClass. For GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) is the default. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates `<SERVICE>-headless` (`clusterIP: None`) for stable per-pod DNS. |
| `stateful_pod_management_policy` | `null` | Yes | `OrderedReady` or `Parallel`. |
| `stateful_update_strategy` | `null` | Yes | `RollingUpdate` or `OnDelete`. |
| `stateful_fs_group` | `0` | Yes | Pod `fsGroup`: Kubernetes makes the volume group-writable for this GID and adds it to every container's groups, so a non-root app can write. |

**FreshRSS's data directory is already durable.** It is the NFS share (Lab 13), so the baseline
does not need a disk. `stateful_pvc_mount_path` defaults to the **same** path,
`/var/www/FreshRSS/data`, so enabling the PVC while NFS is on puts two volumes on one path, which
the plan refuses. This lab mounts the disk at a separate path to show the mechanism. Moving the
data directory to a disk would mean turning NFS off — the new disk would start empty, without
`config.php`, and the entrypoint would run the installer again against a database that already has
tables. *That path was not tested; do not try it on a deployment you want to keep.*

#### Step 1 — Configure

```hcl
workload_type                  = "StatefulSet"
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT /var/www/FreshRSS/data while NFS is mounted there
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
```

#### Step 2 — Apply

The form warns: `workload_type` and `stateful_pvc_enabled` are not update-safe. The Deployment
`$SERVICE` is **destroyed** and a StatefulSet `$SERVICE` is created, so expect a short outage.
~10 minutes. Then:

```bash
export WL="sts/$SERVICE"
```

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /var/www/FreshRSS/data   # a block device + the NFS share

kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/i/"                           # 200: same data, same config.php
```

*StatefulSet conversion and write–restart–read verified on `App_GKE`; not re-run on FreshRSS.*

#### Explore further

- Set `stateful_pvc_mount_path = "/var/www/FreshRSS/data"` (its default) while `enable_nfs = true`:
  the plan fails — *"A container cannot mount two volumes at one path."*

#### Watch out for

- The module's default class here is `standard-rwo` (SSD), which draws the small regional
  `SSD_TOTAL_GB` quota; this lab uses `rad-hdd-rwo`.
- `stateful_fs_group` is create-time only on a StatefulSet.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a provider bug). Run **Update** again unchanged.
- **PVCs outlive the StatefulSet.**

#### Revert

```hcl
workload_type             = null       # back to Deployment
stateful_pvc_enabled      = null
stateful_pvc_mount_path   = "/var/www/FreshRSS/data"
stateful_pvc_storage_class = "standard-rwo"
stateful_headless_service = null
```

`export WL="deploy/$SERVICE"`, then delete the claim to stop paying: `kubectl delete pvc data-$SERVICE-0 -n "$NS"`.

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

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Expected: `Used` shows the running pod — FreshRSS plus the proxy sidecar — well under `Hard`. *ResourceQuota verified on `App_GKE`; not re-run on FreshRSS.*

#### Explore further

- Set `quota_memory_requests = "8"`: the plan fails on variable validation before anything changes.
- Squeeze the quota to just above current usage (e.g. `quota_cpu_requests` equal to the used value) and do a version bump or `kubectl rollout restart "$WL" -n "$NS"`. FreshRSS uses `Recreate`, so the old pod is removed first and the restart still fits; with a RollingUpdate strategy the surge pod would be refused (`kubectl get events -n "$NS" | grep -i quota` shows `exceeded quota`); this is why the lab sizes the quota at about twice the steady state.

#### Watch out for

- The quota counts **every** pod in the namespace, including init Jobs, the backup CronJob, and additional services (Lab 11). Size for the peak, not the steady state.
- A quota that fits exactly the running set deadlocks rolling updates.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** Understand how the reliability settings apply to a single-replica feed reader, and why the module skips the PodDisruptionBudget for it.

**You will:** confirm there is no PDB at one replica · add topology spread constraints and see them on the pod spec · see why two replicas is not the answer for FreshRSS.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | Yes | Creates a Kubernetes PodDisruptionBudget (PDB) that limits how many pods can be simultaneously unavailable during voluntary disruptions such as node upgrades or cluster maintenance. Prevents the application from becoming fully offline during rolling operations. Disabled by default because the default max_instance_count is 1, and a PDB with min_available equal to the replica count permanently blocks node drains. |
| `pdb_min_available` | `"1"` | Yes | Count or percentage that must stay up. A number must be strictly below `max_instance_count` (plan-time check). |
| `enable_topology_spread` | `false` | Yes | Adds zone and node `topologySpreadConstraints` to the pod spec. |
| `topology_spread_strict` | `false` | Yes | `true` = `DoNotSchedule` (pods can stay Pending); `false` = `ScheduleAnyway`. |

**A PDB needs two replicas, and FreshRSS should have one.** The module creates a PDB only when
`max_instance_count > 1`. Two FreshRSS pods would both start the feed-refresh cron and both write
the same NFS data directory; with `Recreate` (inferred from NFS) an update also stops every pod at
once, so a second replica would not even avoid the update outage. For FreshRSS an Autopilot node
upgrade therefore means a short gap while the pod is rescheduled; `config.php` and the database
survive it.

#### Step 1 — Configure

```hcl
enable_topology_spread = true
topology_spread_strict = false   # ScheduleAnyway: never blocks scheduling
```

#### Step 2 — Apply

**Update**. The pod template gains spread constraints and the pod is replaced. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                                  # No resources found (max_instance_count = 1)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*PDB rules and topology spread verified on `App_GKE`; not re-run on FreshRSS.*

#### Explore further

- Set `max_instance_count = 2` and `pdb_min_available = "1"` on a throwaway deployment: the PDB
  appears (`kubectl get pdb -n "$NS"`), and two pods each count cron processes
  (Task 2, step 5) — the duplicate refresh the single replica avoids.

#### Watch out for

- A PDB whose minimum equals the replica count blocks every drain and GKE upgrade.

#### Revert

```hcl
enable_topology_spread = false
max_instance_count     = 1
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when FreshRSS is started, alive and ready — which also drive the Gateway health check — and add synthetic and metric-based monitoring.

**You will:** change the liveness probe and see it on the pod and the Gateway's health-check policy · create an uptime check against the `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Health check configuration. NOTE this variable is INERT on the default wiring: App_GKE reads selected_module.liveness_probe, and both FreshRSS wrappers map var.liveness_probe into the Common config, so liveness_probe is what actually drives both the kubelet probe and the Gateway HealthCheckPolicy. It is kept in step anyway because it still RENDERS on the deploy form: its previous default of /healthz is a path FreshRSS does not serve at all (measured 404), so it told every operator who read the form something untrue. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe: `type` (`HTTP`/`TCP`), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (3). |
| `uptime_check_config` | see `variables.tf` | **No** | Cloud Monitoring uptime check: `enabled`, `path`, `check_interval` (`"60s"`), `timeout` (`"10s"`). Created only when there is a stable public host (see Watch out). |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe, which determines when the FreshRSS container is ready to receive traffic after starting. Kubernetes will not route requests to the pod until this probe succeeds. FreshRSS needs a generous failure_threshold to allow time for the first-boot install (do-install) to create the database schema. Example: &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the liveness probe. The path MUST NOT be '/': FreshRSS answers / with a 302 redirect to /i/?rid=&lt;token>, and while kubelet accepts a 3xx, the GCP Backend Service that the Gateway builds from this same probe requires a LITERAL 200 -- so the backend goes UNHEALTHY and the Gateway serves 503 forever behind a pod that reports perfectly healthy. Confirmed live 2026-09-12: pod 2/2 with zero restarts, / returned 302, backend UNHEALTHY, Gateway 503; Cloud Run's own probe logged the same 302 once a minute. /i/ is FreshRSS's real index, returns a literal 200, and renders from the database, so it proves more than that Apache is listening. An earlier version of this description claimed FreshRSS serves its index at / with HTTP 200 -- that was simply false, and it is what stopped anyone looking. |

**Which probe variables are live.** On this module the probes come from `startup_probe` and
`liveness_probe`, which the wrapper passes into the FreshRSS application configuration; the
foundation takes the pod's liveness and readiness probes, and the Gateway's `HealthCheckPolicy`,
from `liveness_probe`. `health_check_config` and `startup_probe_config` are forwarded but not read
on this wiring, so editing them changes nothing. The defaults:

- `startup_probe`: **TCP** on port 80, after 30 s, every 15 s, up to 20 failures — Apache answers
  TCP as soon as it starts, and the first boot also runs the installer.
- `liveness_probe`: **HTTP `/i/`**, after 300 s, every 60 s, timeout 60 s, 3 failures. `/i/` returns
  a literal **200** (it renders the login page from the database). `/` returns a **302**, which
  kubelet accepts but the Gateway's health check does not — that mismatch is the defect an earlier test
  fixed.

#### Step 1 — Configure

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/i/"         # must return a literal 200 for the Gateway
  initial_delay_seconds = 300
  timeout_seconds       = 30            # visible change from 60
  period_seconds        = 60
  failure_threshold     = 3
}
uptime_check_config = {
  enabled        = true
  path           = "/i/"         # a real page that reads the database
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

**Update** (warning: `uptime_check_config` is not update-safe). The pod is replaced (Recreate);
an uptime check and an alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness: httpGet /i/, timeoutSeconds 30 ; startup: tcpSocket port 80
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /i/

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /i/   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

*The `/i/` liveness probe and policy were recorded on this module in an earlier test; probe tuning,
uptime-check creation on the Gateway host and custom alerts are verified on `App_GKE`.*

#### Explore further

- Set `path = "/"` in `liveness_probe` on a throwaway deployment: the pod stays Ready (kubelet
  accepts the 302) while `kubectl get healthcheckpolicy` shows `/` and the Gateway starts answering
  **503** — the failure mode recorded in an earlier test. Revert promptly.
- Edit `health_check_config.path` instead and confirm nothing on the pod or the policy changes.

#### Watch out for

- Keep `initial_delay_seconds` generous: the first boot runs FreshRSS's installer.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error.

#### Revert

```hcl
liveness_probe      = { enabled = true, type = "HTTP", path = "/i/", initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the FreshRSS container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs `<SERVICE>-<name>`. Fields: `name`, `image`, `command`, `args`, `script_path`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `mount_nfs`, `mount_gcs_volumes`, `depends_on_jobs`, `execute_on_apply`, `needs_db` (default true), `needs_secrets` (default true). Your jobs run alongside the built-in ones; the same name replaces one. |
| `cron_jobs` | `[]` | Yes | CronJobs `<SERVICE>-<name>`: `schedule` (UTC), `image`, `command`, `args`, resources, `concurrency_policy` (`Forbid`), history limits, `suspend`, `mount_nfs`, `mount_gcs_volumes`, `script_path`. |
| `additional_services` | `[]` | **No** | Extra Deployments + Services `<SERVICE>-<name>` in the namespace. The app gets `<NAME>_URL = http://<SERVICE>-<name>:<port>` (or `output_env_var_name`). Fields include `image`, `port`, `env_vars`, `secret_env_vars`, resources, scaling, `persistent_volume`, probes. Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

**The default `db-init` and your list.** FreshRSS's application configuration supplies one init
job, `db-init` (creates the database and user, using a script from the FreshRSS module). Jobs you
list in `initialization_jobs` run alongside it; only a job of yours named `db-init` would replace
it, so do not use that name.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r 'echo substr(file_get_contents(getenv("NGINX_URL")), 0, 60), "\n";'
# <!DOCTYPE html>...
```

*Ordered jobs, CronJobs and sibling services verified on `App_GKE`; not re-run on FreshRSS.*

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
initialization_jobs = []      # restores the FreshRSS db-init job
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
enable_binary_authorization = true    # the mode is the foundation default, ALWAYS_ALLOW
```

The evaluation mode cannot be chosen on this module: `binauthz_evaluation_mode` is declared in
Group 0 and not forwarded, so the foundation's default `ALWAYS_ALLOW` (every image runs) applies.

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

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster. *Binary Authorization on GKE verified on `App_GKE`; not re-run on FreshRSS.*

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

- Stricter modes exist in the foundation but cannot be selected from this module's form; read the project's current policy with `gcloud container binauthz policy export --project="$PROJECT"`.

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

> **Objective:** See that FreshRSS's data directory **is** the NFS share, prove it survives a pod replacement, and understand what turning NFS off would do.

**You will:** read the mount and the files FreshRSS keeps on it · write, restart, read · read the plan rules around NFS.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Mounts the Services_GCP NFS share (app-scoped subtree `/share/<SERVICE>`) into the pod and Jobs that ask for it. Also makes the default Redis host available. |
| `nfs_mount_path` | `"/var/www/FreshRSS/data"` | **No** | Filesystem path inside the container where the NFS volume is mounted. FreshRSS keeps its generated config and per-user state under /var/www/FreshRSS/data. Only used when enable_nfs is true. (e.g., '/var/www/FreshRSS/data') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Kubernetes volume name for the mount. |
| `nfs_instance_name` | `""` | **No** | Use a specific NFS VM instead of discovering one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for an inline NFS VM (standalone deployments only). Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**This is the app's own data directory.** `nfs_mount_path` defaults to `/var/www/FreshRSS/data`,
where FreshRSS writes `config.php`, `applied_migrations.txt`, `favicons/`, `cache/`, per-user
directories and more. The articles and subscriptions themselves are in PostgreSQL. Because the
share keeps `config.php`, the installer runs only once. FreshRSS stores nothing in SQLite here
(its database is PostgreSQL), so the network-filesystem locking caveat that applies to SQLite apps
does not apply. With NFS mounted the module infers the **Recreate** strategy.

#### Step 1 — Inspect (no change needed)

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.volumes[*]}{.name}{"\t"}{.nfs.server}{"\t"}{.nfs.path}{"\n"}{end}'
# nfs-data-volume   <nfs-ip>   /share/<SERVICE>
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /var/www/FreshRSS/data
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -la /var/www/FreshRSS/data
```

#### Step 2 — Prove persistence

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /var/www/FreshRSS/data/lab13-marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /var/www/FreshRSS/data/lab13-marker.txt   # lab13-marker
kubectl logs -n "$NS" "$WL" -c "$APP" | head -20     # no install run: config.php was found
```

*An earlier test recorded the share as an `nfs4` mount of `/var/www/FreshRSS/data`, the files FreshRSS
writes there, and a file written before a pod replacement read back afterwards.*

#### Explore further

- `nfs_volume_name` only renames the volume in the pod spec; try `nfs_volume_name = "lab-nfs-vol"`
  and read the spec again.
- **Do not try on a deployment you keep:** with `enable_nfs = false`, the data directory is on the
  pod's own disk, so every pod replacement starts without `config.php` and the installer runs again
  against a database that already has FreshRSS's tables. *Not tested.*

#### Watch out for

- Changing `nfs_mount_path` away from the data directory leaves FreshRSS writing to the pod's own
  disk — a healthy, empty share and lost configuration on the next restart.
- `job_active_deadline_seconds` is declared in Group 0 but not forwarded on this module.

#### Revert

Delete the marker: `kubectl exec -n "$NS" "$WL" -c "$APP" -- rm /var/www/FreshRSS/data/lab13-marker.txt`.
If you renamed the volume, set `nfs_volume_name = "nfs-data-volume"`.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an extra bucket, mount it into the FreshRSS pod with the GCS Fuse CSI driver, write to it, and encrypt the module's buckets with a customer-managed key.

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
  # mount_options REPLACES the defaults, so restate them; uid/gid 33 is www-data,
  # the user Apache runs FreshRSS as in the Debian-based image
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=33", "gid=33", "file-mode=0664", "dir-mode=0775"]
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

The write must reach the **bucket**, not just succeed in the container — the last command proves it. FreshRSS itself does not use this bucket: its files are on the NFS share (Lab 13) and its data in PostgreSQL. *GCS Fuse mounts and CMEK verified on `App_GKE`; not re-run on FreshRSS.*

#### Explore further

- Without the `uid`/`gid` options the mount is owned by root, so a process running as `www-data` could not write to it — the GKE Fuse driver does not default to a writable owner for non-root users. (`kubectl exec` runs as root, so test as the web user: `kubectl exec … -- su -s /bin/sh www-data -c 'touch /srv/gcs/x'`.)
- Upload a file from your shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) and list it from the pod after the stat cache expires (60 s).
- Note the backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless of `storage_buckets`.

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**.
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.
- A GCS mount path must not equal the PVC mount path (plan-time check). Never mount a bucket over `/var/www/FreshRSS/data`.

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** Point the app at a Redis server and understand exactly which variables the module injects, with and without a password.

**You will:** change the Redis port · set `redis_auth` and see `REDIS_URL` disappear and `REDIS_AUTH` appear as a secret.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (FreshRSS has no Redis support, so this lab inspects the injected configuration).

FreshRSS does not read any `REDIS_*` variable and `enable_redis` defaults to `false`; leave it off in
real use. The `enable_redis` and `redis_host` help texts still describe object caching for a
different product. With `enable_redis = true` and no `redis_host`, the host defaults to the NFS
server's address.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Injects REDIS_HOST and REDIS_PORT into the container. FreshRSS has no object-cache backend and does not read them, so this is inert here and defaults false. Not recommended for production FreshRSS deployments to reduce database load and improve page load times via persistent object caching. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server used by FreshRSS for object caching. Required when enable_redis is true. Leave empty to use the default Redis configuration. Override with an external Redis host such as a Memorystore instance. (e.g., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. Must match the port configured on the Redis instance. FreshRSS uses this to connect for object cache operations. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

```hcl
enable_redis = true                        # FreshRSS ignores it; this shows what is injected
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

With `enable_redis = true` but no password, `REDIS_URL=redis://<nfs-ip>:6380` is injected instead of `REDIS_AUTH`; the baseline (Redis off) has no `REDIS_*` variables at all. *Redis variable injection verified on `App_GKE`; not re-run on FreshRSS.*

#### Explore further

- Set `enable_redis = false`: all `REDIS_*` variables disappear. This is the right setting for FreshRSS.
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

> **Objective:** see which database settings are live, where FreshRSS keeps its database credentials, and understand why password rotation needs care on this module.

**You will:** confirm which variables really name the database · read the connection FreshRSS was installed with · read (or, on a throwaway deployment, run) automatic password rotation.
**Time:** 30–40 min · **Cost:** small (a rotation job and an Eventarc trigger) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine to provision. FreshRSS uses PostgreSQL. Use 'POSTGRES' for the latest supported version, a pinned version such as 'POSTGRES_15', or 'NONE' to skip database provisioning entirely. |
| `application_database_name` | `"freshrss"` | Yes | Name of the database to create within the Cloud SQL instance. Injected into FreshRSS as the DB_DATABASE environment variable. Only used when database_type is not 'NONE'. (e.g., 'freshrss', 'freshrss_production') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"freshrss"` | Yes | Username of the database user created for the FreshRSS application. Injected into the application as the DB_USERNAME environment variable. Only used when database_type is not 'NONE'. (e.g., 'freshrss', 'freshrss_svc') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length of the generated password (16–64). **Changing it on a running deployment breaks DB authentication** until the `db-create` job is re-run. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Only applies when database_type is a PostgreSQL variant (e.g., 'POSTGRES', 'POSTGRES_15'). |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database. Only used when enable_postgres_extensions is true and database_type is a PostgreSQL variant. (e.g., ['postgis', 'uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins listed in mysql_plugins after the database is provisioned. Only applies when database_type is a MySQL variant (e.g., 'MYSQL', 'MYSQL_8_0'). |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database. Only used when enable_mysql_plugins is true and database_type is a MySQL variant. (e.g., ['audit_log', 'validate_password']) |
| `enable_auto_password_rotation` | `false` | Yes | Deploys a rotator Cloud Run Job `<SERVICE>-pw-rotator`, a dispatcher service and an Eventarc trigger fired by the secret's rotation schedule (`secret_rotation_period`). |
| `rotation_propagation_delay_sec` | `90` | Yes | Time in seconds to wait after a new database password is written to Secret Manager before restarting the GKE pods. Allows Secret Manager global replication to complete so the new password is available to all pods before the old one is invalidated. Only used when enable_auto_password_rotation is true. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Additional env var name to expose the database password secret alongside the standard DB_PASSWORD. Set by wrapper modules for applications that expect a non-standard name. Leave empty to inject only DB_PASSWORD. (e.g., 'FRESHRSS_DB_PASSWORD') |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What each setting really does here.**

- `database_type` is merged into the FreshRSS application configuration and forwarded, so it is
  **live** — but it must stay PostgreSQL: the entrypoint always installs FreshRSS with
  `--db-type pgsql` and `db-init` uses a PostgreSQL client. The form offers `MYSQL`; choosing it
  would provision a MySQL database FreshRSS cannot use.
- `application_database_name` and `application_database_user` do not name anything: the database
  and user are named after the service (`$SERVICE`, hyphens as underscores), and the foundation
  injects those as `DB_NAME` and `DB_USER`.
- **FreshRSS does not read the database variables at run time.** On the **first** start the
  entrypoint passes `DB_HOST` (`127.0.0.1`, the proxy sidecar), `DB_USER`, `DB_NAME` and
  `DB_PASSWORD` to FreshRSS's installer, which writes them into `config.php` on the NFS share.
  Every later start finds `config.php` and skips the install, so FreshRSS keeps connecting with
  the values it was installed with.
- `enable_postgres_extensions` / `postgres_extensions` install extensions FreshRSS does not need.
  `enable_mysql_plugins` / `mysql_plugins` apply only to MySQL.
- The `db_*_env_var_name` aliases add copies of the connection variables under other names;
  FreshRSS reads none of them.

**Why rotation needs care here.** The rotation job changes the database user's password and the
secret, and the restarted pod receives the new `DB_PASSWORD` — but FreshRSS reads its password
from `config.php`, which still holds the old one. From the code, a rotation is therefore expected
to leave FreshRSS unable to reach its database until `config.php` is updated. *This was not
tested.* **Run the rotation steps only on a deployment you can throw away**, or read them and
leave rotation off.

#### Step 1 — Read the installed connection (safe on any deployment)

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo DB_NAME=$DB_NAME DB_USER=$DB_USER DB_HOST=$DB_HOST'
kubectl exec -n "$NS" "$WL" -c "$APP" -- grep -E "'(type|host|user|base)'" /var/www/FreshRSS/data/config.php
# 'type' => 'pgsql', 'host' => '127.0.0.1', 'user' => <DB_USER>, 'base' => <DB_NAME>
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
  'grep -q "$DB_PASSWORD" /var/www/FreshRSS/data/config.php && echo "config.php matches DB_PASSWORD" || echo "config.php differs"'
```

#### Step 2 — Configure (throwaway deployment only)

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Step 3 — Apply and rotate

**Update**. Creates the rotation job `<service>-pw-rotator` and the Eventarc trigger. ~5–8 minutes.
Then run one rotation:

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e admin-password -e github -e rotation | head -1)
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version
sleep 150
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "$URL/i/"
```

Then repeat the `config.php differs` check from Step 1. A non-200 from `/i/`, or `config.php
differs`, means FreshRSS is still using the old password. *The rotation mechanism is verified on
`Odoo_GKE`, where the app rewrites its password
from the environment on every boot; FreshRSS does not, which is why the expected outcome differs.*

#### Explore further

- To repair a deployment after a rotation, FreshRSS's own command-line tool can rewrite the
  connection in `config.php`; FreshRSS documents a `cli/reconfigure.php` script for this. Run it
  in the pod with the new `$DB_PASSWORD`. *Not tested here — check the tool's options with
  `php /var/www/FreshRSS/cli/reconfigure.php --help` first.*

#### Watch out for

- **Do not change `database_password_length` on a running deployment.** It writes a new password to
  Secret Manager while the database keeps the old one, and the old secret version is destroyed.
  Re-running `db-init` would then reset the database user to the new password, which still would
  not match `config.php`.
- **Do not change `database_type`.** `config.php` names PostgreSQL and this database.
- `database_type = "NONE"` with `enable_cloudsql_volume = true` fails the plan.

#### Revert

`enable_auto_password_rotation = false` (the job and trigger are deleted; the database keeps the
most recent password, which after a rotation no longer matches `config.php`).

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the database export, take a backup on demand, and know how to restore one.

**You will:** move the backup CronJob schedule and retention · run an export now and find the file in the backup bucket · see what a restore needs.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none. A restore (Step 4) needs a second deployment.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron (UTC) of the export CronJob `<SERVICE>-db-export`. |
| `backup_retention_days` | `7` | Yes | Days the backup job keeps its archives in `gcs-<SERVICE>-backups`: after a new backup is complete it removes older ones and keeps the newest three. Not a bucket lifecycle rule. |
| `enable_backup_import` | `false` | **No** | Runs the import Job `<SERVICE>-db-import`, restoring `backup_file` into an **empty** database. It refuses a database that already has tables. Requires a database and a `backup_file` (plan-time checks). |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | A bare **filename** in the backup bucket — the module builds the `gs://` URI itself. |
| `backup_format` | `"sql"` | Yes | `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. |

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

*Schedule, retention and export verified on `Odoo_GKE` and `App_GKE`, Group 17; not re-run on FreshRSS.*

#### Step 4 — A restore, if you need one

A backup made by this module holds the database (subscriptions, articles, users) **and** the shared disk (`config.php`, favicons, user files). A backup can only be restored into an **empty** database; on a site that already has data the import stops and changes nothing. So restore into a new deployment, and keep the old one until you have checked the result.

1. Find the newest backup file: `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Create a second deployment with **another `application_name`**, the `application_version` of the old
   site and `deploy_application = false`. This makes the empty database and the backups bucket, but does
   not start FreshRSS.
3. Copy the file from bucket to bucket. `<NEW_SERVICE>` is the service name of the new
   deployment:
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Update the new deployment. The job `<NEW_SERVICE>-db-import` restores the backup before FreshRSS starts:

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Sign in with an account of the **old** site, and check your subscriptions. The old site's
   passwords apply, the administrator's too; the password in the new site's secret does not.
6. Set `enable_backup_import = false` and update once more. The restored data stays.

The password of the database is not in the backup: in `config.php` the words `NOT-IN-THE-BACKUP` stand in its place. FreshRSS puts in the password and the address of the new site when it starts.

*These steps are read from the code; the restore was not run on FreshRSS.*

#### Explore further

- Download the export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) and list what is inside (`tar tzf <file>`): `database.sql`, and the files of the shared disk under `nfs_files/`.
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

*Custom SQL scripts verified on `App_GKE`; not
re-run on FreshRSS.* Keep your own tables apart from FreshRSS's (which carry the user name as a
prefix, for example `admin_entry`); never alter FreshRSS's tables from a script.

#### Explore further

- Add `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) and change any script so the Job is re-created; the count grows on each run because `02` is not idempotent — design real scripts to be safe to re-run.
- `custom_sql_scripts_use_root = true` and a `CREATE EXTENSION IF NOT EXISTS pg_trgm;` script shows when root is needed.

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

> **Objective:** Understand the HTTPS Gateway the baseline already runs — its `nip.io` certificate, static IP and health check — and what changes if you use your own domain or turn the Gateway off.

**You will:** inspect the Gateway, certificate and health-check policy · see that the Service has no second public door · learn what a domain change does to FreshRSS's recorded base URL.
**Time:** 25 min (plus certificate time if you add a domain) · **Cost:** a global external Application Load Balancer and a global static IP (already in the baseline) · **Prerequisites / external setup:** a domain and the ability to create a DNS `A` record, only if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods. Used to target VPC firewall rules. The default tag 'nfsserver' is required for NFS connectivity when enable_nfs is true. Add additional tags as needed for custom firewall rules. (e.g., ['allow-ingress', 'nfsserver']) Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Activates the Gateway (`gke-l7-global-external-managed`) with HTTP and HTTPS listeners and a Certificate Manager certificate. With no `application_domains`, the host is the dashed `<a-b-c-d>.nip.io` of the Gateway IP. |
| `application_domains` | `[]` | **No** | Your hostnames; each needs a DNS `A` record to the Gateway IP before the certificate can be issued. |
| `reserve_static_ip` | `true` | Yes | Reserves a static IP: `<SERVICE>-lb-ip` (regional) for a plain LoadBalancer, `<SERVICE>-gateway-ip` (global) for the Gateway. |
| `static_ip_name` | `""` | **No** | Overrides the IP resource name. Renaming releases the old address and reserves a **new** one — the IP and `nip.io` host change. |

The baseline already has `enable_custom_domain = true`, `application_domains = []` and
`reserve_static_ip = true`: a Gateway `$PREFIX-gateway`, a global IP `$SERVICE-gateway-ip`, an
HTTPRoute, a `HealthCheckPolicy` and a `GCPBackendPolicy`, and a certificate for the dashed
`<a-b-c-d>.nip.io` name.

#### Step 1 — Inspect

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /i/
kubectl get svc "$SERVICE" -n "$NS"                            # ClusterIP, EXTERNAL-IP <none>
curl -sI "http://$HOST/i/" | grep -i -E "^HTTP|^location"      # plain HTTP
curl -s "$URL/i/" | grep -o "<title>[^<]*</title>"             # Login · FreshRSS
```

*The `/i/` health-check policy and the Gateway serving `Login · FreshRSS` were recorded on this
module in an earlier test; Gateway, certificate and static-IP behaviour are verified on `App_GKE`.*

#### Step 2 — (optional) Use your own domain

```hcl
application_domains = ["rss.example.com"]
```

**Update**, then create an `A` record for `rss.example.com` pointing at `$GW_IP`. The certificate
stays `PROVISIONING` until DNS resolves, then becomes `ACTIVE` (10–60 minutes).

FreshRSS recorded its base URL (the `nip.io` URL) in `config.php` at install time, and the
installer does not run again, so the recorded URL does not follow the new domain. FreshRSS's pages
use relative links and should work on the new host; the recorded base URL matters for the API
address FreshRSS shows to mobile apps. Change it in FreshRSS's own **Administration → System
configuration** if needed. *None of this was tested.*

#### Explore further

- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate, and the same base-URL caveat as above.
- **Turning the Gateway off** (`enable_custom_domain = false`, with Cloud Armor, IAP and CDN off) returns the Service to `LoadBalancer` on plain HTTP at a regional IP — again a new address that `config.php` does not know.

#### Watch out for

- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- `network_tags` (default `["nfsserver"]`) is forwarded but the foundation applies it to nothing; NFS works without it.

#### Revert

```hcl
application_domains = []
static_ip_name      = ""
```

Remove any DNS record you created.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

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

Open `$URL/i/` in a browser signed in as an authorised user: after the Google sign-in you reach the FreshRSS login, whose own password still applies. A user not on the list sees an IAP access-denied page. *IAP on the Gateway verified on `App_GKE`; not re-run on FreshRSS.*

#### Explore further

- Mobile apps using FreshRSS's Google Reader or Fever API cannot complete a Google sign-in, so IAP blocks them. Use IAP only if every reader uses the browser.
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

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor on the baseline's Gateway · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/i/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/i/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/i/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

*Cloud Armor on the Gateway verified on `App_GKE`; not re-run on FreshRSS.*

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/i/"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway; with the Gateway on there is no other public address, unless `service_type = "NodePort"`.
- Feed fetching is outbound and unaffected by Cloud Armor.
- A CDN setting you add out-of-band is managed by GKE's Gateway controller, which may reset it when it reconciles the backend — re-check `enableCDN` after later updates.

#### Revert

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

The policy is detached and deleted; the Gateway stays, because `enable_custom_domain` keeps it.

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

*Audit logging and the VPC-SC skip report verified on `App_GKE`; not re-run on FreshRSS.*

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

1. **Inspect the workload:**

   ```bash
   kubectl get deploy,sts,pods,hpa,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers
   ```

2. **Keep one replica.** Leave `min_instance_count = max_instance_count = 1` (Lab 4): every pod
   runs the feed-refresh cron. The HPA never scales below one, so to free capacity on a lab project
   delete the deployment when you are done (Task 6).

3. **Update FreshRSS** by changing `application_version` (Lab 3). The pod is replaced (Recreate, a
   short outage) and FreshRSS applies its own migrations on start.

4. **Refresh feeds now** instead of waiting for the cron:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- su -s /bin/sh www-data -c 'php /var/www/FreshRSS/app/actualize_script.php' | tail -5
   ```

   *The script path is the one FreshRSS's own cron uses; not run in the test record.*

5. **Manage users and the admin password.** The generated password is used only when the first
   install creates `admin`; afterwards FreshRSS owns it. Change it in FreshRSS (**Settings →
   Profile**), or with FreshRSS's CLI in the pod (`php /var/www/FreshRSS/cli/update-user.php --help`).
   Changing the Secret Manager value does not change the FreshRSS password.

6. **Secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$PREFIX" --format="value(name)"
   kubectl get jobs,cronjobs -n "$NS"                       # db-create, db-init, db-export
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

7. **Back up both halves.** The `db-export` CronJob (Lab 17) puts both into one archive: the
   PostgreSQL dump, and the NFS share (`config.php`, favicons, user files) under `nfs_files/`. FreshRSS can also export each user's
   subscriptions as OPML (**Subscription management → Import / export**).

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs:**

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50             # entrypoint lines, then Apache access/error log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   resource.labels.container_name="freshrss"
   ```

2. **Monitoring** — with `support_users` set (Lab 2), open the `FreshRSS - GKE Dashboard`, and
   review **Alerting → Policies** and **Uptime checks** (Lab 10).

3. **Load-balancer view** — **Network services → Load balancing** shows request rate, latency and
   backend health for the Gateway, and Cloud Armor decisions appear in the load balancer's request
   logs (`resource.type="http_load_balancer"`).

4. **Feed health** — FreshRSS's own **Subscription management** page marks feeds that fail to
   refresh; check it after any network change (Lab 6).

---

## Task 5 — Troubleshoot & debug [Manual]

- **Gateway returns 503 while the pod is Ready with zero restarts:** the health check is failing.
  `kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}'`
  must show `/i/`, and `/i/` must return a literal 200 at the pod:

  ```bash
  POD_IP=$(kubectl get pods -n "$NS" -l app="$APP" -o jsonpath='{.items[0].status.podIP}')
  kubectl run dbg -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.10.1 -- \
    curl -s -o /dev/null -w '%{http_code}\n' "http://$POD_IP/i/"          # 200
  ```

  A path that redirects (such as `/`) passes kubelet but not the Gateway. This was the defect
  an earlier test fixed. Remember the probe is set by `liveness_probe`, not `health_check_config`.
- **Fresh Gateway returns 404/502 or refuses TLS:** wait 5–15 minutes after `PROGRAMMED` and up to
  an hour for the certificate; use `kubectl port-forward` meanwhile.
- **FreshRSS shows a database error after a password change or rotation:** `config.php` and the
  database disagree (Lab 16). Compare them with the Lab 16 Step 1 check.
- **The installer ran again / FreshRSS asks to be installed:** `config.php` is missing from the
  data directory — check that the NFS share is mounted at `/var/www/FreshRSS/data` (Lab 13).
- **Pod not Ready / CrashLoopBackOff:**

  ```bash
  kubectl describe pod -n "$NS" <pod>
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  The entrypoint logs `FreshRSS DB host resolved to: …` first; an empty host means the `DB_*`
  wiring is missing. `exitCode 137` with `reason: Error` is a probe kill, not out-of-memory.
- **Feeds stop updating:** check the cron (Task 2 step 5), network segmentation (Lab 6 blocks
  plain-HTTP feeds), and FreshRSS's subscription page for per-feed errors.
- **`db-init` Job stuck or failed:** `kubectl logs -n "$NS" job/"$SERVICE"-db-init --all-containers`.
  The script waits for PostgreSQL with no time limit, and if a `psql` step fails it exits before
  telling the proxy sidecar to stop.
- **Pending pod:** `kubectl describe pod` shows the reason — `exceeded quota` (Lab 8), Autopilot
  adding a node (wait), or `FailedScaleUp` (project CPU quota).
- **Image build failed:** see **Cloud Build → History**; a wrong `application_version` tag fails the
  `FROM` step and the pod keeps the previous image.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the
namespace and workload, the database and user, Secret Manager secrets (including the admin
password), buckets, Kubernetes Jobs, the Gateway, certificate and static IP, the Cloud Armor
policy and monitoring objects. Resources owned by **Services_GCP** (the VPC, GKE cluster, shared
Cloud SQL instance, NFS server, registry) are not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaim and disk if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete it, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Manual Jobs (`lab-cron-manual`, `lab-export-now`) | Removed with the namespace |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; destroy key versions in **Security → Key Management** if required |
| Lab 18 | Your staged SQL bucket | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | DNS `A` records for your own domain | Delete them at your DNS provider |
| Lab 20 | OAuth client and consent screen | **APIs & Services → Credentials** |
| Lab 12 | Binary Authorization attestor, note and signing key; project policy | Shared with other apps — leave unless the project is yours alone |

The files on the NFS share (`/share/<SERVICE>`) belong to the shared NFS server.

After deletion, confirm:

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

A global static IP can take 20–30 minutes to be released after its load balancer is deleted.

---

These Group 0 variables are declared by the FreshRSS module but **not forwarded** to the
foundation, so setting them changes nothing: `requires_services`, `require_services_gcp_module`,
`shared_users` (the platform enforces it, not Terraform), `technical_support_users`,
`explicit_secret_values`, `scripts_dir`, `network_name`, `gke_cluster_selection_mode`,
`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`, `sql_instance_name`,
`sql_instance_base_name`, `prereq_gke_subnet_cidr`, `prereq_gke_master_cidr_override`,
`prereq_subnet_cidr_override`, `binauthz_evaluation_mode`, `job_execution_wait_timeout`,
`job_active_deadline_seconds` and `extra_service_ports`.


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
| Lab 4 — Runtime & Scaling | Size the FreshRSS pod, keep it at one replica, and learn which runtime settings take effect and which do not |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend & Cluster | Isolate the namespace with a NetworkPolicy without breaking feed fetching, and tune shutdown and rollout timing |
| Lab 7 — StatefulSet / PVC | Convert the workload to a StatefulSet with a per-pod disk at a separate path, **prove** persistence, and see why the data directory stays on NFS |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | See why a single-replica FreshRSS gets no PodDisruptionBudget, and add topology spread constraints |
| Lab 10 — Observability | Tune the `liveness_probe` on `/i/` (which also drives the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs (and see what happens to `db-init`), a scheduled CronJob and a sibling service FreshRSS reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | See that FreshRSS's data directory is the NFS share, and prove `config.php` and your files survive a restart |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the web user, and encrypt it with CMEK |
| Lab 15 — Redis Cache | See which Redis variables the module injects — on an app that does not use Redis |
| Lab 16 — Database Backend | See which database settings are live, where FreshRSS keeps its database credentials, and why password rotation needs care |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see what a restore needs |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the app database |
| Lab 19 — Access & Networking | Inspect the baseline's HTTPS Gateway and `nip.io` certificate, and see what a domain or IP change does to FreshRSS's recorded base URL |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of FreshRSS with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
