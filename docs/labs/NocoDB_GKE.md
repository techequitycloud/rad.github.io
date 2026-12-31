---
title: "NocoDB on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy NocoDB on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# NocoDB on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/NocoDB_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for Cloud SQL,
the image build and the Gateway certificate; each feature lab 10–40 minutes; every lab end to end
about 8–9 hours.

NocoDB is an open-source no-code database platform: it turns a relational database into a
spreadsheet-like interface with grid, form, gallery and kanban views, and a REST API for every
table. The **NocoDB on GKE Autopilot** module builds a thin wrapper image with Cloud Build
(`FROM nocodb/nocodb:<NOCODB_VERSION>`; the default `application_version = "latest"` builds the
`latest` upstream tag) that adds one start script, `nocodb-entrypoint.sh`. On every start that
script turns the platform's `DB_*` variables into NocoDB's `NC_DB` connection URL (always
`127.0.0.1:5432`, the Cloud SQL Auth Proxy sidecar, with the password URL-encoded), sets
`NC_PUBLIC_URL` from the injected service URL, and then starts NocoDB. The module runs NocoDB as a
**Deployment** on the shared GKE Autopilot cluster, listening on port **8080**, with one replica
by default (`min_instance_count = 1`, `max_instance_count = 10` for the HPA) and a
**cloud-sql-proxy** sidecar. Its metadata lives in a dedicated **PostgreSQL** database and user on
the shared Cloud SQL instance, created by the `db-init` job. A generated JWT signing secret
(`NC_AUTH_JWT_SECRET`) and the generated first password of the super admin `admin@example.com` are
kept in Secret Manager. The app is published through a Gateway with a
Google-managed certificate on a `<a-b-c-d>.nip.io` hostname. It is a thin wrapper: the
NocoDB-specific pieces (the Dockerfile and start script, the `db-init` job, the two secrets, the
`uploads` bucket and `NC_REDIS_URL` when Redis is on) come from the shared NocoDB application
configuration, and everything else — networking, secrets, jobs, security and monitoring — comes
from the App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not about building
NocoDB bases. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  creating the first NocoDB account. Everyone does this.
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
| Task 1 | 1 | Deploy NocoDB with defaults, sign in as the administrator, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size and scale NocoDB with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isolate the NocoDB namespace with a NetworkPolicy and tune shutdown and rollout timing, while NocoDB still reaches Cloud SQL and the Gateway path still works | 25 min | No | Service mesh / Multi-Cluster Services optional, not needed |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Keep the app available during node upgrades with a PodDisruptionBudget and spread replicas across zones | 20 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | See the default `uploads` bucket mount that keeps attachments, prove an attachment survives a restart, mount the shared NFS share, and see why NFS also provides Redis | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Turn on NocoDB's Redis cache and see how a Redis password changes what is injected | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Add PostgreSQL extensions, expose the connection under extra env-var names, and rotate the database password without breaking NocoDB | 40 min | Small (rotation job + trigger) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see what a restore needs | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the app database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway API load balancer NocoDB is published through by default, its `nip.io` certificate and health check, and add your own domain | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of NocoDB with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy NocoDB from the RAD platform, sign in as its administrator, and locate every resource it
  provisions in the cluster and the project.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Rotate the database password and confirm NocoDB reconnects.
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
- `curl` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="nocodb"             # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy, secrets)
export WL="deploy/$SERVICE"                # NocoDB runs as a Deployment by default
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Run the derived-name block again after Task 1, once the namespace exists. More variables come
from the running deployment and are set in Tasks 1 and 2: `HOST` (the public HTTPS hostname),
`URL`, and the administrator account (`NC_EMAIL`, `NC_PASSWORD`).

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

What the defaults give you: one NocoDB pod (`1000m` CPU / `1Gi` limits) under an HPA that can
grow to 10 (`min_instance_count = 1`, `max_instance_count = 10`); a **Deployment** with the
**RollingUpdate** strategy (inferred, because NFS is off); a **cloud-sql-proxy** sidecar
(`enable_cloudsql_volume = true`); a PostgreSQL database and user on the shared Cloud SQL instance;
no NFS and no Redis (`enable_nfs = false`, `enable_redis = false`); a Gateway with a reserved
global IP, a Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); the database password and the JWT secret
(`secret-<tenant><hash>-nocodb-jwt-secret`) in Secret Manager, synced into the namespace; a daily
database export CronJob; and buckets `gcs-<service>-data` (the module's default `storage_buckets`
entry), `gcs-<service>-uploads` (added by the NocoDB configuration) and `gcs-<service>-backups`.
The `uploads` bucket is mounted into the pod at `/usr/app/data`; the other two are not mounted.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **NocoDB (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   wrapper image with Cloud Build, creates the secrets, the namespace, the Kubernetes Secrets
   synced from Secret Manager and the buckets, runs the `db-init` Job (`postgres:15-alpine`,
   `create-db-and-user.sh`) to create the database and user, then creates the Deployment and the
   Gateway. NocoDB creates its own tables on first start. A first deploy takes roughly
   **20–35 minutes** (Cloud SQL creation dominates when Services_GCP is new).

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a Deployment `$SERVICE` with one pod `2/2` (NocoDB plus `cloud-sql-proxy`), a completed
   `db-init` Job, a CronJob `$SERVICE-db-export`, no PVC, and a Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the NocoDB Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/api/v1/health` is the path of the startup, liveness and readiness probes and of
   the Gateway health check, which needs a literal `200`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/health"     # 200
   ```

   *HTTP 200 was recorded in the 2026-09-10 baseline.*

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, then
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/api/v1/health`.

2. **Sign in as the administrator.** At its first start, before the site is public, NocoDB creates
   the super admin `admin@example.com` with a generated password. The deployment's **Outputs** show
   `admin_password_secret`, the name of the Secret Manager secret that holds it. Keep the
   credentials in your shell for later checks:

   ```bash
   export NC_EMAIL="admin@example.com"
   export NC_PASSWORD="$(gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT")"
   curl -s -o /dev/null -w "%{http_code}\n" -H "Content-Type: application/json" \
     -d "{\"email\":\"${NC_EMAIL}\",\"password\":\"${NC_PASSWORD}\"}" "${URL}/api/v1/auth/user/signin"   # 200
   ```

   *Sign-in returning 200 was recorded in the 2026-09-10 baseline.* A sign-in exercises the
   database, so later labs reuse this command as a "NocoDB still reaches Cloud SQL" check.

   Open `$URL` in a browser, sign in with the same address and password (`echo "$NC_PASSWORD"`), and
   create a base and a table with a few rows — that proves NocoDB writes to PostgreSQL, not just
   that the page loads. If you change the password in NocoDB, update `NC_PASSWORD` too. Visitors can
   still create ordinary accounts; IAP (Lab 20) keeps them out.

3. **Check what NocoDB was told** (names only for secrets):

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'cat /proc/1/environ | tr "\0" "\n" | grep -E "^(NC_PUBLIC_URL|GKE_SERVICE_URL|DB_HOST|DB_NAME|DB_USER|GCS_BUCKET_NAME)="; printenv | cut -d= -f1 | grep -x -e NC_AUTH_JWT_SECRET -e DB_PASSWORD'
   ```

   Read `/proc/1/environ`, not a fresh `printenv`: `NC_PUBLIC_URL` and `NC_DB` are exported by the
   start script, so only the running process has them. Expected: `NC_PUBLIC_URL` equal to
   `GKE_SERVICE_URL` (`https://<a-b-c-d>.nip.io`), `DB_HOST` `127.0.0.1`, `DB_NAME` and `DB_USER`
   named after the service, and the names `NC_AUTH_JWT_SECRET` and `DB_PASSWORD` present.
   *The `NC_PUBLIC_URL` = `GKE_SERVICE_URL` equality was recorded in the 2026-09-10 baseline.*

4. **See what the baseline provisioned:**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # nocodb, cloud-sql-proxy
   gcloud sql databases list --instance="$(gcloud sql instances list --project="$PROJECT" --format='value(name)' --filter="databaseVersion~POSTGRES" | head -1)" \
     --project="$PROJECT" --format="value(name)" | grep "$APP"
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${APP}" --format="value(name)"
   ```

   Expect the three buckets listed in Task 1, the database named after the service, the JWT
   secret and the first administrator password. *Code only.*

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `NocoDB - GKE Dashboard (…)`. Google sends a verification email to new notification addresses.

*Verified on `App_GKE`, Group 2; not re-run on NocoDB.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/api/v1/health" >/dev/null; done`) to see request and CPU panels move.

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
| `application_name` | `"nocodb"` | **No** | Internal identifier for the application. (e.g., 'nocodb', 'nocodb-hr') |
| `application_display_name` | `"NocoDB"` | Yes | Human-readable name for the application. (e.g., 'NocoDB', 'NocoDB Production') |
| `application_description` | `"NocoDB on GKE Autopilot"` | Yes | Brief description of the application's purpose. (e.g., 'NocoDB on GKE') |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image. (e.g., '0.204.0', 'latest') |

#### Step 1 — Configure

```hcl
application_display_name = "NocoDB (lab)"                      # shows up in the dashboard title
application_description  = "NocoDB lab deployment"             # documentation only
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "NocoDB (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Verified on `App_GKE`, Group 3; not re-run on NocoDB.*

#### Explore further

- **Version bump:** set `application_version` to a NocoDB release tag published as `nocodb/nocodb:<tag>` (check Docker Hub first — the image build fails on a tag that does not exist). The default `latest` follows upstream at each rebuild. NocoDB migrates its own tables on start; take an export first (Lab 17), because a newer schema cannot be opened by an older version. Watch **Cloud Build → History** for a new build, then confirm the new tag: `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. The pods use `imagePullPolicy: Always` for custom images, so a rebuilt image under a reused tag is still pulled.

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. If the build fails the workload keeps the previous image.
- The baseline uses the **Recreate** strategy (NFS is mounted), so a version rollout has a brief outage while the old pod stops before the new one starts.

#### Revert

```hcl
application_display_name = "NocoDB"
application_description  = "NocoDB on GKE Autopilot"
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
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'prebuilt' to deploy an existing image URI, or 'custom' to build from source. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Sets the HPA minReplicas field. (e.g., 1, 2) |
| `max_instance_count` | `10` | Yes | Maximum number of pod replicas allowed. Sets the HPA maxReplicas field. (e.g., 10, 20) |
| `container_image` | `""` | Yes | Image URI. Image deployed to GKE. (e.g., 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `8080` | Yes | TCP port that the application listens on inside the container. NocoDB defaults to 8080. |
| `container_resources` | see `variables.tf` | Yes | CPU/Mem limits for the NocoDB container. Example: &#123; cpu_limit = "1000m", memory_limit = "1Gi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds the load balancer waits for a backend pod response. Valid range: 0–3600. (e.g., 300) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Dockerfile/Context for custom builds. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. Recommended to avoid registry rate limits. |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod for secure Unix socket connections to Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. |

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

Expected: the HPA shows `2/5` and two pods run. The resource columns show the sizes you set (Autopilot can round a size up to one it allows): the pods are replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`); the linked record is older.*

*Verified on `App_GKE`, Group 4; not re-run on NocoDB.* Two NocoDB replicas share one PostgreSQL database, so metadata and rows are consistent across them; `session_affinity = "ClientIP"` keeps a browser on one pod.

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` while `min_instance_count = 2`. The update fails at plan with *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Then try `min_instance_count = 1` with VPA on: it applies, `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`, and `kubectl get hpa -n "$NS"` shows **No resources found**.
- **Prebuilt image:** `container_image_source = "prebuilt"` with an empty `container_image` fails the plan — try it to see the message. A real prebuilt image must listen on `container_port` and answer the probe path, or the rollout never becomes Ready.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `max_instance_count` × the DB connections per pod must stay under Cloud SQL's `max_connections`; the baseline allows 10 NocoDB pods.
- **Attachments are shared between pods.** Every pod mounts the `uploads` bucket at `/usr/app/data`, where NocoDB stores uploaded files (see Lab 13), so with two pods a file uploaded through one is visible from the other, and files are kept when a pod is replaced. *Survival across a restart was tested on 25 December 2026; two pods were not tested.*
- `enable_cloudsql_volume` must stay `true`: the start script always connects to `127.0.0.1:5432`, which only the proxy sidecar provides.

#### Revert

```hcl
min_instance_count = 1
max_instance_count = 10
timeout_seconds    = 300
container_resources = { cpu_limit = "1000m", memory_limit = "1Gi" }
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
| `environment_variables` | `{}` | Yes | Static env vars injected into the container. (e.g., &#123; NC_DISABLE_TELE = "true" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables into the GKE pod. (e.g., &#123; NC_AUTH_JWT_SECRET = "nocodb-jwt-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. Configures Pub/Sub notifications. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. (e.g., 30) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/lab"  # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/lab / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/lab
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "secret-${PREFIX}-${APP}-jwt-secret" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. NocoDB ignores the `LAB_*` variables; they only demonstrate delivery. *Verified on `App_GKE`, Group 5; not re-run on NocoDB.*

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `secret_rotation_period` does not rotate anything — it only schedules notifications.
- **Do not override `NC_DB`, `NC_AUTH_JWT_SECRET` or the `NC_DB_*` names** through these maps: the start script prefers `NC_DB_HOST`/`NC_DB_USER`/… over the platform's `DB_*` values, and a new JWT secret signs every user out.
- NocoDB reads many `NC_*` settings from the environment (for example `NC_DISABLE_TELE = "true"` to turn off telemetry); set them here.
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

> **Objective:** isolate the NocoDB namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the Gateway path working.

**You will:** enable network segmentation; prove NocoDB still reaches Cloud SQL and the Gateway path still works; tune grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh — both optional and not required for this lab. You need `NC_EMAIL` / `NC_PASSWORD` from Task 2.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) by creating a ServiceExport for the application. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Workload Type. 'Deployment' or 'StatefulSet'. |
| `termination_grace_period_seconds` | `30` | Yes | Number of seconds Kubernetes waits after sending SIGTERM before forcibly terminating the container. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Creates Kubernetes NetworkPolicy resources to restrict ingress and egress traffic between pods. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy the application into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace in which to deploy the application resources. Leave empty to auto-generate. (e.g., 'nocodb-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | Session affinity mode for the Kubernetes Service. Use 'ClientIP' for stateful applications. (e.g., 'None' or 'ClientIP') |
| `deployment_timeout` | `1800` | Yes | Maximum number of seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"   # created as ClusterIP while the Gateway is on
```

#### Step 2 — Apply

Creates one NetworkPolicy; the pod template changes (grace period), so NocoDB rolls (RollingUpdate:
the new pod starts before the old one stops). 5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# NocoDB can still reach the database through the proxy, and the Gateway path still works
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/health"                    # 200
curl -s -o /dev/null -w "%{http_code}\n" -H "Content-Type: application/json" \
  -d "{\"email\":\"${NC_EMAIL}\",\"password\":\"${NC_PASSWORD}\"}" "${URL}/api/v1/auth/user/signin"   # 200: NocoDB reached its database
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges, DNS, HTTPS to Google APIs, the Cloud SQL instance's private IP, and the NFS server and
Redis when configured. *Verified on `Odoo_GKE`, Group 6; not re-run on NocoDB.* The Cloud SQL rule was fixed during that test (it had allowed only
`10.0.0.0/8`); a sign-in after the policy is the check that matters on NocoDB.

#### Explore further

- Start a throwaway pod in another namespace and try to reach NocoDB directly — it should time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/api/v1/health`.
- Read the egress rules and note the Cloud SQL rule targets the instance's real private IP.

#### Watch out for

- **Outbound integrations.** NocoDB webhooks, SMTP and external-database connections leave the pod
  on whatever port they use. HTTPS (443) is allowed; SMTP on 587, or an external PostgreSQL or
  MySQL source on 5432/3306, is blocked with no change in NocoDB until you remove the policy.
  *Code reading of the policy; not tested on NocoDB.*
- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy` — the description says *"Not referenced"*, but this module does pass it
  to the foundation. Left `null` it resolves to `RollingUpdate` here (no NFS); with NFS on (Lab 13)
  it becomes `Recreate`. Check with `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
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
| `stateful_pvc_enabled` | `null` | **No** | Enables PersistentVolumeClaim templates in the StatefulSet spec. Only applies when workload_type is 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Only used when stateful_pvc_enabled is true. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Filesystem path inside each pod container where the per-pod PVC is mounted. Only used when stateful_pvc_enabled is true. (e.g., '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. Leave null to use the cluster's default StorageClass. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service alongside the StatefulSet. Only applies when workload_type is 'StatefulSet'. |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created, updated, and deleted in the StatefulSet. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update Strategy for StatefulSet. 'RollingUpdate' vs 'OnDelete'. |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave fsGroup unset. |

#### Step 1 — Configure

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # a new path; must not equal nfs_mount_path
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # NocoDB runs as root here, so this only matters for non-root sidecars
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata            # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/health"   # 200 — still serving
```

*Verified on `App_GKE`, Group 7; not re-run on NocoDB.* The marker proves the disk; NocoDB's tables stay in Cloud SQL throughout.

#### Explore further

- **Put NocoDB's attachments on the disk:** `stateful_pvc_mount_path = "/usr/app/data"` (NocoDB's local data directory, where uploads go by default). The default `uploads` bucket mount (Lab 13) gives way and attachments are then on the disk. With one replica that keeps them across restarts; with two, each pod has its own disk and its own files. Files already in the bucket are not copied to the disk. *Checked in a plan, not on a running site.*
- With NFS on (Lab 13), try the same path for both mechanisms: the plan fails — *"A container cannot mount two volumes at one path."*
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- Raise `min_instance_count` to 2: a second pod `$SERVICE-1` starts only after `-0` is Ready (`OrderedReady`) and gets its **own** PVC `data-$SERVICE-1` — per-pod storage is not shared storage (use NFS, Lab 13, for that).
- NocoDB's real state is the PostgreSQL database, and its attachments are in the `uploads` bucket by default; a PVC matters only if you mount it on NocoDB's local data directory, or for other files you write to its mount path.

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
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods in the namespace. Leave empty for no quota. Must use binary unit suffixes (e.g., '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods in the namespace. Leave empty for no quota. Must use binary unit suffixes (e.g., '8Gi', '16384Mi'). |

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

`quota_max_pods`, `quota_max_services` and `quota_max_pvcs` are declared on this module (hidden,
Group 0) but **not passed to the foundation**, so object-count limits cannot be set here.

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Expected: `Used` shows the running pod(s) — app plus proxy sidecar — well under `Hard`.

*Verified on `App_GKE`, Group 8; not re-run on NocoDB.* Size the quota for NocoDB's rolling update: two NocoDB pods plus their proxy sidecars exist at once during every rollout, and the `db-export` Job needs room too.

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
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget (PDB) that limits how many pods can be simultaneously unavailable during voluntary disruptions. |
| `pdb_min_available` | `"1"` | Yes | Minimum number or percentage of pods that must remain available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds Kubernetes TopologySpreadConstraints to distribute pods evenly across GKE node zones. Recommended for production deployments with min_instance_count > 1. |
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

**Update**. The PDB is updated, the pod template gains the spread constraints (a rollout), and the HPA scales to 2. ~5–10 minutes. On a StatefulSet (if you kept Lab 7) you may see the provider's "Missing Resource Identity" error — re-run **Update**.

#### Step 3 — Verify

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Verified on `App_GKE`, Group 9; not re-run on NocoDB.*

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
max_instance_count     = 10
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
| `health_check_config` | see `variables.tf` | Yes | Liveness Probe config. NocoDB exposes /api/v1/health for health checks. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup Probe config. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime Check config. Example: &#123; enabled = true, path = "/api/v1/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

#### Step 1 — Configure

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/v1/health"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/v1/health"   # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/v1/health"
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

On this module `health_check_config` is **live**: the wrapper passes it to the NocoDB configuration as `liveness_probe`, which the foundation uses for the liveness and readiness probes **and** the Gateway health check. `startup_probe_config` likewise becomes the startup probe. Both default to `/api/v1/health` (startup: 30 s delay, every 10 s; liveness: 30 s delay, every 30 s).

#### Step 2 — Apply

**Update**. The pod template changes (a rollout), an uptime check and an alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/v1/health   60s
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/health
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions. *Verified on `App_GKE`, Group 10; not re-run on NocoDB.*

#### Explore further

- Point the uptime check at `/` instead: NocoDB serves its web app there, which proves the front end is served as well as the API. Check first that `/` answers a literal 200 and not a redirect (`curl -s -o /dev/null -w '%{http_code}' "$URL/"`). *Code only.*
- Break the liveness probe on purpose (`path = "/nope"`): the app returns 404, kubelet restarts the container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts climbing. Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check (which needs a literal 200), and on this module the Gateway is on from the start — a bad path shows up as a Gateway 503 behind a Ready pod.

#### Revert

```hcl
startup_probe_config = { enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }
health_check_config  = { enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/api/v1/health" }
alert_policies       = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (beside the default `db-init`) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Init Jobs. Kubernetes Jobs to run before app starts. NocoDB handles its own database migrations on first start. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. (e.g., '0 2 * * *') |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services. Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # optional: a job named db-init replaces the built-in one
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "scripts/create-db-and-user.sh"      # NocoDB's own script, as in the default
    secret_env_vars  = { DB_PASSWORD = "DB_PASSWORD", ROOT_PASSWORD = "ROOT_PASSWORD" }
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
  "fetch(process.env.NGINX_URL).then(r=>r.text().then(b=>console.log(r.status,b.slice(0,40))))"
# 200 <!DOCTYPE html>...
```

*Verified on `Odoo_GKE`, Group 11; not re-run on NocoDB.* The `node -e` call assumes the image's Node.js has `fetch` (Node 18+) — *not verified on this image*. On NocoDB the `needs_db` and `needs_secrets` fields you set are **dropped** by the NocoDB configuration, so every job here still gets the Cloud SQL proxy sidecar and the DB secrets (harmless for these jobs).

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs you supply run alongside NocoDB's default `db-init`; a job with the same name **replaces** it, as above. The script path is relative to the NocoDB configuration's directory; `scripts/db-init.sh` does not exist there.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []          # empty: only NocoDB's default db-init job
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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger that automatically builds and deploys the application on git push. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository to connect to Cloud Build. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT) required to create the Cloud Build GitHub connection. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Preferred for organisation-level repositories. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced Trigger Config. Branches, files, etc. Example: &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Build trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger to be true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Cloud Deploy Stages. Defines promotion pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true            # the policy's evaluation mode stays ALWAYS_ALLOW
```

#### Step 2 — Apply

`binauthz_evaluation_mode` is declared on this module but **not passed to the foundation**, so the foundation's default `ALWAYS_ALLOW` always applies here.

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

*Verified on `App_GKE`, Group 12; not re-run on NocoDB.*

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

> **Objective:** see the default `uploads` bucket mount on NocoDB's local data directory, which makes uploaded attachments survive a pod replacement and shares them between replicas, mount the shared NFS share beside it, and recognise that the NFS VM also provides Redis.

**You will:** turn NFS on at `/mnt/nfs` · write, restart, read · upload an attachment and see it survive · compare `NFS_SERVER_IP` with `REDIS_HOST`.
**Time:** 25 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** a base with an **Attachment** field (Task 2).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. The deployment ID is appended to ensure uniqueness. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**Why this matters on NocoDB.** NocoDB keeps its tables in PostgreSQL, but by default it stores
uploaded **attachments** as files under its local data directory, `/usr/app/data` (NocoDB's
documented default). The module mounts the `uploads` bucket (`gcs-<SERVICE>-uploads`) on that
directory with GCS Fuse, so attachments are kept in the bucket when the pod is replaced. You do
not need NFS for them. The module also
injects `GCS_BUCKET_NAME` and `GCS_BASE_URL` (the `uploads` bucket), but NocoDB does not read those
variables.
*Tested on this module on 25 December 2026: an attached file was still there, identical, after a
restart and a second apply. That files are lost without the mount is NocoDB's documented default;
we did not test it.*

**If this deployment is older than the mount, download your attachments before you update.** Files
uploaded before the update are inside the pod. The update replaces the pod and they are lost.
Nothing copies them into the bucket.

#### Step 1 — Configure

```hcl
enable_nfs      = true
nfs_mount_path  = "/mnt/nfs"          # the default; /usr/app/data already holds the uploads bucket
nfs_volume_name = "nfs-data-volume"
```

#### Step 2 — Apply

**Update** (warning: `enable_nfs` is not update-safe). The pod template changes; with NFS mounted
the inferred strategy becomes **Recreate**, so the old pod stops before the new one starts (a short
gap). ~5 minutes. Attachments are in the `uploads` bucket and are not affected.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /mnt/nfs        nfs-data-volume
# /usr/app/data   uploads            (the default GCS Fuse mount; it is there with NFS off too)
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /mnt/nfs             # an NFS filesystem (server:/share/<SERVICE>)
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /mnt/nfs/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /mnt/nfs/marker.txt        # lab13-marker
```

Then upload a file to an **Attachment** field in NocoDB, restart the pod again, and open the
record again: the attachment still downloads and is the same file. This works with NFS on or off,
because the file is in the bucket. `gcloud storage ls -r "gs://gcs-$SERVICE-uploads/" | head`
shows where NocoDB put it. The NFS mount, the Recreate strategy and the marker are verified on
`App_GKE` (Group 13); the attachment step was
tested on NocoDB on 25 December 2026 (restart and a second apply, file identical).

#### Explore further

- Compare the two addresses: `kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'`.
  With `enable_redis = true` and no `redis_host` (Lab 15) they are equal: the NFS VM is NocoDB's
  Redis, and turning NFS off would remove the cache host.
- Scale to two replicas (Lab 4): both pods see the same attachments, because they mount the same
  `uploads` bucket (not tested).

#### Watch out for

- NocoDB does not write to the share. The default `nfs_mount_path = "/mnt/nfs"`
  gives NocoDB a healthy, empty share it never uses.
- With `nfs_mount_path = "/usr/app/data"` the `uploads` bucket mount gives way and attachments are
  then on the NFS share. Files already in the bucket are not copied to the share. *Checked in a
  plan, not on a running site.*
- Links to attachments are temporary (signed). A saved link stops working; open the record again.
- NFS lacks the locking that SQLite-style stores need. NocoDB's metadata is in PostgreSQL here
  (`NC_DB`) and its attachments are in the `uploads` bucket, so NocoDB puts nothing on the share.
- `enable_nfs`'s description says "Cloud Filestore"; the share is on the `Services_GCP` NFS VM.
- `job_active_deadline_seconds` appears in the foundation's version of this lab but is **not
  passed to the foundation** by this module.

#### Revert

```hcl
enable_nfs     = false
nfs_mount_path = "/mnt/nfs"
```

The strategy goes back to RollingUpdate. Files on the share (`/share/<SERVICE>`) stay until the
deployment is deleted. Attachments are in the `uploads` bucket and are not affected.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | see `variables.tf` | **No** | Cloud Storage bucket configurations. Example: [&#123; name_suffix = "uploads", location = "US", storage_class = "STANDARD", force_destroy = true }]. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse Volumes. Mounts GCS buckets via CSI. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the Cloud KMS encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from Artifact Registry. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },            # keep the default entry, or its bucket is deleted
  { name_suffix = "assets", versioning_enabled = true },   # -> gs://gcs-<SERVICE>-assets
]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # NocoDB runs as root in this image, so the default mount options are enough
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket and possibly a KMS key are created, and the pod is recreated with the extra mount (the Fuse sidecar is already there for the default `uploads` mount). ~8 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves it.

*Verified on `App_GKE`, Group 14; not re-run on NocoDB.* On NocoDB the write succeeds without `uid`/`gid` options because the wrapper image runs NocoDB as `root` (`USER root` in its Dockerfile); *code only*.

#### Explore further

- The `uploads` bucket the NocoDB configuration creates is mounted by default at `/usr/app/data`, so attachments are stored in Cloud Storage without any setting here (Lab 13). It is also passed to the app as `GCS_BUCKET_NAME` / `GCS_BASE_URL`, which NocoDB does not read. Entries you put in `gcs_volumes` are added to that mount; only an entry with `mount_path = "/usr/app/data"` takes its place (checked in a plan, not on a running site). With `create_cloud_storage = false` the module creates no bucket but still mounts `gcs-$SERVICE-uploads`: create a bucket with that name first, or the pod does not start (from the code, not tested). GCS Fuse has no file locking, which is fine for whole-file attachments. *Attachment survival tested 25 December 2026; the rest is code only.*
- Upload a file from your shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) and list it from the pod after the stat cache expires (60 s).
- Note the backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless of `storage_buckets`.

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**. The default list has one entry (`data`); keep it when you add your own, as in Step 1's revert. The `uploads` and `backups` buckets come from elsewhere and are not affected.
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.
- A GCS mount path must not equal the PVC mount path (plan-time check).

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # the default; DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---


---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** turn on NocoDB's Redis cache and understand exactly what the module injects, with and without a Redis password.

**You will:** enable Redis on the shared NFS VM and see `NC_REDIS_URL` appear · read NocoDB's start log · see what a password changes.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** `enable_nfs = true` (Lab 13) or your own Redis host — the default Redis host **is** the NFS server.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis as the NocoDB cache backend. When true, configure redis_host and redis_port. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Required when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

NocoDB uses Redis as an optional cache through `NC_REDIS_URL`. The NocoDB configuration builds
that URL itself: `redis://<host>:<port>`, where `<host>` is `redis_host` or, when empty, the
placeholder `$(NFS_SERVER_IP)`, which the start script replaces with the NFS server's address.
The foundation separately injects `REDIS_HOST`, `REDIS_PORT` and `REDIS_URL`, which NocoDB does
not read. With `redis_auth` set, `NC_REDIS_URL` embeds the password and is therefore delivered as a
Secret Manager secret (`secret-<tenant><hash>-nocodb-redis-url`) instead of a plain variable.

#### Step 1 — Configure

```hcl
enable_nfs   = true           # provides the Redis host (Lab 13); skip if you set redis_host
enable_redis = true
redis_port   = "6379"
```

#### Step 2 — Apply

**Update**. The pod rolls with the new variables. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{"\n"}{end}' | grep -E "REDIS|NFS_SERVER"
# NC_REDIS_URL  redis://$(NFS_SERVER_IP):6379   (placeholder, resolved at start)
# REDIS_HOST    <nfs-ip>      NFS_SERVER_IP <nfs-ip>
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'cat /proc/1/environ | tr "\0" "\n" | grep ^NC_REDIS_URL='
# NC_REDIS_URL=redis://<nfs-ip>:6379
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/health"     # 200
```

*Code only on NocoDB.* The foundation's Redis injection and the NFS-as-Redis default are
verified on `App_GKE` (Group 15); the NetworkPolicy
rule for Redis on `Odoo_GKE` (Group 15).

#### Explore further

- Set `redis_auth = "lab-redis-password"` (the shared Redis on the NFS VM has no password, so
  NocoDB's cache connection will then fail — try this only against your own Redis with
  `redis_host`). `NC_REDIS_URL` moves from a plain value to a `secretKeyRef`, and the foundation
  stops composing `REDIS_URL`.
- Point `redis_host` at a Memorystore instance's private IP (`gcloud redis instances list --region="$REGION"`).

#### Watch out for

- **The start script logs the Redis URL.** When `redis_host` is empty, the start script prints
  `Expanded NC_REDIS_URL: …` after substituting the NFS address. With `redis_auth` set, that line
  contains the **password** in clear text in the container log. Set `redis_host` explicitly when
  you use a password. *Code reading.*
- `enable_redis = true` with `enable_nfs = false` and no `redis_host` fails the plan: the default
  Redis host **is** the NFS server. Set one or the other.
- One Redis serves the whole tenant; other apps on the same NFS VM share its keyspace.

#### Revert

```hcl
enable_redis = false
redis_auth   = ""
enable_nfs   = false          # only if you turned it on for this lab
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** extend NocoDB's PostgreSQL database with extensions, expose its connection under extra env-var names, and rotate its password without breaking NocoDB.

**You will:** install `pg_trgm` and `unaccent`; add `LAB_DB_*` aliases; enable automatic rotation and run one rotation end to end.
**Time:** 40 min · **Cost:** small (a Cloud Run job and Eventarc trigger for rotation) · **Prerequisites:** `NC_EMAIL` / `NC_PASSWORD` from Task 2.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES"` | **No** | DB Engine. NocoDB supports PostgreSQL and MySQL. (e.g., 'POSTGRES_15', 'MYSQL_8_0', 'NONE') |
| `application_database_name` | `"nocodb"` | Yes | Name of the database to create within the Cloud SQL instance. (e.g., 'nocodb', 'nocodb_db') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"nocodb"` | Yes | Username of the database user created for the application. (e.g., 'nocodb', 'nocodb_svc') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions. Only applies to PostgreSQL database types. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database. (e.g., ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins listed in mysql_plugins. Only applies to MySQL database types. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database. |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of the database user password via a Kubernetes CronJob and Eventarc trigger. |
| `rotation_propagation_delay_sec` | `90` | Yes | Time in seconds to wait after a new database password is written to Secret Manager before restarting GKE pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

NocoDB needs no extensions; this lab installs two common ones to show the mechanism. The aliases
use neutral `LAB_DB_*` names on purpose: the start script prefers `NC_DB_HOST`, `NC_DB_USER`,
`NC_DB_PASSWORD` and `NC_DB_NAME` over the platform's `DB_*` values, so never point an alias at
those names.

#### Step 1 — Configure

```hcl
database_type                  = "POSTGRES"
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm", "unaccent"]   # for demonstration; NocoDB does not need them
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LAB_DB_HOST"
db_port_env_var_name           = "LAB_DB_PORT"
db_user_env_var_name           = "LAB_DB_USER"
db_password_env_var_name       = "LAB_DB_PASSWORD"
db_name_env_var_name           = "LAB_DB_NAME"
```

#### Step 2 — Apply

Creates the extensions job, the rotation job `<service>-pw-rotator`, the Eventarc trigger
`<service>-pw-rot-trigger`, and rolls NocoDB with the alias env vars. 8–15 minutes.

#### Step 3 — Verify

```bash
# Aliases equal the standard variables
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST $DB_NAME=$LAB_DB_NAME $DB_USER=$LAB_DB_USER"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
kubectl get jobs -n "$NS" | grep -i ext                     # the extensions job, COMPLETIONS 1/1
```

The NocoDB image has no `psql`. To see the extensions, attach a temporary PostgreSQL client to the
running pod — it shares the pod's network, so `127.0.0.1:5432` is the proxy sidecar:

```bash
POD=$(kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].metadata.name}')
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'echo "user=$DB_USER db=$DB_NAME"'
kubectl debug -n "$NS" "$POD" -it --image=postgres:15-alpine -- sh
# inside: psql -h 127.0.0.1 -U <user> -d <db> -tAc "select extname from pg_extension order by 1"
#         password: gcloud secrets versions access latest --secret="$DB_SECRET" (DB_SECRET is set below)
```

*Code only for the debug container.*

Now run one rotation end to end:

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e master-password -e github -e rotation -e jwt -e redis | head -1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart NocoDB so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" -H "Content-Type: application/json" \
  -d "{\"email\":\"${NC_EMAIL}\",\"password\":\"${NC_PASSWORD}\"}" "${URL}/api/v1/auth/user/signin"   # 200
```

NocoDB's start script rebuilds `NC_DB` from `DB_PASSWORD` on every start (URL-encoding it), so
after the restart NocoDB connects with the rotated password. *Verified on `Odoo_GKE`, Group 16; not re-run on NocoDB.* The rotation path was fixed
during that test and then proven with a real rotation and restart; the NocoDB start-script step
is *code only*.

#### Explore further

- Try `postgres_extensions = ["not_a_real_ext"]` and read the extensions job's log to see a failure
  reported clearly.

#### Watch out for

- **Restart after a rotation.** The running pod keeps the password it started with; once the old
  password is disabled, new database connections from that pod can fail until it restarts.
- **Do not change `database_password_length` on a running deployment.** It writes a new password to
  Secret Manager while the database keeps the old one, and the old secret version is destroyed —
  database connections fail until the `db-init` job is re-run. Rotation (above) is the supported
  way to change the password.
- `application_database_name` / `application_database_user` change nothing; the database and user
  are always named after the service (`printenv DB_NAME` shows the real name).
- `database_type = "NONE"` would also require `enable_cloudsql_volume = false` (a plan-time rule),
  and NocoDB's start script always builds a PostgreSQL connection — leave it `POSTGRES`.
- The description of `database_type` says NocoDB supports MySQL. The start script only builds a
  `pg://` URL, so a MySQL engine would not work with this module.

#### Revert

`enable_postgres_extensions = false`, `postgres_extensions = []` (installed extensions stay in the
database — harmless), `enable_auto_password_rotation = false` (the job and trigger are deleted;
the current password stays valid), all five `db_*_env_var_name` back to `""`.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the database export, take a backup on demand, and know how to restore one.

**You will:** move the backup CronJob schedule and retention · run an export now and find the file in the backup bucket · see what a restore needs.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none. A restore (Step 4) needs a second deployment.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Backup cron schedule. (e.g., '0 2 * * *' for daily at 2am) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7, 30) |
| `enable_backup_import` | `false` | **No** | Runs the import Job `<SERVICE>-db-import`, restoring `backup_file` into an **empty** database. It refuses a database that already has tables. Requires a database and a `backup_file` (plan-time checks). |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to import. |
| `backup_format` | `"sql"` | Yes | Backup file format. (e.g., 'sql', 'tar', 'gz', 'auto') |

Everything NocoDB keeps that matters — users, bases, tables, rows, views, API tokens — is in its
PostgreSQL database. Attachments are files in the `uploads` bucket (Lab 13); the backup job copies
them into the folder `files/` of the backups bucket. NocoDB stages no sample `backup.sql`.

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. The CronJob schedule and the backup job's retention setting are updated in place. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

*Verified on `Odoo_GKE`, Group 17; not re-run on NocoDB.*

#### Step 4 — A restore, if you need one

A backup can only be restored into an **empty** database; on a site that already has data the import stops and changes nothing. So restore into a new deployment, and keep the old one until you have checked the result.

1. Find the newest backup file: `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Create a second deployment with **another `application_name`**, the `application_version` of the old
   site and `deploy_application = false`. This makes the empty database and the backups bucket, but does
   not start NocoDB.
3. Copy the file from bucket to bucket. `<NEW_SERVICE>` is the service name of the new
   deployment:

   ```bash
   gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"
   gcloud storage rsync -r "gs://gcs-$SERVICE-backups/files" "gs://gcs-<NEW_SERVICE>-backups/files"   # the files from the buckets; leave this out if there is no folder files/
   ```

4. Update the new deployment. The job `<NEW_SERVICE>-db-import` restores the backup before NocoDB starts:

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Sign in with an account of the **old** site, and open a base, and a record with an attachment. The old site's
   passwords apply, the administrator's too; the password in the new site's secret does not.
6. Set `enable_backup_import = false` and update once more. The restored data stays.

*These steps are read from the code; the restore was not run on NocoDB.*

#### Explore further

- Download the export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) and list what is inside (`tar tzf <file>`): `database.sql`. NocoDB's metadata tables (`nc_*`) and your own tables are all in it.
- Try `enable_backup_import = true` with `backup_file = ""`: the plan fails.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- `backup_file` is a filename, not a `gs://` URI.
- Delete your manual Job afterwards: `kubectl delete job lab-export-now -n "$NS"`.
- The archive does **not** hold attachments: they are in `files/uploads/` of the backups bucket, as one copy that every backup brings up to date. NocoDB's external data sources are in no backup.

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
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are executed. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes the custom SQL scripts as the root database user. Only used when enable_custom_sql_scripts is true. |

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

*Verified on `Odoo_GKE`, Group 18; not re-run on NocoDB.* The scripts run as the application user against NocoDB's database; do not create or alter NocoDB's own `nc_*` tables this way.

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

> **Objective:** Understand the Gateway API global load balancer NocoDB is published through by default — its `nip.io` certificate, health check and static IP — and move it to your own domain.

**You will:** read back the Gateway the baseline already created · see its health check mirror NocoDB's liveness probe · add your own domain · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods. The 'nfsserver' tag is required for NFS connectivity when enable_nfs is true. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress resource to route traffic using the hostnames specified in application_domains. |
| `application_domains` | `[]` | **No** | Custom domain names to associate with the application Ingress. Only used when enable_custom_domain is true. (e.g., ['nocodb.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisions a global static external IP address for the load balancer. Recommended for production deployments. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to automatically generate. |

#### Step 1 — Configure

The baseline already has the Gateway on (`enable_custom_domain = true`, `application_domains = []`,
`reserve_static_ip = true`), so start with Step 3 to read it back. To add your own domain:

```hcl
enable_custom_domain = true
application_domains  = ["nocodb.example.com"]   # your domain
reserve_static_ip    = true
```

#### Step 2 — Apply

**Update**. A Certificate Manager certificate for your domain is added to the Gateway's certificate map; the Gateway IP does not change. After the apply, create an `A` record for the domain pointing at the Gateway IP (`$GW_IP`) and browse the new host once DNS resolves. The baseline Gateway consists of a global IP `$SERVICE-gateway-ip`, a Gateway `$PREFIX-gateway`, an HTTPRoute `$PREFIX-route`, a `HealthCheckPolicy`, a `GCPBackendPolicy`, and Certificate Manager objects `$SERVICE-cert-nipio` / `$SERVICE-cert-map`.

`NC_PUBLIC_URL` (the address NocoDB uses in shared-view links and invitation emails) follows `GKE_SERVICE_URL`, the platform's single service URL. Check which host it names after adding a domain (Step 3) before you send links out.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/health"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'cat /proc/1/environ | tr "\0" "\n" | grep -E "^(GKE_SERVICE_URL|NC_PUBLIC_URL)="' 
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. *HTTP 200 through the Gateway and `NC_PUBLIC_URL` = `GKE_SERVICE_URL` were recorded in the 2026-09-10 baseline; custom domains and static-IP renaming are verified on `App_GKE` (Group 19) and the managed certificate on `Odoo_GKE` (Group 19); not re-run on NocoDB.*

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Turn the Gateway off** (`enable_custom_domain = false`): the Gateway, certificate and global IP are deleted, a regional `$SERVICE-lb-ip` is reserved, and the Service becomes an L4 `LoadBalancer` on **plain HTTP** — NocoDB sign-ins and API tokens would then cross the internet unencrypted, and `NC_PUBLIC_URL` changes to the new address. Turn it back on afterwards. *Code only on NocoDB.*
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags). The field's description says the `nfsserver` tag is *required* for NFS; the foundation never applies these tags, so it is not.

#### Watch out for

- Switching the Gateway on or off changes the public address: on, the regional LB IP is released; off, a new regional IP is reserved. Update DNS records and bookmarks accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

If you renamed the static IP, reverting re-addresses the Gateway again (new IP, new `nip.io` host, new certificate) — re-read `HOST` and `URL` (Task 1, step 4). Remove any DNS record you created.

---


---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (it is, in the baseline); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy (IAP) to require Google identity authentication. When enabled, provide iap_oauth_client_id and iap_oauth_client_secret. |
| `iap_authorized_users` | `[]` | Yes | IAP User Allowlist. Grants access to users via IAP. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | IAP Group Allowlist. Grants access to groups via IAP. (e.g., ['group:devs@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. Required when enable_iap is true. |
| `iap_support_email` | `""` | Yes | Support email address displayed on the OAuth consent screen. Required when enable_iap is true. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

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

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach NocoDB's own sign-in page — IAP is a second gate, not a replacement for NocoDB accounts. A user not on the list sees an IAP access-denied page. *IAP passed on NocoDB in the 2026-09-10 baseline rotation; the plan-time guards are verified on `App_GKE` (Group 20) and the 302 to Google sign-in on `Odoo_GKE` (Group 20).*

#### Explore further

- **IAP also gates NocoDB's API and shared views.** Scripts using an API token, public shared-view and form links, and webhooks into NocoDB cannot present a Google identity, so they stop working. IAP suits an internal-only NocoDB. *Code only.*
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

`curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/health"` returns 200 again. Delete the OAuth client in the Console if you no longer need it.

---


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
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). The policy is created and attached to the Gateway's backend; the Gateway and its address do not change. ~10 minutes.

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

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

*Verified on `Odoo_GKE`, Group 21; not re-run on NocoDB.* — XSS/SQLi 403 after ~7 min. Cloud Armor passed on NocoDB in the 2026-09-10 baseline rotation. The OWASP rules inspect request bodies and query strings, and NocoDB's API carries user data and filter expressions in both: a cell value or a `where` filter that looks like SQL can be refused with 403. If saves or filters start failing, read the load balancer's request log for the rule that fired.

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/health"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. A remaining external L4 IP on the Service (Lab 19 *Explore further*) is not protected.
- CDN caching in front of NocoDB's API can serve one user's response to another if a response is cacheable; leave CDN off unless you have checked the cache headers.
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
| `enable_vpc_sc` | `false` | Yes | Enforces VPC Service Controls perimeters around the GCP APIs used by this module. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. Auto-discovered when empty. (e.g., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked — recommended for initial rollout. |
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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a new pod reads its secrets, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

If you also requested VPC-SC, the apply log contains a warning when the perimeter is skipped, and the platform's outputs report `vpc_sc_enabled = false` with no perimeter name — the module states what happened rather than what you asked for. Where it is created: `gcloud access-context-manager perimeters list --policy=<policy-id>` and dry-run violations under `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Verified on `App_GKE`, Group 22; not re-run on NocoDB.* Audit logging passed on NocoDB in the 2026-09-10 baseline rotation.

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

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; the wrapper image is rebuilt with Cloud Build and the pods are replaced (RollingUpdate by default; Recreate while NFS is mounted). NocoDB migrates its tables on start — export the database first (Lab 17).

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # db-init, db-export, your own jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Re-run the database setup job** (for example after a `database_password_length` change, Lab
   16): delete the completed `db-init` Job and click **Update** with no changes. Terraform sees the
   Job missing and creates it again; `create-db-and-user.sh` is idempotent.

   ```bash
   kubectl get jobs -n "$NS" | grep db-init
   kubectl delete job "$SERVICE-db-init" -n "$NS"      # use the name shown above
   ```

   *Code only.*

7. **Manage NocoDB users.** Accounts live in NocoDB's database, not in Secret Manager. The super
   admin invites and removes users under **Team & Settings**. If you lose the super admin's
   password and have no SMTP configured for password reset, the only way back is the database
   (restore an earlier backup into a new deployment, Lab 17).

8. **Inspect the database** — the shared instance uses private IP, so check it from the platform
   side rather than connecting from your workstation:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "$APP"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # start script ("Found NocoDB entry point: …"), then NocoDB's log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="nocodb"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → NocoDB - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

3. **Load-balancer view** — once the Gateway is active (Labs 19–21), **Network services → Load balancing** shows request rate, latency and backend health, and Cloud Armor decisions appear in the load balancer's request logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques, plus the failure modes observed when the App_GKE foundation was tested group by group on a live project, and NocoDB's own.

- **The apply succeeded but there is no workload (no namespace, no pods).** The module discovers the cluster and reads its status by impersonating `resource_creator_identity`; if that impersonation is denied, the status read fails. Older versions treated that as "no cluster" and skipped every Kubernetes resource while reporting success. The module now **fails the plan** with *"Cluster '…' was discovered … but its status could not be read"* and the exact `gcloud … --impersonate-service-account` command to reproduce it. Fix the impersonation grant, or (outside the platform) use the caller identity.
- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path returns a literal 200 at the pod (Task 2, step 3).
- **NocoDB fails at start with `ENOENT … /usr/app/data/noco.db`:** NocoDB found no `NC_DB` and fell
  back to SQLite. The start script builds `NC_DB` from `DB_*`; check that `DB_HOST`, `DB_USER`,
  `DB_NAME` and `DB_PASSWORD` are present in the pod and that the image was built from the
  module's Dockerfile (`container_image_source = "custom"`).
- **NocoDB cannot reach the database / sign-in fails:** confirm the `cloud-sql-proxy` sidecar is
  running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-init`
  Job succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the
  NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
- **`Cannot locate NocoDB entry point`:** the upstream image moved its start file. The start
  script tries several known paths, then searches and prints the directory layout; pin
  `application_version` to a tag that worked and report the new path.
- **Attachments are missing after a restart:** files uploaded before the `uploads` mount existed were inside the old pod and are lost (Lab 13). Files uploaded since are in the bucket. If only a saved link fails, it has expired: links are signed and temporary, so open the record again.
- **Shared-view links or invitations point at the wrong host:** check `NC_PUBLIC_URL` in
  `/proc/1/environ` (Task 2, step 3).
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
and namespace, NocoDB's database and user (with every base and row), Secret Manager secrets,
GCS buckets, Kubernetes Jobs, the Gateway and static IPs, the Cloud Armor policy, monitoring
objects, and the deployment's directory on the NFS share if Lab 13 was on. Resources owned by **Services_GCP**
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

### NocoDB-specific notes for Tasks 3–6

- **The database is the deployment.** Users, bases, tables, rows, views and API tokens live in
  NocoDB's PostgreSQL database; export it before upgrades (Lab 17). Attachments are files in the
  `uploads` bucket (Lab 13); the backup job copies them into `files/uploads/` of the backups bucket.
- **First administrator.** Sign in as `admin@example.com` with the password read by
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  NocoDB creates the account at its start, before the site is public. A site that already
  has users is not changed: on an existing site, check the user list for accounts you do not
  know.
- **The generated password does not sign in:** it is the *first* password. The deployment
  never changes an existing account, and the secret does not follow a password you choose in
  NocoDB.
- **Health path.** `/api/v1/health` answers 200 without a login; use it for probes, the Gateway
  health check and uptime checks.
- **The JWT secret signs sessions.** Replacing `secret-<tenant><hash>-nocodb-jwt-secret` signs every
  user out; leave it alone.
- **Tear-down.** Deleting the deployment deletes NocoDB's database and the buckets
  (`force_destroy`). Export first if you want to keep anything.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose and capabilities. Used for documentation and UI display. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Creator SA. IAM bindings. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `network_name` | `""` | Yes | Name of the VPC network to use. Leave empty to auto-discover. Not referenced — setting this variable has no effect on deployment in this application module. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Cluster Selection. Strategy for choosing target cluster. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pods` | `""` | Yes | Maximum number of pods allowed in the namespace. Not referenced. |
| `quota_max_services` | `""` | Yes | Maximum number of Kubernetes Services allowed in the namespace. Not referenced. |
| `quota_max_pvcs` | `""` | Yes | Maximum number of PersistentVolumeClaims allowed in the namespace. Not referenced. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance to use. Not referenced. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Not referenced. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced. |
| `scripts_dir` | `""` | Yes | Path to the directory containing initialisation and utility scripts. Not referenced. |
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
| Lab 4 — Runtime & Scaling | Size and scale NocoDB with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend & Cluster | Isolate the NocoDB namespace with a NetworkPolicy and tune shutdown and rollout timing, while NocoDB still reaches Cloud SQL and the Gateway path still works |
| Lab 7 — StatefulSet / PVC | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | Keep the app available during node upgrades with a PodDisruptionBudget and spread replicas across zones |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | See the default `uploads` bucket mount that keeps attachments, prove an attachment survives a restart, mount the shared NFS share, and see why NFS also provides Redis |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Turn on NocoDB's Redis cache and see how a Redis password changes what is injected |
| Lab 16 — Database Backend | Add PostgreSQL extensions, expose the connection under extra env-var names, and rotate the database password without breaking NocoDB |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see what a restore needs |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the app database |
| Lab 19 — Access & Networking | Read back the Gateway API load balancer NocoDB is published through by default, its `nip.io` certificate and health check, and add your own domain |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of NocoDB with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
