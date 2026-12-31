---
title: "Synapse on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Synapse on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Synapse on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Synapse_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the first
deploy, the image build and the Gateway certificate; each feature lab 15–40 minutes; every lab end
to end about 9–10 hours.

Synapse is the reference homeserver for Matrix, the open protocol for real-time chat: it holds the
accounts, rooms and message history, and Matrix clients such as Element talk to it over the Matrix
client-server API. Synapse itself has no chat UI. The **Synapse on GKE Autopilot** module deploys it
as a Kubernetes Deployment on the shared GKE Autopilot cluster, with its database in Cloud SQL for
PostgreSQL 15 behind a Cloud SQL Auth Proxy sidecar, its data directory `/data` on the shared NFS
server, and a Gateway with a Google-managed certificate on a `nip.io` hostname in front. It is a
thin wrapper. The Synapse-specific pieces come from the shared Synapse application configuration:
a custom image built from `matrixdotorg/synapse` (pinned to `v1.167.1` while `application_version`
is `latest`) whose start-up script generates `homeserver.yaml` and the server's **signing key** in
`/data` on first start, then writes the database, listener (port 8008, client and federation
APIs) and public-URL settings from the platform's variables on every start; the `db-init` job,
which creates the role and a database with the `C` collation Synapse requires, and which
creates the administrator `admin` on a site without any account; and two
generated secrets, the registration shared secret and the admin password. Everything else —
networking, secrets, jobs, backups, security and monitoring — comes from the App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not Matrix itself. It
is many labs in one: everyone deploys and verifies a baseline, then you pick the feature labs you
care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including a
  first sign-in as the generated admin through the Matrix API. Everyone does this.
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

### What a Matrix client needs from this deployment

Synapse is the producer that Element (and any other Matrix client) consumes; in the solutions
catalogue Element is wired from Synapse. A client needs two values:

- **Homeserver URL** — the public address, `$URL` below (`https://<ip-with-dashes>.nip.io`, or your
  own domain after Lab 19). Synapse advertises the same value as its `public_baseurl`, taken from
  the foundation's `GKE_SERVICE_URL`.
- **Server name** — the domain in every user ID (`@admin:<server_name>`). The default is
  **`matrix.local`**. A site with accounts keeps its name. Because `matrix.local` is not a domain anyone
  can resolve, such a homeserver **cannot federate** with the wider Matrix network; it works as a private
  server for clients you point at `$URL`. To choose a real name, set `server_name` **on the first deploy**.

### Lab menu

| Lab | Group | Objective (what you will be able to do) | Time | Adds cost? | External setup |
|---|---|---|---|---|---|
| Task 1 | 1 | Deploy Synapse with defaults, sign in as the generated admin through the Matrix API, and find every resource it created | 40–55 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isolate the Synapse namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the Gateway path working | 25 min | No | None |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | See why Synapse's data directory lives on NFS rather than a per-pod disk, and what moving it to a StatefulSet disk would cost | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rollouts and jobs still fit, and see which quota fields are inert | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why Synapse has no PodDisruptionBudget, and what the topology settings add to the pod | 20 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune the startup and liveness probes (which also drive the Gateway health check), see which probe settings are inert, and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Prove Synapse's signing key survives a pod replacement on the NFS share, and why the mount path must stay `/data` | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See what `enable_redis` injects and that Synapse, as configured here, uses none of it | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Check the `C`-collation database Synapse needs, add env-var aliases, and run a password rotation end to end | 40 min | Small (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see what a database backup leaves out | 25 min | Small (backup bucket) | A dump of your own to restore (optional) |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the app database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read the Gateway the baseline already has, move Synapse's public URL to your own domain, and see what that changes for clients | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Synapse from the RAD platform, sign in as its generated admin through the Matrix API,
  and locate every resource it provisions.
- Give a Matrix client such as Element the two values it needs from this homeserver.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL, NFS,
  Artifact Registry, and shared service accounts this module depends on). You do
  not need to deploy this yourself first — the platform automatically detects
  whether it already exists in the target project and provisions it before this
  module if not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Cloud SQL,
  Secret Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation. A Matrix client (Element web or desktop) is optional.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="synapse"            # application_name (Group 3) — change if you chose another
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
export ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~${PREFIX}-${APP}-superuser-password" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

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

What the defaults give you: one Synapse pod (2 vCPU / 4 GiB) under an HPA that is
fixed at one pod (Lab 4); a Deployment with the `Recreate` update strategy (because NFS
is mounted); the NFS share mounted at `/data`, Synapse's data directory; a Cloud SQL Auth Proxy
sidecar, so Synapse reaches PostgreSQL on `127.0.0.1`; a Gateway with a reserved global IP, a
Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); a PostgreSQL database and user named after the service; the
registration-shared-secret, admin-password and database-password secrets in Secret Manager; a
`gcs-<service>-storage` bucket that nothing mounts, and the foundation's `gcs-<service>-backups`;
and a nightly database-export CronJob. Redis is off.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Synapse (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   Synapse image with Cloud Build, creates the secrets, the namespace, the Kubernetes Secrets
   synced from Secret Manager and the buckets, and runs the one-shot jobs: the foundation's
   `nfs-setup` and `db-create`, then Synapse's `db-init` (a third Synapse job, `create-admin`, does
   nothing). Finally it creates the Deployment, whose
   first start generates the configuration and signing key in `/data` and creates the database
   schema (the startup probe allows about 8 minutes after a 60-second delay), and the Gateway.
   Synapse creates the administrator `admin` before it becomes reachable. A first
   deploy takes roughly **25–45 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites** so
   `NS`, `SERVICE`, `PREFIX`, `DB_SECRET` and `ADMIN_SECRET` are populated, then list what is in
   the namespace and find the public address:

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Synapse Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`. A fresh Gateway can return
   `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the `nip.io`
   certificate typically takes 10–60 minutes to become `ACTIVE`; wait before diagnosing anything.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm Synapse is up through the Gateway. `/health` is the probe path and answers 200 without
   a session; `/_matrix/client/versions` is the first call every Matrix client makes:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"                      # 200
   curl -s "$URL/_matrix/client/versions" | python3 -m json.tool | head -8    # {"versions": ["r0.0.1", ...
   curl -s "$URL/.well-known/matrix/server"; echo                             # Synapse serves its own delegation file
   ```

   The test record measured `/health` and `/_matrix/client/versions` at 200 and the Gateway
   serving 200. `/` answers 302 (Synapse has no home page).

2. Check the configuration Synapse wrote at start. The start script says in the log what it did:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep "\[rad\]"
   # [rad] starting Synapse for matrix.local.
   kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /data/conf.d/00-cloud.yaml   # contains the database password
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /data | tail -1; ls /data'
   # an NFS filesystem; homeserver.yaml, conf.d, matrix.local.signing.key, media_store, ...
   ```

3. Check the probe path at the pod, the way kubelet calls it, without following redirects. The
   Gateway health check needs a literal 200:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
     "import http.client as h; c=h.HTTPConnection('127.0.0.1',8008,timeout=5); c.request('GET','/health'); print(c.getresponse().status)"
   # 200
   ```

4. Sign in through the Matrix API as the administrator that the start script created:

   ```bash
   ADMIN_PW=$(gcloud secrets versions access latest --project="$PROJECT" --secret="$ADMIN_SECRET")
   curl -s -X POST "$URL/_matrix/client/v3/login" -H 'Content-Type: application/json' \
     -d "{\"type\":\"m.login.password\",\"identifier\":{\"type\":\"m.id.user\",\"user\":\"admin\"},\"password\":\"$ADMIN_PW\"}" \
     | python3 -c 'import json,sys; r=json.load(sys.stdin); print(r.get("user_id"), "token" if r.get("access_token") else r)'
   # @admin:matrix.local token
   ```

   The expected answer comes from the Matrix specification; a sign-in was not part of the test
   record. To use a chat UI, open Element (your own Element deployment, or the public
   `app.element.io`), choose to edit the homeserver, enter `$URL`, and sign in as `admin`.

5. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$PREFIX" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Protect `/data`.** The signing key in it is this homeserver's cryptographic identity; a
   new key breaks trust with every client device and remote server that saw the old one. If the key is
   missing on a site with accounts, Synapse does not start instead of making a new one. Lab 13 shows how to prove it is stable.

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
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources. (e.g., &#123; environment = "dev", team = "support" }) |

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
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Synapse"
```

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard named after `application_display_name` (`Synapse Helpdesk …` by default; Lab 3). Google sends a verification email to new notification addresses.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/_matrix/client/versions" >/dev/null; done`) to see request and CPU panels move.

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
| `application_name` | `"synapse"` | **No** | Internal identifier for the application. Must be lowercase. (e.g., 'synapse') |
| `application_display_name` | `"Synapse Helpdesk"` | Yes | Human-readable name for the application. (e.g., 'Synapse Helpdesk') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application. (e.g., 'Synapse helpdesk on GKE Autopilot') |
| `application_version` | `"latest"` | Yes | Synapse version tag. Increment to trigger a new image build. (e.g., '6.4.1') |

**What each setting really does in this module.**

- `application_display_name` names the deployment's monitoring dashboard. Its default,
  `Synapse Helpdesk`, and the description's default are left over from another module — Synapse is
  not a helpdesk — so this lab corrects both.
- `application_version` **does** choose the Synapse release here. It becomes the image tag and the
  `SYNAPSE_VERSION` build argument for `FROM matrixdotorg/synapse:<version>`; the value `latest` is
  translated to the pinned `v1.167.1`. Enter a real Synapse tag, with its `v`, that is not older than the
  release you run (the variable's own example, `6.4.1`, is not a Synapse tag).

#### Step 1 — Configure

```hcl
application_display_name = "Synapse GKE (lab)"                 # shows up in the dashboard title
application_description  = "Matrix Synapse homeserver on GKE Autopilot"
```

#### Step 2 — Apply

**Update**. The dashboard is updated in place; no rollout. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Synapse GKE (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Explore further

- **Version change:** set `application_version` to a Synapse tag newer than `v1.167.1` (check that it
  exists on Docker Hub; never an older one). Take a backup first (Lab 17). Cloud Build runs, the image tag becomes that release
  (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`), and
  `curl -s "$URL/_synapse/admin/v1/server_version"` reports the new release once the pod is back
  (that admin endpoint needs no token). Not run on this module.

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. If the build fails the workload keeps the previous image.
- The baseline uses the **Recreate** strategy (NFS is mounted), so a version rollout has a brief outage while the old pod stops before the new one starts.
- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded in
  every resource name, including the database and the NFS directory that holds the signing key.
- Synapse does not support downgrades of its database schema; take a backup (Lab 17) before an upgrade.

#### Revert

```hcl
application_display_name = "Synapse Helpdesk"
application_description  = "Synapse Open-source Helpdesk on GKE Autopilot"
application_version      = "latest"     # means v1.167.1: skip this if you moved to a newer release
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many pods run and how big they are, choose between horizontal (HPA) and vertical (VPA) autoscaling, and learn which runtime settings are applied only when the workload is created.

**You will:** raise the HPA floor and ceiling and watch a second pod appear · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see the plan refuse VPA with a minimum above 1.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false to provision infrastructure only. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling for automatic CPU/memory request adjustment. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. 'prebuilt' or 'custom'. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. (e.g., 1) |
| `max_instance_count` | `5` | Yes | Kept for existing configurations. The module always runs one instance, because several Synapse servers on one database damage it. |
| `server_name` | `"matrix.local"` | Yes | Matrix server name: the domain in every user ID. Set your own domain before the first deploy; a site with accounts keeps its name. |
| `container_image` | `""` | Yes | Image URI deployed to GKE. Leave blank to use the built or default image. |
| `container_port` | `8008` | Yes | TCP port Synapse listens on inside the container. Synapse serves its client/federation HTTP listener on 8008 (set in the generated homeserver.yaml). The container_port and K8s probes MUST be 8008, or the probes hit a dead port and the pod never becomes Ready even though the app is healthy. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits and requests for the Synapse container. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds for a backend pod response. (e.g., 300) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version for the Kubernetes Service backend. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry. Always true for Synapse (Docker Hub image). |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar for PostgreSQL connections. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Path for the Cloud SQL Auth Proxy Unix socket. (e.g., '/cloudsql') |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |

**Keep Synapse at one pod.** The module always runs one pod, whatever `max_instance_count` says. Every further pod
would be a complete Synapse main process on the same database and the same `/data`. Synapse
scales by adding specialised *worker* processes beside one main process, which this module does
not configure; several main processes against one database is not a configuration Synapse
supports. This lab uses the HPA only to show the
mechanism. `container_resources` is the live size setting (it reaches the pod
through the Synapse configuration); `container_port` must stay `8008`.

#### Step 1 — Configure

```hcl
min_instance_count = 1          # one Synapse main process
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "3000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "6Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Step 2 — Apply

**Update**. The HPA is updated in place with a ceiling of 1. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 1  REPLICAS 1
kubectl get pods -n "$NS" -l app="$APP"                               # one pod, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: the HPA shows `1/1`. The resource columns show the sizes you set (Autopilot can round a size up to one it allows): the pods are replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`); the linked record is older.*

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` with `min_instance_count = 2`. The update fails at plan with *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Then try `min_instance_count = 1` with VPA on: it applies, `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`, and `kubectl get hpa -n "$NS"` shows **No resources found**.
- **Prebuilt image:** `container_image_source = "prebuilt"` would run an image without this module's start-up script, so nothing would write the database or listener settings; keep `custom`.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.

#### Revert

```hcl
min_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

The HPA keeps one pod.

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Static environment variables injected into the Synapse container. (e.g., &#123; NGINX_SERVER_NAME = "_" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager references injected as environment variables. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created or updated. (e.g., 30) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/health"   # sentinel replaced with the service URL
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
# -> 5 / https://<ip-with-dashes>.nip.io/health / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<ip-with-dashes>.nip.io/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting.

Synapse ignores the `LAB_*` variables; they only show the mechanism. Synapse is configured by
`homeserver.yaml` and the `conf.d/00-cloud.yaml` the start-up script writes, not by arbitrary
environment variables. The variables the start-up script does read are `SYNAPSE_SERVER_NAME`
(from `server_name`; a site with accounts keeps its name), `SYNAPSE_NEW_SIGNING_KEY`, `SYNAPSE_REPORT_STATS`, `SYNAPSE_PORT` and
`SYNAPSE_DATA_DIR`; a value you set in `environment_variables` replaces the Synapse
configuration's own value for the same name. Do not change `SYNAPSE_DATA_DIR` or `SYNAPSE_PORT`.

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

> **Objective:** isolate the Synapse namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the Gateway path working.

**You will:** enable network segmentation; prove Synapse still reaches Cloud SQL and the Gateway path still works; tune grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh — both optional and not required for this lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) for the application. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. |
| `workload_type` | `null` | **No** | Kubernetes workload type. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after sending SIGTERM before forcibly terminating the container. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Creates Kubernetes NetworkPolicy resources to restrict traffic between pods. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster. Leave empty to auto-discover. |
| `namespace_name` | `""` | **No** | Kubernetes namespace for the application. Leave empty to auto-generate. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | Session affinity mode for the Kubernetes Service. |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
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

Creates one NetworkPolicy; the pod template changes (grace period), so Synapse restarts. 5–10 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Synapse still answers through the Gateway and still reads its database
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"                           # 200
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/_matrix/client/versions"          # 200
kubectl logs -n "$NS" "$WL" -c "$APP" --since=10m | grep -i -E "OperationalError|could not connect"   # nothing
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges, DNS, the Cloud SQL instance's private IP, the NFS server and Redis.

#### Explore further

- Start a throwaway pod in another namespace and try to reach Synapse directly — it should time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/health`.
- Federation: a NetworkPolicy also limits Synapse's **outbound** traffic. With `matrix.local` this
  homeserver does not federate anyway; a deployment with a real server name would need egress to
  other homeservers on port 443 and 8448, which was not tested.
- Read the egress rules and note the Cloud SQL rule targets the instance's real private IP.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy = "RollingUpdate"` briefly runs two Synapse pods on the same `/data` and database during an update. The inferred `Recreate` avoids exactly that; override it only if you accept the overlap. Check the result with `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 60`, `deployment_timeout = 1800`.

The `deployment_strategy` description says the variable is not referenced; it is forwarded and takes effect.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Give each replica its own persistent block disk by switching the workload to a StatefulSet, and prove the data survives a pod replacement.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD PVC · add a headless Service · write a marker file, delete the pod, and read the marker back from the replacement.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk per replica (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Enables PVC templates in the StatefulSet spec. Defaults to the module's built-in logic when null. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each StatefulSet PVC. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Path inside the pod where the per-pod PVC is mounted. (e.g., '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | StorageClass for the StatefulSet PVCs. (e.g., 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service for stable DNS entries. Defaults to the module's built-in logic when null. |
| `stateful_pod_management_policy` | `null` | Yes | Controls pod creation order in the StatefulSet. Defaults to 'OrderedReady' when null. |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Defaults to the module's built-in logic when null. |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave unset. |

**Why Synapse's data is on NFS, not here.** `/data` holds `homeserver.yaml`, the signing key and the
media store, and the baseline puts it on the NFS share. A per-pod disk is `ReadWriteOnce`: every
replica would get its own, empty `/data` and therefore its own signing key, which is worse than
losing one. The module's `stateful_pvc_mount_path` default is also `/data`, so turning the disk on
while NFS is mounted there fails the plan (*"A container cannot mount two volumes at one path."*).
Moving `/data` to a disk means turning NFS off, and the new disk starts **empty**. The database has an
account and the signing key is missing, so the start script stops the site unless
`SYNAPSE_NEW_SIGNING_KEY = "true"` is set. With it, Synapse gets a new configuration and signing key,
its uploaded media is left behind on the share, and every client that knew the old key must re-verify. Do this lab only on a deployment whose
Matrix identity you can throw away, and keep `max_instance_count = 1`. Synapse runs as root in
this image (the start-up script replaces the upstream one that would drop to uid 991), so
`stateful_fs_group` is not needed. This combination was not tested on this module; the
StatefulSet mechanism is the one verified on `App_GKE`.

#### Step 1 — Configure

```hcl
enable_nfs                     = false           # Group 13: NFS and the disk cannot both own /data
environment_variables          = { SYNAPSE_NEW_SIGNING_KEY = "true" }   # Group 5: allow a new key on the empty disk
max_instance_count             = 1               # Group 4: one disk, one signing key
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"         # SYNAPSE_DATA_DIR
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 0               # Synapse runs as root here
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data      # a real block device, no longer NFS
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep "new signing key"   # the new, empty disk got a NEW key

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /data/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /data/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"   # still serving: 200
```

#### Explore further

- Leave `enable_nfs = true` and apply the rest: the plan fails — *"A container cannot mount two volumes at one path."* That guard is what stops a disk silently shadowing the share.
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- Raising `max_instance_count` adds no pod: the module always runs one. A second pod would get its **own** PVC, and with it its own configuration and signing key.

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- Changing `stateful_pvc_storage_class` later affects only new PVCs; existing disks keep their class with no plan diff.
- The default class is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on lab projects; scaling to zero **keeps** PVCs.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a provider bug). The change has usually landed: run **Update** again unchanged; it completes.

#### Revert

```hcl
enable_nfs                     = true       # back to the share at /data
environment_variables          = {}         # remove SYNAPSE_NEW_SIGNING_KEY
max_instance_count             = 5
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

The StatefulSet is replaced by a Deployment on the NFS share again (`export WL="deploy/$SERVICE"`); the share still holds the original configuration and signing key, so Synapse returns to its earlier identity — clients that signed in during the lab must sign in again. **PVCs are not deleted with the StatefulSet** — remove them to stop paying: `kubectl delete pvc -n "$NS" -l app="$APP"` (or `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, sized so normal rollouts still fit.

**You will:** create a ResourceQuota with headroom · read live usage against it · see the plan reject a bare-integer memory value.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed across all pods in the namespace. |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed across all pods in the namespace. |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods (must use binary suffix e.g. '4Gi'). |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods (must use binary suffix e.g. '8Gi'). |

**Four fields only.** The CPU and memory quotas are forwarded; `quota_max_pods`,
`quota_max_services` and `quota_max_pvcs` are platform-wiring variables on this module that the
wrapper does not forward, so the quota never carries those counts. Size the quota for one Synapse
pod (2 vCPU / 4 GiB plus the proxy sidecar) **and** the jobs that run beside it: `db-init`
on a deploy, the nightly export, and — because the strategy is `Recreate` — no
surge pod.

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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory (no pod/service/PVC counts)
```

Expected: `Used` shows the running pod(s) — app plus proxy sidecar — well under `Hard`.

#### Explore further

- Set `quota_memory_requests = "8"`: the plan fails on variable validation before anything changes.
- Squeeze the quota to just above current usage and trigger the backup CronJob by hand (Lab 17): the Job's pod is refused (`kubectl get events -n "$NS" | grep -i quota` shows `exceeded quota`). The `Recreate` strategy means a rollout has no surge pod, but jobs still need room.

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

**You will:** see that Synapse stays at one pod and gets no PDB · add topology spread constraints and see them on the pod spec · learn which PDB values block drains forever.
**Time:** 20 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit simultaneous pod unavailability. |
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds TopologySpreadConstraints to distribute pods evenly across zones. |
| `topology_spread_strict` | `false` | Yes | When true, uses 'DoNotSchedule' whenUnsatisfiable. |

**Synapse always runs one pod** (Lab 4), whatever `min_instance_count` and `max_instance_count` say, and
the foundation makes no PodDisruptionBudget for a single pod: it would block every node drain. So
`enable_pod_disruption_budget` and `pdb_min_available` change nothing here, and a node drain restarts
Synapse. The topology settings do reach the pod, but with one pod there is nothing to spread. The
mechanism is the foundation's and is proven on `App_GKE`.

#### Step 1 — Configure

```hcl
min_instance_count           = 2      # Group 4: ignored, Synapse stays at one pod
max_instance_count           = 5      # ignored too
enable_pod_disruption_budget = true   # no PDB is made for a single pod
pdb_min_available            = "1"
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Step 2 — Apply

**Update**. The pod template gains the spread constraints, so the pod is recreated. ~5–10 minutes. On a StatefulSet (if you kept Lab 7) you may see the provider's "Missing Resource Identity" error — re-run **Update**.

#### Step 3 — Verify

The topology constraints were *verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pdb -n "$NS"                                   # no PDB for Synapse
kubectl get pods -n "$NS" -l app="$APP" -o wide            # one pod
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Explore further

- On a module that runs several pods, `pdb_min_available = "50%"` with one running replica allows `0` disruptions: 50% of one rounds up to one, so that pod can never be evicted voluntarily.
- Set `pdb_min_available = "5"` with `max_instance_count = 5`: the plan fails — a PDB requiring every replica would block node drains permanently.

#### Watch out for

- A PDB whose minimum equals the replica count blocks every drain and GKE upgrade. Keep a margin.
- `pdb_min_available = "1"` on a single replica allows zero disruptions; that is why the foundation skips the PDB for an app that runs one pod.

#### Revert

```hcl
min_instance_count     = 1
max_instance_count     = 5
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
| `health_check_config` | see `variables.tf` | Yes | Liveness probe configuration. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe configuration. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Kubernetes startup probe configuration for Synapse. |
| `liveness_probe` | see `variables.tf` | Yes | Probes /health, NOT the root. Synapse 302-redirects the root path; kubelet counts a 3xx as passing so the pod goes Ready, but App_GKE derives the Gateway HealthCheckPolicy from THIS variable and the GCP Backend Service health check requires a literal 200 -- the backend stayed UNHEALTHY and the Gateway served 503 on a healthy app. Measured via port-forward: root 302, /health 200, /_matrix/client/versions 200. NOTE this module wires health_check_config into app_gke (where App_GKE overwrites it) and liveness_probe into the Common module, so liveness_probe is the live knob here. Kubernetes liveness probe configuration for Synapse. |

**Which probe settings are live.** On this module the pod's probes, and the Gateway health check
that mirrors them, come from `liveness_probe` and `startup_probe` (both on `/health`) through the
Synapse configuration, which also sets a readiness probe on `/health`. `startup_probe_config` and
`health_check_config` are **not used**, whatever their descriptions say; editing them applies green
and changes nothing. Keep the path on `/health`: it answers a literal 200 without a session, while
`/` answers 302 and would fail the Gateway health check. The startup probe allows a long first
start (60 s delay, then 30 checks 15 s apart) because the first start creates the schema.

#### Step 1 — Configure

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"
  initial_delay_seconds = 60
  timeout_seconds       = 10
  period_seconds        = 15
  failure_threshold     = 40      # up to ~10 min after the delay for a slow first start
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"    # must return a literal 200
  initial_delay_seconds = 60
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/_matrix/client/versions"   # public, 200, proves the client API answers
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
# liveness:  initialDelaySeconds 60, timeoutSeconds 6,  periodSeconds 20, failureThreshold 5
# readiness: the Synapse configuration's own /health probe (unchanged)
# startup:   initialDelaySeconds 60, timeoutSeconds 10, periodSeconds 15, failureThreshold 40

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <ip-with-dashes>.nip.io   /_matrix/client/versions   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.

#### Explore further

- Set `health_check_config = { enabled = true, path = "/nope" }` and apply: the pod's probes and
  the `HealthCheckPolicy` stay on `/health` (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}'`).
- Break `liveness_probe` on purpose (`path = "/nope"`): the app returns 404, kubelet restarts the container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts climbing. Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check (which needs a literal 200) once you reach Lab 19.

#### Revert

```hcl
startup_probe       = { enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 15, failure_threshold = 30 }
liveness_probe      = { enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs next to the module's own · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs to run before the application starts. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services deployed alongside Synapse. Removing an entry that has a persistent_volume deletes that disk with its data. |

**What the module runs by default.** Two init jobs from the Synapse configuration: `db-init`
(image `postgres:17-alpine`, script `db-init.sh`, up to 3 retries) creates or updates the role and
creates the database with `C` collation, owned by it. `create-admin` does nothing: Synapse creates its
administrator when it starts. Both always run; `initialization_jobs` adds your jobs to them. Each job's Cloud SQL proxy runs as a native
sidecar that stops when the job's container exits, so the jobs reach `Complete`.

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
# 200 b'<!DOCTYPE html>...'
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- A job of yours named `db-init` **replaces** the built-in one, so use other names.
- When `db-init.sh` finds a database without `C` collation, it recreates it only if it has no tables. One
  that holds data (after a restore) is copied into a database with `C`, and the original is kept
  under another name; if the copy is not possible, the job fails and deletes nothing.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Synapse *workers* are not something `additional_services` can add on its own: they need shared
  configuration and Redis replication that this module does not write.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []      # the module's own jobs stay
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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automatic deployment from GitHub. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced Trigger Config — branches, files, etc. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Cloud Deploy pipeline. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Cloud Deploy promotion pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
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
enable_binary_authorization = false
```

---

### Lab 13 — NFS Storage (Group 13)

> **Objective:** Mount the shared NFS share where the app writes, prove files survive a pod replacement, and recognise that the NFS VM also provides Redis.

**You will:** rename the volume · prove the signing key is the same after a pod replacement · find the NFS VM.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) for Synapse attachment storage. |
| `nfs_mount_path` | `"/data"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/opt/synapse/storage')  SET TO /data, matching SYNAPSE_DATA_DIR. The previous default /opt/synapse/storage was referenced by NOTHING else in the module, so the NFS share was mounted and billed while Synapse wrote to /data on the EPHEMERAL OVERLAY. Proven live: the signing key sha256 CHANGED across a pod replacement (7b80d434... -> 97db7cf8...) and the entrypoint logged 'Generating Synapse base config + signing key...', which is precisely what its own comment says must never happen -- 'the key MUST be stable forever', because regenerating it breaks federation and device trust while the Postgres rows referencing them survive. media_store was lost the same way. NFS rather than the PVC is the right mechanism here because max_instance_count is 5 and a block PVC is ReadWriteOnce: each replica would get its OWN signing key, which is worse than losing one. NFS is ReadWriteMany and shared. This also makes nfs_mount_path equal stateful_pvc_mount_path, so enabling both now fails the plan via App_GKE's precondition instead of silently handing over an unused volume. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**This share is load-bearing.** `nfs_mount_path = "/data"` is Synapse's data directory
(`SYNAPSE_DATA_DIR`): `homeserver.yaml`, the signing key and `media_store` live there. Do **not**
move the mount: any other path leaves `/data` on the pod's temporary disk, and Synapse then
stops at the next start, because its database has accounts and the signing key is missing. This
lab therefore renames only the volume and proves persistence the way that test did, by comparing
the signing key's hash across a pod replacement (the same hash proves it is the same key).
Redis is off, so nothing else uses the NFS VM here.
`nfs_instance_name` and `nfs_instance_base_name` pick the NFS server; leave both at their
defaults on a `Services_GCP` foundation. `job_active_deadline_seconds` is declared but not
forwarded by this module.

#### Step 1 — Configure

```hcl
enable_nfs                  = true
nfs_mount_path              = "/data"              # SYNAPSE_DATA_DIR — never move it
nfs_volume_name             = "lab-nfs-vol"
```

#### Step 2 — Apply

**Update**. The pod template changes and the pod is recreated (Recreate strategy). ~5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /data   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /data              # an NFS filesystem (server:/share/<SERVICE>)

# The signing key must be IDENTICAL across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sha256sum /data/matrix.local.signing.key
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
kubectl exec -n "$NS" "$WL" -c "$APP" -- sha256sum /data/matrix.local.signing.key   # same hash
kubectl logs -n "$NS" "$WL" -c "$APP" | grep -c "writing the configuration"   # 0

kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=[$REDIS_HOST]'   # REDIS empty: Redis is off
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Explore further

- Look at what is on the share: `kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -la /data /data/media_store`.
- Do **not** try `enable_nfs = false` on a deployment you keep: `/data` would move to the pod's temporary disk and Synapse would not start without its signing key.

#### Watch out for

- Mount the share where the app **actually writes** — for Synapse, `/data`. A mount at the wrong path gives you a healthy, empty share while the data stays on the pod's ephemeral disk — only a write–restart–read proves it.
- Lock-based stores (SQLite, LevelDB, bbolt, LMDB) misbehave on NFS; use a per-pod disk (Lab 7) for those.

#### Revert

```hcl
nfs_mount_path              = "/data"
nfs_volume_name             = "nfs-data-volume"
```

Renaming the volume back recreates the pod on the same share; the signing key is unchanged. The share (`/share/<SERVICE>`) is removed when the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | see `variables.tf` | **No** | Cloud Storage bucket configurations. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse volumes mounted via CSI into the container. |
| `manage_storage_kms_iam` | `false` | **No** | When true, enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption on the Artifact Registry repository. |
| `max_images_to_retain` | `7` | Yes | Maximum container images to keep in Artifact Registry. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which images are eligible for deletion from Artifact Registry. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

**Synapse does not use a bucket here.** The Synapse configuration asks the foundation for a
`storage` bucket (`gs://gcs-<SERVICE>-storage`, public access prevented) but mounts nothing;
Synapse's media store is in `/data` on NFS. Do not mount a bucket over `/data` or
`/data/media_store`: object storage is not a filesystem Synapse's data directory should sit on. The
lab adds its own `assets` bucket at a separate path to show the mechanism. Synapse runs as root in
this image, so the mount needs no `uid`/`gid` options to be writable; the lab keeps them at `0`.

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
  # mount_options REPLACES the defaults, so restate them; Synapse runs as root here
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=0", "gid=0", "file-mode=0664", "dir-mode=0775"]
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

The write must reach the **bucket**, not just succeed in the container — the last command proves it.

#### Explore further

- Remove the `uid`/`gid`/mode options and write again. A root process can still write; a non-root app would typically get `Permission denied`, because the GKE Fuse driver does not default to a writable owner for non-root users.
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

### Lab 15 — Redis Cache (Group 15)

> **Objective:** Point the app at a Redis server and understand exactly which variables the module injects, with and without a password.

**You will:** change the Redis port · set `redis_auth` and see `REDIS_URL` disappear and `REDIS_AUTH` appear as a secret.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (Synapse does not use Redis here, so this lab inspects the injected configuration).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis. Synapse uses a Postgres-backed queue and cache (empty VALKEY_URL), so leave false unless externalizing to Redis. |
| `redis_host` | `""` | Yes | Hostname or IP of the Redis server. Leave blank to use the NFS server IP. |
| `redis_port` | `"6379"` | Yes | TCP port for the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if not required. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**Synapse ignores these variables.** The start-up script writes no Redis settings, and a single
Synapse process does not need Redis; Synapse uses Redis only to connect worker processes, which
this module does not run. Turning `enable_redis` on injects `REDIS_HOST`, `REDIS_PORT` and
`REDIS_URL` into the pod and changes nothing in Synapse. (The `enable_redis` description's mention
of `VALKEY_URL` refers to another product.) Because Synapse writes nothing to Redis, the
tenant-shared Redis caution that applies to other modules does not apply here.

#### Step 1 — Configure

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Step 2 — Apply

**Update**. The explicit-secrets Secret is updated and the pod rolls. ~5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Compare with the baseline, where Redis is off and no `REDIS_*` variable is set. `curl -s "$URL/health"` is unaffected throughout.

#### Explore further

- Set `enable_redis = false`: all `REDIS_*` variables disappear. This is the right setting for Synapse.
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

> **Objective:** check the PostgreSQL database Synapse requires, expose its connection under extra env-var names, and rotate its password without breaking Synapse.

**You will:** read the database's collation · add `LAB_DB_*` aliases · enable automatic rotation
and run one rotation end to end.
**Time:** 40 min · **Cost:** small (a Cloud Run job and Eventarc trigger for rotation) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine. Synapse requires PostgreSQL 15+. (e.g., 'POSTGRES_15') |
| `application_database_name` | `"synapse"` | Yes | PostgreSQL database name for Synapse. (e.g., 'synapse') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"synapse"` | Yes | PostgreSQL user for Synapse. (e.g., 'synapse') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Valid range: 16-64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions after provisioning. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install. |
| `enable_mysql_plugins` | `false` | Yes | Enables MySQL plugins. Not used by Synapse (PostgreSQL only). |
| `mysql_plugins` | `[]` | Yes | MySQL plugins. Not used by Synapse. |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of the database user password. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting GKE pods. (e.g., 90) |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |

**What is live here.** `database_type` must stay `POSTGRES_15`. Synapse refuses a database whose
collation is not `C`, which is why `db-init` creates its own database rather than using the one
the foundation's `db-create` makes. `application_database_name` / `application_database_user` are
inert — the database and user are named after the service. Synapse needs no PostgreSQL
extensions, and the MySQL settings do not apply.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LAB_DB_HOST_ALIAS"
db_port_env_var_name           = "LAB_DB_PORT_ALIAS"
db_user_env_var_name           = "LAB_DB_USER_ALIAS"
db_password_env_var_name       = "LAB_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "LAB_DB_NAME_ALIAS"
```

#### Step 2 — Apply

Creates the rotation job `<service>-pw-rotator`, the Eventarc trigger `<service>-pw-rot-trigger`,
and restarts Synapse with the alias env vars. 8–15 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The database db-init made, with C collation (read from the db-init job's log)
kubectl logs -n "$NS" job/"$SERVICE"-db-init --all-containers | grep -E "C collation|Synapse database ready"
# Aliases equal the standard variables
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST_ALIAS $DB_NAME=$LAB_DB_NAME_ALIAS $DB_USER=$LAB_DB_USER_ALIAS"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Now run one rotation end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The job waited until the Kubernetes Secret had the new password; compare fingerprints, not values
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# The rotation job has already restarted Synapse on the new password; check that it reconnects
kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/_matrix/client/versions"            # 200
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i -E "password authentication|OperationalError"   # nothing
```

Synapse's start-up script rewrites the database password in `/data/conf.d/00-cloud.yaml` from
`DB_PASSWORD` on every start, so after the restart Synapse connects with the rotated password.
Signing in (Task 2, step 4) reads the database as well.

#### Explore further

- See the database address Synapse uses (this file also holds the password):
  `kubectl exec -n "$NS" "$WL" -c "$APP" -- grep -E '"(host|sslmode)"' /data/conf.d/00-cloud.yaml` shows `127.0.0.1` and `disable`.
- Set `application_database_name = "labdb"` and apply: `kubectl exec … printenv DB_NAME` is unchanged.

#### Watch out for

- **The rotation job restarts the app.** It waits until the Kubernetes Secret has the new password and then
  restarts the pods (`App restarted on the new password` in the job's log). Until that restart, new
  database connections can fail. If the log says that the restart did not finish, run
  `kubectl rollout restart "$WL" -n "$NS"`.
- **Do not change `database_password_length` on a running deployment.** It writes a new password to
  Secret Manager while the database keeps the old one, and the old secret version is destroyed —
  database connections fail until the database setup job is re-run. Rotation (above) is the
  supported way to change the password.
- `database_type = "NONE"` would also require `enable_cloudsql_volume = false` (a plan-time rule),
  and Synapse cannot run without PostgreSQL.
- The database password also sits in plain text in `/data/conf.d/00-cloud.yaml` on the NFS share,
  rewritten at each start.

#### Revert

`enable_auto_password_rotation = false` (the job and trigger are deleted; the current password
stays valid) and all five `db_*_env_var_name` back to `""`.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the database export, take a backup on demand, and understand what a database backup leaves out.

**You will:** move the backup CronJob schedule and retention · run an export now and find the
file in the backup bucket · see which file a restore reads.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none; a restore needs a dump of your own in the backups bucket.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated database backups. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"sql"` | Yes | Backup file format. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**There is no sample dump for Synapse, and the dump is not the whole homeserver.** `backup_file`
names a file inside `gs://gcs-<SERVICE>-backups/`, and nothing stages one. The export holds the
database (accounts, rooms, events); the signing key, `homeserver.yaml` and uploaded media are in
`/data` on the NFS share and are not in it. The restore was not run on this module.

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

- Download the export you just made (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) and look inside — it is the dump you would restore with `backup_file = "<file>"`.
- Copy the signing key yourself, from the same moment as the export:
  `kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /data/matrix.local.signing.key > signing.key` — keep it
  as secret as a password.
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- A database restored without its matching signing key gives a homeserver whose stored events were
  signed by a key it no longer has.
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
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing custom SQL scripts. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix for SQL scripts in the GCS bucket. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as the root database user. |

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
- Use your own tables, not Synapse's: Synapse owns its schema and applies its own migrations at start.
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

> **Objective:** Understand the Gateway the baseline already runs, move Synapse's public URL to your own domain, and know what that changes for Matrix clients.

**You will:** read the Gateway, certificate and health check · (optionally) add your own domain and
watch `public_baseurl` follow it · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** the baseline already pays for a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none to read; a domain and the ability to create a DNS `A` record to move it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress for custom domain routing. |
| `application_domains` | `[]` | **No** | Custom domain names for the Ingress. |
| `reserve_static_ip` | `true` | Yes | Provisions a global static external IP for the load balancer. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to auto-generate. |

**The baseline already has this.** `enable_custom_domain = true` with no `application_domains`
gives a Gateway on a reserved global IP with a certificate for `<ip-with-dashes>.nip.io`, and the
foundation's `GKE_SERVICE_URL` — which Synapse's start-up script writes as `public_baseurl` — is
that URL. With a domain in `application_domains`, `GKE_SERVICE_URL` becomes `https://<domain>` and
Synapse advertises it after the next start. The **server name** does not change: it stays
`matrix.local` (Overview), so user IDs keep their form. Clients configured with the old URL must
be pointed at the new one. `network_tags` changes nothing: the value is computed but never applied
to anything.

#### Step 1 — Configure (own domain only)

```hcl
enable_custom_domain = true
application_domains  = ["matrix.<your-domain>"]
reserve_static_ip    = true
```

After the apply, create an `A` record for `matrix.<your-domain>` pointing at the Gateway IP.

#### Step 2 — Apply

**Update**. A certificate for your domain is added to the certificate map and the pod is recreated with the new `GKE_SERVICE_URL`. ~10 minutes, then up to an hour for the certificate.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://matrix.<your-domain>/_matrix/client/versions"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'       # https://matrix.<your-domain>
kubectl exec -n "$NS" "$WL" -c "$APP" -- grep public_baseurl /data/conf.d/00-cloud.yaml   # the same value
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- With the Gateway active, add `uptime_check_config = { enabled = true, path = "/_matrix/client/versions" }` (Lab 10).
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate, and a new `public_baseurl` that every client must be re-pointed to. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (NFS still mounted at `/data`).

#### Watch out for

- Switching the Gateway off (`enable_custom_domain = false`) gives Synapse a regional L4 address over plain HTTP, and `public_baseurl` follows it; clients would then send passwords and tokens unencrypted. Switching it on or off changes the public address — re-point clients.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

`public_baseurl` returns to the `nip.io` URL after the pod restarts. Remove any DNS record you created.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy for Google identity authentication. |
| `iap_authorized_users` | `[]` | Yes | Users granted access through IAP. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP backend service. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. Required when enable_iap is true. |
| `iap_support_email` | `""` | Yes | Support email displayed on the OAuth consent screen for IAP. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

**IAP and Matrix clients do not mix.** Matrix clients (Element, mobile apps) call the API with
their own access tokens and cannot complete a Google sign-in redirect, so with IAP on they can no
longer reach the homeserver; only a browser session that has passed IAP can. Treat this lab as a
demonstration of the mechanism, not a way to protect a homeserver people chat on.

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

Open `https://$HOST/_matrix/client/versions` in a browser signed in as an authorised user: after the Google sign-in you see the JSON version list. A user not on the list sees an IAP access-denied page.

#### Explore further

- Try signing in from Element with `$URL` as the homeserver while IAP is on: the client cannot get past the Google redirect.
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

`curl` to `https://$HOST/_matrix/client/versions` returns 200 again. Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor on the baseline's Gateway · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. |
| `admin_ip_ranges` | `[]` | Yes | IP CIDR ranges allowed for administrative access. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the GKE Ingress backend. |

#### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). The policy is created and attached to the baseline's Gateway backend. ~10 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/health?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/health?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. A remaining external L4 IP on the Service (Lab 19 *Explore further*) is not protected.
- The WAF inspects every Matrix API call, including message bodies sent by clients; a message that
  contains text resembling SQL or script can be refused with 403. Matrix clients also poll
  `/sync` continuously, so check the rate-based rule against real client traffic before relying on it.
- A CDN setting you add out-of-band is managed by GKE's Gateway controller, which may reset it when it reconciles the backend — re-check `enableCDN` after later updates.

#### Revert

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

The policy is detached and deleted; the baseline's Gateway stays (Lab 19's `enable_custom_domain = true` keeps it).

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** Turn on detailed Cloud Audit Logs for the project, and understand how the module builds — or honestly declines to build — a VPC Service Controls perimeter.

**You will:** enable data-access audit logs and read them back · request a VPC-SC perimeter in dry-run and read the module's own report of whether it was created.
**Time:** 15 min · **Cost:** increased Cloud Logging volume · **Prerequisites / external setup:** **[External setup required for VPC-SC]** the project must belong to an **organisation**, the deployer needs Access Context Manager admin at organisation scope, `admin_ip_ranges` must be non-empty, and a folder-nested project needs `organization_id`. In a RAD-managed project the VPC-SC fields are hidden. Audit logging needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enforces VPC Service Controls perimeters. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for VPC-SC access level. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for VPC-SC Access Context Manager policy. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all GCP services. |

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

curl -s "$URL/health" >/dev/null     # generate traffic; secret reads appear on the next pod start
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

2. **Scale.** Synapse always runs one pod, whatever `min_instance_count` and `max_instance_count` say (Lab 4), and a manual `kubectl scale` is overridden by the HPA or the next apply. `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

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
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo DB=$DB_NAME@$DB_HOST'
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # the start script's [rad] lines and the homeserver log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="synapse"` (the `application_name`) for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → the dashboard named after `application_display_name`**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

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
- **Synapse never becomes ready, with database errors in its log:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation whose restart did not finish, restart the pods (Lab 16).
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

### Synapse-specific notes

- **Day 2 — one pod.** Synapse always runs one pod (Lab 4); `max_instance_count` does not change that.
- **Day 2 — upgrades.** Change `application_version` to a real Synapse tag (Lab 3); Synapse
  migrates its schema at start and cannot be downgraded. Take a database export (Lab 17) and copy
  the signing key first.
- **Day 2 — users.** Open registration is off (Synapse's default); create further users with the
  admin API or `register_new_matrix_user` and the shared secret.
- **Day 2 — Element and other clients.** Give them `$URL` as the homeserver URL; the server name is
  `matrix.local` (Overview).
- **Troubleshoot — clients report the server's key changed, or devices need re-verification.** The
  signing key changed (possible only when `SYNAPSE_NEW_SIGNING_KEY` was set): check that `/data` is the NFS share and that no `writing the configuration`
  line appears in a restart's log (Lab 13).
- **Troubleshoot — no admin user.** the start script creates `admin` only on a
  site without any account: `kubectl logs -n "$NS" "$WL" -c "$APP" | grep "\[rad\]"`.
- **Troubleshoot — Synapse refuses to start with a database locale or collation error.** The
  database was not created by `db-init` with `C` collation; re-run `db-init` (Task 3, step 6, with
  the job name changed) and read its log — it recreates an empty database and copies one that holds data.
- **Troubleshoot — Gateway 503 behind a ready pod.** Check `/health` answers a literal 200 at the
  pod (Task 2, step 3) and that the `HealthCheckPolicy` names it (Lab 10).
- **Tear down.** Deleting the deployment deletes the database and the NFS directory with the
  signing key and media. A new deployment is a new homeserver identity.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. |
| `module_documentation` | see `variables.tf` | **No** | URL to the module documentation. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Specify the module services. |
| `credit_cost` | `175` | **No** | Number of platform credits consumed when this module is deployed. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile/Context for custom builds. Not referenced — controlled by the Common module. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used to create resources. |
| `impersonation_service_account` | `""` | Yes | Service account to impersonate when calling GCP APIs from shell scripts. |
| `network_name` | `""` | Yes | Name of the VPC network. Leave empty to auto-discover. Not referenced in this module. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target cluster. Not referenced in this module. |
| `quota_max_pods` | `""` | Yes | Maximum pods allowed in the namespace. Not referenced in this module. |
| `quota_max_services` | `""` | Yes | Maximum Kubernetes Services in the namespace. Not referenced in this module. |
| `quota_max_pvcs` | `""` | Yes | Maximum PVCs in the namespace. Not referenced in this module. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance. Leave empty to auto-discover. Not referenced in this module. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced in this module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR for the inline GKE subnet. Not referenced in this module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for Binary Authorization. Not referenced in this module. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets. Not referenced in this module. |
| `scripts_dir` | `""` | Yes | Path to the scripts directory. Derived from module.synapse_app.path and forwarded to the foundation module. |
| `elasticsearch_url` | `""` | Yes | Elasticsearch HTTP endpoint for Synapse full-text search. Set to the elasticsearch_endpoint output from Elasticsearch_GKE (e.g., 'http://10.0.0.20:9200'). Leave empty to disable Elasticsearch. |
| `elasticsearch_username` | `""` | Yes | Username for Elasticsearch authentication. Leave empty when xpack.security.enabled is false. |
| `ingress_settings` | `"all"` | Yes | Ingress settings. Not referenced — GKE ingress is handled by enable_custom_domain. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | VPC egress setting. Not referenced in GKE modules. |
| `display_name` | `"Synapse Helpdesk"` | Yes | Human-readable display name. Not referenced in this GKE module. |
| `description` | see `variables.tf` | Yes | Application description. Not referenced in this GKE module. |
| `elasticsearch_password_secret` | `""` | Yes | Secret Manager secret ID holding the Elasticsearch password (output as elasticsearch_password_secret_id by the Elasticsearch module). When set, injected as ELASTICSEARCH_PASSWORD and the foundation grants the workload SA secretAccessor. Leave empty for an unauthenticated cluster. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Tag of the proxy sidecar image (mirrored into Artifact Registry). |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only one stage is served by the Gateway at a time. Default 'dev' is the stage Terraform always provisions on first apply. Ignored when enable_cloud_deploy is false. (e.g., 'dev', 'staging', 'prod') |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Inline cluster pod range override. Inline only. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Inline cluster service range override. Inline only; the three overrides must be set together (plan-time check). |
| `service_port` | `80` | Yes | Port exposed on the Kubernetes Service (the port clients connect to). Defaults to 80 for standard HTTP applications. Set to match the application's native port when clients must connect on that specific port. |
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
| Lab 6 — GKE Backend & Cluster | Isolate the Synapse namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the Gateway path working |
| Lab 7 — StatefulSet / PVC | See why Synapse's data directory lives on NFS rather than a per-pod disk, and what moving it to a StatefulSet disk would cost |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rollouts and jobs still fit, and see which quota fields are inert |
| Lab 9 — Reliability | See why Synapse has no PodDisruptionBudget, and what the topology settings add to the pod |
| Lab 10 — Observability | Tune the startup and liveness probes (which also drive the Gateway health check), see which probe settings are inert, and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Prove Synapse's signing key survives a pod replacement on the NFS share, and why the mount path must stay `/data` |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK |
| Lab 15 — Redis Cache | See what `enable_redis` injects and that Synapse, as configured here, uses none of it |
| Lab 16 — Database Backend | Check the `C`-collation database Synapse needs, add env-var aliases, and run a password rotation end to end |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see what a database backup leaves out |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the app database |
| Lab 19 — Access & Networking | Read the Gateway the baseline already has, move Synapse's public URL to your own domain, and see what that changes for clients |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
