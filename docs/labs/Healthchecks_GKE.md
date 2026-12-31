---
title: "Healthchecks on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Healthchecks on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Healthchecks on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Healthchecks_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the first
deploy and the `nip.io` certificate; each feature lab 15–40 minutes; every lab end to end about
9–10 hours.

Healthchecks is an open-source cron-job and heartbeat monitor: each check gets a unique ping URL,
your jobs call that URL when they run, and Healthchecks alerts you when a ping is late. The
**Healthchecks on GKE Autopilot** module runs it as a Kubernetes Deployment on the shared GKE
Autopilot cluster, listening on port 8000 (uWSGI), with a Cloud SQL Auth Proxy sidecar to Cloud
SQL for PostgreSQL 15 and, by default, a Gateway API load balancer with a Google-managed `nip.io`
certificate in front. It is a thin wrapper. The Healthchecks-specific pieces come from the shared
Healthchecks application configuration: the official prebuilt `healthchecks/healthchecks` image
(no custom build); the settings it reads as environment variables (`DB=postgres`,
`DEBUG=False`, `SITE_NAME`, `ALLOWED_HOSTS=*`, `DEFAULT_FROM_EMAIL`, and `SITE_ROOT` set from the
deployment's own public URL); two generated secrets, Django's `SECRET_KEY` and the first
administrator's password; and two one-shot jobs — `db-init`, which creates the database role and
database, and `admin-bootstrap`, which runs Django's migrations and creates the first superuser.
Everything else — networking, secrets, jobs, backups, security and monitoring — comes from the
App_GKE foundation. Healthchecks keeps all of its state in PostgreSQL.

**Where the monitoring loop runs.** The image's uWSGI configuration starts `manage.py sendalerts`
and `manage.py sendreports --loop` as attached daemons **inside the same container** as the web
server. There is no separate worker and no Redis: if no pod is running, no alert is ever sent.
`min_instance_count` defaults to `0`, but on GKE the foundation never runs fewer than one replica,
so the loop keeps running; scaling the Deployment to zero by hand stops all alerting.

This lab is about operating the **GKE module and the Google Cloud platform**, not Healthchecks's
own features. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in. Everyone does this.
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
| Task 1 | 1 | Deploy Healthchecks with defaults, sign in as the seeded administrator, create a check and ping it, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators and users see, set the administrator and sender addresses, and pin the Healthchecks version | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Keep the app available during node upgrades with a PodDisruptionBudget and spread replicas across zones | 20 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Move Healthchecks's probes to a path that answers a literal 200 (it also drives the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Chain your own Jobs after Healthchecks's `db-init` and `admin-bootstrap`, add a scheduled CronJob that pings a check, and a sibling service | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Move the shared NFS mount (which Healthchecks itself does not use) and prove files on it survive a restart | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Turn Redis on and see exactly which variables reach the pod — and that Healthchecks reads none of them | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | See which database settings really name Healthchecks's database, add extensions and env-var aliases, and run a real password rotation | 40 min | Small (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see which file a restore actually reads | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the Healthchecks database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the Gateway API load balancer Healthchecks already runs behind, move it to your own domain (which moves every ping URL), and control its static IP | 30 min | Yes (global LB + IP, already in the baseline) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of Healthchecks with IAP, and see why it breaks pinging | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Healthchecks from the RAD platform, sign in as the seeded administrator, create a check
  and ping it, and locate every resource the module provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed Kubernetes object, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use, and the ones that apply only when
  the workload is created.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL,
  Filestore, Artifact Registry, and shared service accounts this module depends
  on). You do not need to deploy this yourself first — the platform
  automatically detects whether it already exists in the target project and
  provisions it before this module if not (see Task 1).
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
export APP="healthchecks"       # application_name (Group 3) — change if you chose another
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
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` and `DB_SECRET` are empty until the first deploy has finished; re-run the
block after Task 1. Task 1 adds `HOST` and `URL` (the public HTTPS address). Several labs below
were written for the foundation's generic form and refer to `LB_IP`; on this module the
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

What the defaults give you: one Healthchecks pod (1 vCPU / 512 MiB) under an HPA with
`max_instance_count = 1` (`min_instance_count = 0` still runs one pod — the foundation never
schedules fewer than one); a Deployment with the `Recreate` update strategy (because NFS is
mounted at `/mnt/nfs`, which Healthchecks does not use); a Cloud SQL Auth Proxy sidecar, so the
app reaches PostgreSQL on `127.0.0.1`; a Gateway with a reserved global IP, a Google-managed
certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); a
PostgreSQL database and user named after the service; the `SECRET_KEY`, administrator-password
and database-password secrets in Secret Manager; a `gcs-<service>-data` bucket (not mounted) and
the foundation's `gcs-<service>-backups`; and a nightly database-export CronJob. Redis is off.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Healthchecks (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, mirrors the
   `healthchecks/healthchecks` image into Artifact Registry (there is no build), creates the
   secrets, the namespace, the Kubernetes Secrets synced from Secret Manager and the buckets, and
   runs the one-shot jobs: the foundation's `nfs-setup` and `db-create`, then Healthchecks's
   `db-init` (role and database) and `admin-bootstrap` (migrations and the first superuser).
   Finally it creates the Deployment and the Gateway. A first deploy takes roughly
   **20–35 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites** so
   `NS`, `SERVICE`, `PREFIX` and `DB_SECRET` are populated, then list what is in the namespace and
   find the public address:

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   Expect a Deployment `$SERVICE` whose pod has the `healthchecks` and `cloud-sql-proxy`
   containers Ready, completed jobs including `…-db-init` and `…-admin-bootstrap`, a CronJob
   `…-db-export`, and a Gateway `${PREFIX}-gateway`. The Gateway is the only public entry point:
   with it on, the Healthchecks Service is created as `ClusterIP` even though `service_type`
   defaults to `LoadBalancer`. A fresh Gateway can return `404`/`502` or refuse TLS for
   5–15 minutes after it reports `PROGRAMMED`, and the `nip.io` certificate typically takes
   10–60 minutes to become `ACTIVE`; wait before diagnosing anything.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Check the probe path the way kubelet and the Gateway call it.** The module's liveness probe
   (which also becomes the Gateway health check) is `/`. In Healthchecks's source, `/` redirects
   any visitor who is not signed in to the sign-in page, so it answers **302**, not 200. kubelet
   accepts a redirect; the Gateway's backend health check needs a **literal 200**. Ask the pod
   directly, without following redirects (the image is Python-based, so use `http.client`):

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
     "import http.client as h
   for p in ('/', '/accounts/login/', '/api/v3/status/'):
       c=h.HTTPConnection('127.0.0.1',8000,timeout=5); c.request('GET',p); r=c.getresponse(); print(p, r.status, r.getheader('Location'))"
   ```

   Then check through the Gateway:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/accounts/login/"
   ```

   **This default path was not tested.** The 2026-09-10 run used an L4 `LoadBalancer`, which has no
   health check of its own, so it never saw the Gateway. If the Gateway answers **503** while the
   pod is Ready, the cause is the `/` probe: apply the change in **Lab 10** (move `liveness_probe`
   to `/api/v3/status/`, a public endpoint that runs `SELECT 1` against the database and answers
   `OK` in Healthchecks's source) and wait a few minutes for the health check to follow. That fix
   is read from the code and the upstream source, not measured on this module.

2. **Check the URL Healthchecks builds its ping links from.** The ping URL is the product: it is
   what your cron jobs will call, and in the tested round it pointed at localhost until fixed.

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo GKE_SERVICE_URL=$GKE_SERVICE_URL SITE_ROOT=$SITE_ROOT; echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME'
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'cd /opt/healthchecks && python3 -c "import django,os; os.environ.setdefault(\"DJANGO_SETTINGS_MODULE\",\"hc.settings\"); django.setup(); from django.conf import settings as s; print(s.SITE_ROOT, s.PING_ENDPOINT)"'
   ```

   Expect `SITE_ROOT` equal to `$URL` and `PING_ENDPOINT` = `$URL/ping/`, `DB_HOST=127.0.0.1`
   (the proxy sidecar) and `DB_NAME` equal to the service name with underscores. *In the
   2026-09-10 record (L4 `LoadBalancer`) Django reported `SITE_ROOT = http://<ip>` after the
   fix; the HTTPS `nip.io` form on the Gateway was not measured.*

3. **Sign in as the seeded administrator.** `admin-bootstrap` created a superuser whose user name
   is the `admin_email` address (Lab 3) and whose password is in Secret Manager:

   ```bash
   ADMIN_PW=$(gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~$APP-admin-password" --format="value(name)" --limit=1)")
   kubectl logs -n "$NS" job/"$SERVICE"-admin-bootstrap --all-containers | tail -5
   ```

   Open `$URL/accounts/login/`, choose the password sign-in, and use the `admin_email` address and
   `$ADMIN_PW`. **Read the job log**: the job ends `createsuperuser … || true`, so it reports
   success even when the user was not created; if sign-in fails, the log says why.

4. **Create a check and ping it.** In the web UI add a check, copy its ping URL, and call it the
   way a cron job would:

   ```bash
   curl -fsS -m 10 --retry 3 "<the ping URL>"; echo     # OK
   ```

   The check turns green with "last ping: just now". If the copied URL starts with
   `http://localhost`, `SITE_ROOT` is wrong (step 2).

5. **Check what is closed.** The module sets `REGISTRATION_OPEN` to `False` by default
   (`registration_open = false`, Lab 3). Sign out and open `$URL/accounts/login/`: the page
   offers sign-in only, with no way to create an account. Only the administrator from step 3 can
   sign in. Set `registration_open = true` if you want others to create accounts. Outbound email
   is not configured: `DEFAULT_FROM_EMAIL` is a placeholder and no SMTP server is set, so email
   alerts, sign-up links and password-reset mails are not delivered until you add `EMAIL_HOST`
   and its companions (Lab 5).

6. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$APP" --format="value(name)"
   # the DB password plus secret-<tenant-prefix>-healthchecks-key and …-healthchecks-admin-password
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Do not rotate `SECRET_KEY` casually.** Django signs sessions and tokens with it; replacing it
   signs everyone out.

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
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/accounts/login/" >/dev/null; done`) to see request and CPU panels move.

#### Watch out for

- Labels must be lowercase keys/values (GCP label rules). An invalid label fails the apply on the first GCP resource that rejects it.
- `support_users` is for Google Cloud alerting only. It creates no Healthchecks account and does not change who Healthchecks itself notifies; access to the app is controlled by IAP (Lab 20) and Healthchecks's own sign-in.

#### Revert

```hcl
support_users   = []
resource_labels = {}
```

Reverting deletes the channels, alerts and dashboard (unless another monitoring feature — an uptime check or `alert_policies` — keeps monitoring switched on).

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** change what operators and Healthchecks users see, set the administrator and sender addresses, and pin the Healthchecks version deliberately.

**You will:** set the display name and see it become Healthchecks's `SITE_NAME` · set `admin_email` and `default_from_email` and read them back · pin `application_version` · understand why `application_name` is fixed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name also shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"healthchecks"` | **No** | Application name used in resource naming. Must start with a letter and contain only lowercase letters, numbers, and hyphens (1-20 characters). (e.g., "gkeapp") |
| `application_version` | `"latest"` | Yes | Image tag. With `container_image_source = "custom"`, a new value triggers a Cloud Build and a rollout. |
| `application_display_name` | `"Healthchecks"` | Yes | Human-readable application name for display purposes. (e.g., "Ops Healthchecks") |
| `application_description` | see `variables.tf` | Yes | Brief description of your application. (e.g., "Healthchecks - cron job and heartbeat monitoring with alerting") |
| `admin_email` | `"<your-admin-email>"` | Yes | Email address (and username) for the initial Healthchecks superuser, seeded once on first deploy by the admin-bootstrap init job via Django's stock createsuperuser --noinput. The password is generated and stored in Secret Manager. (e.g., 'admin@example.com') |
| `registration_open` | `false` | Yes | Whether anybody who reaches the site may create an account on the sign-in page (REGISTRATION_OPEN). Off by default: only the administrator created by the module can sign in, and further people are invited to a project from inside the application. Set true for a public service where strangers may sign up; signing up sends a mail, so it also needs the mail settings (EMAIL_HOST and its companions). |
| `default_from_email` | `"healthchecks@example.org"` | Yes | Sender address Healthchecks uses for alert and report emails (DEFAULT_FROM_EMAIL). A placeholder until outbound SMTP is configured post-deploy (EMAIL_HOST/EMAIL_HOST_USER/EMAIL_HOST_PASSWORD via environment_variables/secret_environment_variables) — without real SMTP settings, sendalerts logs delivery errors instead of notifying anyone. (e.g., 'healthchecks@example.com') |

#### Step 1 — Configure

**What each setting really does in this module.**

- `application_display_name` is passed to the Healthchecks configuration as `SITE_NAME`, the name
  Healthchecks shows in its page titles and emails, and also titles the Monitoring dashboard.
- `application_description` is documentation only.
- `application_version` is the `healthchecks/healthchecks` tag that is mirrored and run (default
  `latest`). There is no build.
- `admin_email` is the e-mail address (and sign-in name) of the superuser that `admin-bootstrap`
  creates. It is used **once**: the job tolerates an existing user, so changing it later creates
  a second superuser on the next run of that job at most — it never renames the first.
- `registration_open` becomes `REGISTRATION_OPEN` (`False` by default). While it is `false` the
  sign-in page offers no sign-up and only the administrator can sign in. Set it to `true` to let
  anybody who reaches the site create an account. A `REGISTRATION_OPEN` entry in
  `environment_variables` (Lab 5) overrides it.
- `default_from_email` becomes `DEFAULT_FROM_EMAIL`, the sender of alert and report emails. It
  sends nothing until you configure SMTP (Lab 5).

```hcl
application_display_name = "Lab Healthchecks"                 # SITE_NAME and the dashboard title
default_from_email       = "alerts@<your-domain>"
application_version      = "<a healthchecks/healthchecks tag>"  # a published tag; was "latest"
```

#### Step 2 — Apply

**Update**. The pod template changes (new `SITE_NAME` and `DEFAULT_FROM_EMAIL`, and a new image
if you changed the version), so the pod is replaced — `Recreate`, a short gap. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$SITE_NAME | $DEFAULT_FROM_EMAIL"'   # Lab Healthchecks | alerts@…
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Healthchecks"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Reload the web UI: the page title shows the new site name. Your checks survive — they live in
Cloud SQL, not in the pod. On start the container does not run migrations itself; a new version
whose schema changed needs `admin-bootstrap` (which runs `migrate`) to run again — see *Watch out
for*.

#### Explore further

- Set `admin_email` to a new address and apply: read the `admin-bootstrap` job log to see whether the job ran again. Sign in with the old address still works.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded
  in every resource name; a change creates a new namespace, database and secrets and orphans the
  old ones — every ping URL your jobs use stops working.
- Healthchecks runs migrations only from `admin-bootstrap`, which re-runs only when its definition
  changes. After a version change, check the app log for migration errors; if the schema is
  behind, run the migration once by hand:
  `kubectl exec -n "$NS" "$WL" -c "$APP" -- /opt/healthchecks/manage.py migrate --noinput`.
- The baseline uses the **Recreate** strategy (NFS is mounted), so a rollout has a brief outage.
  Pings that arrive during it fail; Healthchecks's grace period normally absorbs that.

#### Revert

```hcl
application_display_name = "Healthchecks"
default_from_email       = "healthchecks@example.org"
application_version      = "latest"
```


---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many pods run and how big they are, choose between horizontal (HPA) and vertical (VPA) autoscaling, and learn which runtime settings are applied only when the workload is created.

**You will:** raise the HPA floor and ceiling and watch a second pod appear · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see the plan refuse VPA with a minimum above 1.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created without deploying the actual GKE workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. VPA automatically optimizes resource requests. (e.g., false) |
| `min_instance_count` | `0` | Yes | Minimum number of pod replicas (0-1000). Set to 0 to scale to zero when idle (cost-effective). |
| `max_instance_count` | `1` | Yes | HPA `maxReplicas`; also the cost ceiling. Must be ≥ min (plan-time check). |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). Maximum time a request can take. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Enable Cloud SQL Auth Proxy sidecar for database connections. When enabled, the Cloud SQL Auth Proxy runs as a sidecar container, allowing connections via localhost. (e.g., true) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Tag of the proxy sidecar image (mirrored into Artifact Registry). |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. Use for advanced GKE or load balancer configuration not exposed as a first-class Terraform attribute. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. These are in addition to resource_labels and can be used for service-level cost attribution or operational grouping. (e.g., &#123; category = "production", tier = "frontend" }) |
| `container_image_source` | `"prebuilt"` | **No** | Container image source: 'prebuilt' (use existing image from registry) or 'custom' (build from Dockerfile). Healthchecks ships a genuinely prebuilt image (healthchecks/healthchecks) with no custom build needed, so this defaults to 'prebuilt' — verify BOTH this default and that main.tf forwards it, per the Prowlarr_GKE precedent where a module left at the Foundation's own 'custom' default silently triggered a Kaniko build against an image with no Dockerfile. (e.g., 'prebuilt' or 'custom') |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave empty (default) to use the official healthchecks/healthchecks image at the application_version tag, sourced from the Healthchecks_Common module. Override only if you build/host your own image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/healthchecks:v1.0.0') |
| `container_port` | `8000` | Yes | TCP port that the application listens on inside the container. The Kubernetes Service routes incoming traffic to this port. Must match the port the upstream image's uWSGI server binds to (docker/uwsgi.ini: http-socket = :8000). Defaults to 8000. (e.g., 8000) |
| `container_resources` | see `variables.tf` | Yes | Container resource limits. Specify CPU (e.g., '1000m' for 1 CPU) and memory (e.g., '512Mi', '2Gi') Example: &#123; cpu_limit = "value", memory_limit = "value", cpu_request = null, mem_request = null }. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' for standard HTTP/1.1 (default for most applications), or 'h2c' for HTTP/2 cleartext (required for gRPC services). |
| `container_build_config` | see `variables.tf` | Yes | Custom container build configuration. Required when container_image_source='custom'. Provide Dockerfile path or content, build context, and optional build arguments. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;, artifact_repo_name = null, artifact_repo_name = null, artifact_repo_name = null }, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Enable container image mirroring to Artifact Registry. When enabled, the image is pulled from the source and pushed to the project's Artifact Registry. Required for some applications to ensure stability and availability. (e.g., true) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Mount path for Cloud SQL Unix socket (e.g., '/cloudsql'). Only used when enable_cloudsql_volume is true. |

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
- **Prebuilt image:** this module already runs the prebuilt `healthchecks/healthchecks` image
  (`container_image_source = "prebuilt"`); leave `container_image` empty to use it at the
  `application_version` tag. `container_build_config` is used only with `custom`, and Healthchecks
  ships no Dockerfile here, so do not switch to `custom`. *Prebuilt delivery verified on Homepage
  (2026-11-18 representative run).*
- **Do not scale to zero by hand.** `kubectl scale --replicas=0` stops the web UI **and** the
  `sendalerts` loop inside the same container: late checks are no longer detected, and nothing
  tells you. Keep at least one pod.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `max_instance_count` × the DB connections per pod must stay under Cloud SQL's `max_connections`.
- With two or more pods, each pod runs its own `sendalerts` and `sendreports` loop. Healthchecks
  claims alerts in the database before sending, but this scale-out was not tested on this module;
  one pod is the tested shape.
- `container_port` must stay `8000`, where the image's uWSGI listens.

#### Revert

```hcl
min_instance_count = 0
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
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
| `environment_variables` | `{}` | Yes | Static environment variables for the application as key-value pairs (e.g., &#123;APP_ENV='production', LOG_LEVEL='info'}). |
| `secret_environment_variables` | `{}` | Yes | Environment variables from Secret Manager. Map environment variable name to Secret Manager secret name (e.g., &#123;API_KEY='my-api-key-secret'}). |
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/ping/"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/ping/ / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/ping/
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting.

Healthchecks ignores the `LAB_*` variables; they only show the mechanism. Its real settings go in
the same two maps — for example outbound mail:
`EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER` and `EMAIL_USE_TLS` as plain variables, and
`EMAIL_HOST_PASSWORD` as a secret. Without them, `sendalerts` cannot deliver email alerts.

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

### Lab 6 — GKE Backend Config (Group 6)

> **Objective:** Shape how the workload is exposed inside the cluster and how it rolls out, and isolate the namespace with a NetworkPolicy without cutting off real traffic.

**You will:** add a second Service port · switch session affinity · set the grace period and rollout timeout · enable network segmentation and prove the app still serves and still reaches its database and Redis.
**Time:** 30 min · **Cost:** none · **Prerequisites / external setup:** service mesh requires Cloud Service Mesh on the cluster and is not available in RAD-managed projects; the `prereq_*` CIDRs only apply to an inline cluster (not this lab's foundation path).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. When true, the module adds the 'istio-injection: enabled' label to the namespace, causing Istio to inject an Envoy sidecar into every pod. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type: 'ClusterIP' (internal only), 'LoadBalancer' (external access), or 'NodePort'. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. (e.g., 'ClusterIP' or 'LoadBalancer') |
| `workload_type` | `null` | **No** | Kubernetes workload type: 'Deployment' (stateless) or 'StatefulSet' (stateful). (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `30` | Yes | SIGTERM → SIGKILL grace period (0–3600). |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation, restricting pod-to-pod traffic to within the same namespace. (e.g., false) |
| `gke_cluster_name` | `""` | **No** | Target cluster; empty = discover the Services_GCP cluster. |
| `namespace_name` | `""` | **No** | Explicit namespace; empty = `SERVICE`. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | `ClientIP` (sticky per client IP) or `None`. |
| `deployment_timeout` | `1800` | Yes | How long the apply waits for the rollout to finish. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Inline cluster pod range override. Inline only. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Inline cluster service range override. Inline only; the three overrides must be set together (plan-time check). |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
extra_service_ports = [{
  name        = "metrics"     # must be unique among the Service's ports
  port        = 9090          # TCP only: one L4 LB cannot mix TCP and UDP
  target_port = 8000          # Healthchecks has a single port
  protocol    = "TCP"
}]
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Step 2 — Apply

**Update**. The Service is updated in place, a NetworkPolicy is created, and the pod template change triggers a rollout. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->8000/TCP, metrics 9090->8000/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic and the database still work
curl -s -o /dev/null -w "%{http_code}\n" "$URL/accounts/login/"     # 200
curl -fsS "<a ping URL from Task 2>"; echo                            # OK — the ping is written to the database
```

The ping proves the pod still reaches Cloud SQL through the proxy. The extra port is on the
Service only (the Gateway routes port 443 to the main port), and Redis is off on this module.

The NetworkPolicy explicitly allows the load balancer and health-check ranges, client traffic on the container port (an L4 load balancer preserves the client IP), DNS, HTTPS to Google APIs, egress to the real Cloud SQL private IP and to the Redis host.

#### Explore further

- `deployment_strategy` **is** passed to the foundation by this wrapper, although its description says "Not referenced". Set `deployment_strategy = "RollingUpdate"` and re-apply: `.spec.strategy.type` changes and two pods briefly overlap on the next rollout — and so, briefly, do two `sendalerts` loops. *Code only on this module.*
- `service_type` has no visible effect while the Gateway is on: the Service is created as `ClusterIP` anyway (Lab 19). Reach it directly with `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- `namespace_name = "lab-shared"` (on a fresh deployment) places the app in a namespace you name; `NS` and `SERVICE` then differ.

#### Watch out for

- Enable segmentation only after mapping the app's real traffic. The module covers DB, Redis, DNS, Google APIs and the LB; anything else is blocked — including an SMTP server on port 25/587 and webhook or chat integrations on non-443 ports, which is how Healthchecks delivers its alerts.
- `extra_service_ports` must stay TCP-only on a LoadBalancer Service — mixing UDP leaves the Service stuck permanently.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
extra_service_ports              = []
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 30
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Give each replica its own persistent block disk by switching the workload to a StatefulSet, and prove the data survives a pod replacement.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD PVC · add a headless Service · write a marker file, delete the pod, and read the marker back from the replacement.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk per replica (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Enable Persistent Volume Claim for StatefulSet. Only used when workload_type is 'StatefulSet'. (e.g., false) |
| `stateful_pvc_size` | `"10Gi"` | Yes | PVC size, e.g. `"10Gi"` — required when enabled (plan-time check). |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Where the PVC is mounted — required when enabled; must differ from `nfs_mount_path` and any GCS mount (plan-time check). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. Determines the disk type and access mode. Leave null to use the cluster's default StorageClass. For GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) is the default. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. (e.g., true) |
| `stateful_pod_management_policy` | `null` | Yes | `OrderedReady` or `Parallel`. |
| `stateful_update_strategy` | `null` | Yes | `RollingUpdate` or `OnDelete`. |
| `stateful_fs_group` | `0` | Yes | Pod `fsGroup`: Kubernetes makes the volume group-writable for this GID and adds it to every container's groups, so a non-root app can write. |

**On this module the PVC is a mechanism exercise only.** Healthchecks keeps its data in
PostgreSQL and writes nothing to `/srv/appdata`; the marker file below is yours.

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
stateful_fs_group              = 1000            # makes the PVC group-writable for a non-root process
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /mnt/nfs   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/accounts/login/"   # 200: still serving
```

#### Explore further

- Try `stateful_pvc_mount_path = "/mnt/nfs"` (the NFS path): the plan fails — *"A container cannot mount two volumes at one path."*
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- Raise `min_instance_count` to 2: a second pod `$SERVICE-1` starts only after `-0` is Ready (`OrderedReady`) and gets its **own** PVC `data-$SERVICE-1` — per-pod storage is not shared storage (use NFS, Lab 13, for that).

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

**You will:** run two replicas with a PDB that allows exactly one eviction · add topology spread constraints and see them on the pod spec · learn which PDB values block drains forever.
**Time:** 20 min · **Cost:** a second pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | Yes | Creates a Kubernetes PodDisruptionBudget (PDB) that limits how many pods can be simultaneously unavailable during voluntary disruptions such as node upgrades or cluster maintenance. Prevents the application from becoming fully offline during rolling operations. Disabled by default because the default max_instance_count is 1, and a PDB with min_available equal to the replica count permanently blocks node drains. |
| `pdb_min_available` | `"1"` | Yes | Count or percentage that must stay up. A number must be strictly below `max_instance_count` (plan-time check). |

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
- Two replicas means two alert loops (Lab 4). For Healthchecks, the PDB matters less for the web UI than for the loop: during a node drain with one pod, alerting pauses until the replacement starts.

#### Revert

```hcl
min_instance_count     = 0
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** move Healthchecks's probes to a path that answers a literal 200 — which also fixes the Gateway health check — then add synthetic and metric-based monitoring.

**You will:** read the live probes and the Gateway health check · move `liveness_probe` (and the uptime check) off `/` · create an uptime check against the `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe, which periodically checks whether the running container is healthy. If the probe fails failure_threshold consecutive times, Kubernetes restarts the container. Ensure the health check endpoint responds quickly and does not perform heavy operations. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe, which determines when the container is ready to receive traffic after starting. Kubernetes will not route requests to the pod until the startup probe succeeds. Use a generous period_seconds and failure_threshold for slow-starting applications. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability and sends alerts on failures. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe, which determines when the Healthchecks container is ready to receive traffic after starting. Kubernetes will not route requests to the pod until this probe succeeds. Adjust initial_delay_seconds to account for Healthchecks's database migration time on first boot. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 90, timeout_seconds = 5, period_seconds = 10, failure_threshold = 3 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe, which periodically checks whether the running Healthchecks container is healthy. If the probe fails failure_threshold consecutive times, Kubernetes restarts the container. Configure the path to a lightweight health check endpoint to avoid false restarts under load. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Which probe settings are live.** `startup_probe` and `liveness_probe` reach the pod through the
Healthchecks configuration. `startup_probe_config` and `health_check_config` are **not used** on
this module. `liveness_probe` drives kubelet's liveness *and* readiness probes and, because the
foundation mirrors it into the Gateway's `HealthCheckPolicy`, the load-balancer health check as
well. That check needs a **literal 200**, while kubelet accepts any 2xx or 3xx.

Both defaults probe `/`. In Healthchecks's source, `/` redirects a visitor who is not signed in to
the sign-in page — a 302. That satisfies kubelet but not the Gateway (see Task 2, step 1).
`/api/v3/status/` is a public endpoint that runs `SELECT 1` against the database and answers
`OK`, so it proves more than "the process is listening". Neither path's behaviour through the
Gateway was measured on this module.

#### Step 1 — Configure

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/v3/status/"   # 200 "OK" after a database round trip; "/" redirects
  initial_delay_seconds = 60
  timeout_seconds       = 5
  period_seconds        = 30
  failure_threshold     = 3
}
uptime_check_config = {
  enabled        = true
  path           = "/api/v3/status/"    # "/" redirects, which an uptime check counts as a failure
  check_interval = "60s"                # note the field name: check_interval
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

**Update**. The pod template changes (a rollout, `Recreate`), the `HealthCheckPolicy` follows, and an uptime check and an alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'
# /api/v3/status/  /api/v3/status/  /
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/v3/status/
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v3/status/"    # 200 once the Gateway has followed

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/v3/status/   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.

#### Explore further

- Edit `health_check_config` and apply: the pod's probes and the `HealthCheckPolicy` do not change — confirming which variable is live.
- **Use Healthchecks to watch the platform.** Create a check in Healthchecks and have a Lab 11 CronJob ping it; the check then tells you if the cluster stops running your jobs. Healthchecks cannot watch itself, though: if its own pod is down, nothing alerts — that is what this lab's uptime check is for.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- **Do not point `liveness_probe` at `/` or any path that redirects or answers 204.** The pod stays Ready and `kubectl` looks healthy, while the Gateway serves 503.
- `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; the HTTP response through the Gateway is the signal.
- The startup probe stays on `/`: that is fine, because only kubelet reads it.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

Keep `liveness_probe` on `/api/v3/status/` if the Gateway serves Healthchecks only with it;
setting it back to `/` is what the module ships.


---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** chain your own Jobs after Healthchecks's own, run a scheduled CronJob that pings a Healthchecks check, and add a sibling service the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (with an equal replacement of the default `db-init`) · add a CronJob that pings a check and run it on demand · add an `nginx` sibling and call it from inside the app container.

**The module's own jobs.** The Healthchecks configuration always supplies two jobs: `db-init` (`postgres:15-alpine`, script
`Healthchecks_Common/scripts/db-init.sh`, creates the role and database) and `admin-bootstrap`
(the app image; runs `manage.py migrate` and `createsuperuser`, `depends_on_jobs = ["db-init"]`,
`max_retries = 3`). Your jobs run alongside them; a job with
the same name replaces one. A relative
`script_path` is resolved from the App_GKE foundation's directory, hence the `../` below.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | One-off initialization jobs run before the application starts. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled (cron) jobs run in the cluster on a recurring schedule. |
| `additional_services` | `[]` | **No** | Additional companion services deployed alongside the application. Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create the Healthchecks PostgreSQL database and role"
    image            = "postgres:15-alpine"
    script_path      = "../Healthchecks_Common/scripts/db-init.sh"
    execute_on_apply = true
  },
  {                                   # restate admin-bootstrap (migrations + first superuser)
    name             = "admin-bootstrap"
    command          = ["/bin/sh", "-c"]
    args             = ["set -e; /opt/healthchecks/manage.py migrate --noinput; /opt/healthchecks/manage.py createsuperuser --email \"$ADMIN_EMAIL\" --password \"$ADMIN_PASSWORD\" || true"]
    env_vars         = { ADMIN_EMAIL = "<your-admin-email>" }
    secret_env_vars  = { ADMIN_PASSWORD = "<the …-healthchecks-admin-password secret name>" }
    depends_on_jobs  = ["db-init"]
    max_retries      = 3
    timeout_seconds  = 300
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
  args     = ["curl -fsS -m 10 --retry 3 '<a ping URL from Task 2>' && echo gke cron ran"]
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
kubectl logs -n "$NS" job/lab-cron-manual                                # OK / gke cron ran — and the check shows a new ping

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'         # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,urllib.request; r=urllib.request.urlopen(os.environ['NGINX_URL']); print(r.status, r.read(60))"
# 200 b'<!DOCTYPE html>...'   (Healthchecks itself makes no use of NGINX_URL)
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init` and `admin-bootstrap`. A job with the same name **replaces** the built-in one, so it must do the same work.
- `admin-bootstrap` ends `|| true`, so it reports success even when `createsuperuser` fails. Read its log rather than its status.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []           # back to the module's own db-init and admin-bootstrap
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
| `enable_cicd_trigger` | `false` | Yes | Enable automated Cloud Build trigger for CI/CD. When enabled, pushes to the main branch will automatically build and deploy your application. (e.g., false) |
| `github_repository_url` | `""` | Yes | GitHub repository URL for automated CI/CD (e.g., 'https://github.com/username/repo'). Required when using Cloud Build triggers for automated deployments. |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT). Required when enable_cicd_trigger is true. To generate: https://github.com/settings/tokens -> Generate new token (classic). Scopes: repo, admin:repo_hook, workflow, read:user, user:email, read:org. |
| `github_app_installation_id` | `""` | Yes | GitHub App installation ID. To locate, visit https://github.com/settings/installations -> Configure Google Cloud Build -> Copy ID from URL (e.g., .../installations/12345678) |
| `cicd_trigger_config` | see `variables.tf` | Yes | Cloud Build trigger configuration for automated CI/CD pipeline. Configure branch patterns, included/ignored files, and build settings. Example: &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Automated build and deployment trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **No** | Enable Google Cloud Deploy for a managed Dev \u2192 Staging \u2192 Prod promotion pipeline. When enabled, Cloud Build creates a Cloud Deploy release (deploying to dev automatically) instead of deploying directly to GKE. Promote to staging and prod via Cloud Console or 'gcloud deploy releases promote'. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of Cloud Deploy pipeline stages. Each stage defines a GKE namespace target and optional promotion controls. Stage names become Skaffold profile names and must be unique. Default: dev \u2192 staging \u2192 prod (prod requires approval). Example: [&#123; name = "value", target_name = "value", namespace = "value", cluster = "value", project_id = "value", region = "value", require_approval = false, auto_promote = false }]. Removing a stage from the list deletes the database and the buckets of that stage. |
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

**You will:** move the mount to a new path and volume name · write, restart, read · compare `NFS_SERVER_IP` with `REDIS_HOST` · set the Job deadline.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Mounts the Services_GCP NFS share (app-scoped subtree `/share/<SERVICE>`) into the pod and Jobs that ask for it. Also makes the default Redis host available. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Kubernetes volume name for the mount. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Mount path in the container. Must not equal `stateful_pvc_mount_path` (plan-time check). |
| `nfs_instance_name` | `""` | **No** | Use a specific NFS VM instead of discovering one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for an inline NFS VM (standalone deployments only). Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**Healthchecks does not use the share.** It keeps its data in PostgreSQL and the Healthchecks
configuration writes nothing under `nfs_mount_path`; the share is mounted only because
`enable_nfs` defaults to `true`, and that is also why the Deployment uses the `Recreate`
strategy. Redis is off, so the share does not carry a cache either — unless you turn it on in
Lab 15, where the default Redis host *is* this NFS server. The marker file below is yours.

#### Step 1 — Configure

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Step 2 — Apply

**Update**. The pod template changes and the pod is recreated (Recreate strategy). ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS would also carry Redis (empty REDIS_HOST unless Lab 15 turned Redis on)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Explore further

- Set `enable_nfs = false` while `enable_redis = true` and no `redis_host`: the plan fails, because the default Redis host **is** the NFS server. Equal `NFS_SERVER_IP` and `REDIS_HOST` values mean NFS is load-bearing even if the share is empty.
- With `enable_nfs = false` (and Redis off) the inferred strategy becomes `RollingUpdate` — check `.spec.strategy.type`. For Healthchecks this removes an unused mount; it was not tested on this module.

#### Watch out for

- Mount the share where the app **actually writes**. A mount at the wrong path gives you a healthy, empty share while the data stays on the pod's ephemeral disk — only a write–restart–read proves it.
- Lock-based stores (SQLite, LevelDB, bbolt, LMDB) misbehave on NFS; use a per-pod disk (Lab 7) for those.

#### Revert

```hcl
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

The marker file stays on the share (`/share/<SERVICE>`); it is removed when the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.

**Healthchecks does not read or write these buckets.** The default `data` bucket is created but
not mounted, and Healthchecks keeps its data in PostgreSQL. Buckets and mounts you add here are
for your own use.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Master switch for the buckets in `storage_buckets`. |
| `storage_buckets` | see `variables.tf` | **No** | Cloud Storage buckets to provision for the application — each entry sets a name suffix, location, storage class, versioning and access controls. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts. Specify volume name, bucket name (null for auto-created), mount path, readonly mode, and mount options. Example: [&#123; name = "value", bucket_name = null, mount_path = "value", readonly = false, mount_options = "value" }]. |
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
  # writable by a non-root process — use the uid that `id` prints in the pod (Step 3)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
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

- Run `kubectl exec -n "$NS" "$WL" -c "$APP" -- id` first to learn which user the Healthchecks process runs as, and put those ids in `mount_options`. The GKE Fuse driver does not default to a writable owner for non-root users; without the options a non-root process typically gets `Permission denied`.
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
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** `enable_nfs = true` (the default) or a `redis_host`, because the default Redis host is the NFS server.

**Healthchecks reads none of these variables.** It keeps everything in PostgreSQL and has no Redis
integration, which is why `enable_redis` defaults to `false`. Ignore the `redis_host` and
`redis_port` descriptions that mention "session storage and caching": nothing in this module
uses Redis for that. This lab only reads the foundation's injected configuration.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis. Healthchecks stores all state (checks, pings, users, alert config) in PostgreSQL and has no documented Redis integration, so this defaults to false and is not consumed by the application. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server used by Healthchecks for session storage and caching. Leave blank to fall back to the NFS server IP when enable_redis is true. Override with an external Redis host such as a Cloud Memorystore instance. (e.g., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. Must match the port configured on the Redis instance. Healthchecks uses this to connect for session and cache operations. (e.g., '6379') |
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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Compare with the baseline, where Redis is off and no `REDIS_*` variable is present. Without
`redis_auth`, the same command shows `REDIS_URL=redis://<nfs-ip>:6380` instead of `REDIS_AUTH`.
Healthchecks behaves exactly as before.

#### Explore further

- Set `enable_redis = false`: all `REDIS_*` variables disappear. This is the right setting for Healthchecks.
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

> **Objective:** see which database settings really name Healthchecks's database, add an extension and env-var aliases, and rotate its password without breaking Healthchecks.

**You will:** install `pg_trgm`; add `LAB_DB_*` aliases; enable automatic rotation and run one rotation end to end.
**Time:** 40 min · **Cost:** small (a Cloud Run job and Eventarc trigger for rotation) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the generated password (16–64). **Changing it on a running deployment breaks DB authentication** until the `db-create` job is re-run. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `enable_mysql_plugins` | `false` | Yes | Enable automatic installation of MySQL plugins and components. Only applicable when using MySQL databases. (e.g., false) |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install (e.g., ['audit_log', 'validate_password']). Common plugins: validate_password, audit_log, clone, group_replication, authentication_ldap_simple. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. When enabled, the database password is rotated on the schedule defined by secret_rotation_period, and the new value is propagated to the application via Secret Manager. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the workload to pick up the new secret value. Allows Secret Manager replication to complete before the application reconnects. (e.g., 90) |
| `database_type` | `"POSTGRES"` | **No** | Database type: MYSQL, POSTGRES, SQLSERVER (or specific versions like MYSQL_8_0, POSTGRES_15). (e.g., 'MYSQL' or 'POSTGRES') |
| `application_database_name` | `"healthchecks_db"` | Yes | Application database name. Must start with a letter and contain only lowercase letters, numbers, and underscores (1-63 characters). The actual database name includes tenant ID and deployment ID to ensure uniqueness. Injected into Healthchecks as the DB_NAME environment variable. (e.g., "healthchecks_db") NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"healthchecks_user"` | Yes | Application database user. Must start with a letter and contain only lowercase letters, numbers, and underscores (1-32 characters). The actual database user includes tenant ID and deployment ID to ensure uniqueness. Injected into Healthchecks as the DB_USER environment variable. (e.g., "healthchecks_user") NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `enable_postgres_extensions` | `false` | Yes | Enable automatic installation of PostgreSQL extensions. Only applicable when using PostgreSQL databases. (e.g., false) |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install (e.g., ['postgis', 'uuid-ossp', 'pg_trgm']). Common extensions: postgis, cube, earthdistance, unaccent, pg_stat_statements, uuid-ossp, pg_trgm. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**Healthchecks-specific notes.**

- Healthchecks reads `DB`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD` — exactly
  the names the foundation injects — so it needs no aliases. The ones below only show the
  mechanism.
- `application_database_name` and `application_database_user` are inert, as their own
  descriptions say: the database and user are always named after the service.
- Healthchecks needs no PostgreSQL extensions; `pg_trgm` below is harmless and only shows the
  extensions job. `enable_mysql_plugins` and `mysql_plugins` do not apply: the configuration sets
  `DB=postgres`. **Do not change `database_type`.**

#### Step 1 — Configure

```hcl
database_type                  = "POSTGRES"
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]     # harmless; Healthchecks does not need it
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LAB_DB_HOST_ALIAS"
db_port_env_var_name           = "LAB_DB_PORT_ALIAS"
db_user_env_var_name           = "LAB_DB_USER_ALIAS"
db_password_env_var_name       = "LAB_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "LAB_DB_NAME_ALIAS"
```

#### Step 2 — Apply

Creates the extensions job, the rotation job `<service>-pw-rotator`, the Eventarc trigger
`<service>-pw-rot-trigger`, and restarts Healthchecks with the alias env vars. 8–15 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Extensions, read through Django's own database connection (the image has no psql)
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- sh -c \
  'cd /opt/healthchecks && echo "select extname from pg_extension order by 1;" | python3 manage.py dbshell 2>/dev/null || python3 -c "import django,os; os.environ.setdefault(\"DJANGO_SETTINGS_MODULE\",\"hc.settings\"); django.setup(); from django.db import connection as c; cur=c.cursor(); cur.execute(\"select extname from pg_extension order by 1\"); print(cur.fetchall())"'
# Aliases equal the standard variables
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST_ALIAS $DB_NAME=$LAB_DB_NAME_ALIAS $DB_USER=$LAB_DB_USER_ALIAS"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Now run one rotation end to end:

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e master-password -e github -e rotation | head -1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart Healthchecks so it reads the new password, then check it reconnects
kubectl rollout restart deploy/"$SERVICE" -n "$NS" && kubectl rollout status deploy/"$SERVICE" -n "$NS" --timeout=900s
curl -s "${URL}/api/v3/status/"; echo                                               # OK — a database round trip
curl -fsS "<a ping URL from Task 2>"; echo                                          # OK
```

Healthchecks reads `DB_PASSWORD` from the environment when the process starts, so after the
restart it connects with the rotated password.

#### Explore further

- Watch the restarted pod's log for database errors with
  `kubectl logs -n "$NS" deploy/"$SERVICE" -c "$APP" | grep -i -E "operational|password|connection" | head`.
- Try `postgres_extensions = ["not_a_real_ext"]` and read the extensions job's log to see a failure
  reported clearly.

#### Watch out for

- **Restart after a rotation.** The running pod keeps the password it started with; once the old
  password is disabled, new database connections from that pod can fail until it restarts.
- **Do not change `database_password_length` on a running deployment.** It writes a new password to
  Secret Manager while the database keeps the old one, and the old secret version is destroyed —
  database connections fail until the database setup job is re-run. Rotation (above) is the
  supported way to change the password.
- `application_database_name` / `application_database_user` change nothing; the database and user
  are always named after the service (`printenv DB_NAME` shows the real name).
- `database_type = "NONE"` would also require `enable_cloudsql_volume = false` (a plan-time rule),
  and Healthchecks cannot run without its database.
- Until the pod restarts after a rotation, `sendalerts` keeps using the old password; once that
  is disabled, the loop fails and alerts stop. Restart promptly.

#### Revert

`enable_postgres_extensions = false`, `postgres_extensions = []` (installed extensions stay in the
database — harmless), `enable_auto_password_rotation = false` (the job and trigger are deleted;
the current password stays valid), all five `db_*_env_var_name` back to `""`.


---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the database export, take a backup on demand, and restore a backup file into the database.

**You will:** move the backup CronJob schedule and retention · run an export now and find the file in the backup bucket · see which file a restore reads.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none. Nothing stages a sample backup for Healthchecks.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated database and NFS backups (e.g., '0 2 * * *' for daily at 2am). Leave empty to disable scheduled backups. |
| `backup_retention_days` | `7` | Yes | Days the backup job keeps its archives in `gcs-<SERVICE>-backups`: after a new backup is complete it removes older ones and keeps the newest three. Not a bucket lifecycle rule. |
| `enable_backup_import` | `false` | **No** | Enable automatic import of database backup during deployment. The file is read from the backups bucket. (e.g., false) |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"sql"` | Yes | Backup file format: 'sql', 'tar', 'gz', 'tgz', 'tar.gz', 'zip', or 'auto'. The 'auto' format detects it from the file extension. (e.g., 'sql' or 'tar') |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`, a file name in the backups bucket. |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

**`backup_uri` is not used.** The import reads the file named in `backup_file` on the form (default `backup.sql`)
from `gs://gcs-$SERVICE-backups/`. Nothing stages
that file for Healthchecks; see *Explore further*.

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

The export holds every check, ping history, project and user — Healthchecks has no other state.

#### Explore further

- Download the export you just made (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) and look inside.
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`. Restored users keep their passwords, but sessions signed with another deployment's `SECRET_KEY` are invalid, so everyone signs in again.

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
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. Useful for seeding data, creating additional schemas, or running custom DDL. (e.g., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts (without gs:// prefix, e.g., 'my-bucket'). Only used when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts (e.g., 'scripts/init/'). Scripts will be executed in alphabetical order. Name scripts with numeric prefixes for ordering (e.g., 001_schema.sql, 002_data.sql). e.g., 'backup.sql'. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user instead of application user. Enable this for scripts that require elevated privileges (e.g., creating users, installing extensions). (e.g., false) |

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

> **Objective:** understand the Gateway API load balancer Healthchecks already runs behind, move it to your own domain if you have one, and control its static IP — knowing that every change of address moves every ping URL.

**You will:** inspect the Gateway, certificate and health check the baseline created · optionally switch to your own domain · see what switching the Gateway off (the tested configuration) or renaming the static IP does.
**Time:** 30 min · **Cost:** a global external Application Load Balancer and a global static IP — already part of the baseline · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags for GKE nodes and pods. **Not applied to anything**: the foundation computes them into a value nothing reads, and NFS works without the `nfsserver` tag. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Set to true to enable custom domain configuration via Kubernetes Gateway API with SSL certificates. When enabled, a Gateway with static IP will be automatically provisioned. (e.g., false) |
| `application_domains` | `[]` | **No** | List of custom domains for the application (e.g., ['app.example.com', 'www.example.com']). If enable_custom_domain is true and this list is empty, a nip.io domain based on the auto-generated static IP will be used for testing. |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP for predictable endpoint configuration (true/false). Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate from resource prefix. |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage the Gateway routes to; ignored without Cloud Deploy. |

#### Step 1 — Configure

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**These are Healthchecks's defaults: the baseline already runs behind the Gateway** (Task 1,
step 3), so applying them changes nothing. Use this lab to inspect the Gateway, then either move
it to your own domain (`application_domains = ["hc.example.com"]`, then an `A` record pointing at
the Gateway IP) or, under *Explore further*, switch it off.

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

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath "/" unless you changed it in Lab 10

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/accounts/login/"
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $SITE_ROOT'   # both https://<a-b-c-d>.nip.io
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. A lasting **503** behind a Ready pod is the `/` health-check problem — see Lab 10.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Switch the Gateway off** with `enable_custom_domain = false`. This is the configuration the 2026-09-10 test used: the Service becomes a real `LoadBalancer` with a reserved regional IP (`reserve_static_ip = true`), Healthchecks is served on `http://<ip>`, and `SITE_ROOT` follows on the next pod start — in that record, `SITE_ROOT = http://<ip>` matched the module's `service_url` output. There is no TLS on that path.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate, and new ping URLs.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags, NFS still mounted).

#### Watch out for

- **Every change of address breaks every ping URL already pasted into a cron job.** Healthchecks builds ping URLs from `SITE_ROOT`, which follows the address. Jobs still calling the old address stop pinging, and their checks go down. Prefer a custom domain you control before you hand out ping URLs, and keep it stable.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

This is the baseline. If you switched the Gateway off, switching it back on creates a new global
IP, `nip.io` host and certificate: re-run Task 1, step 3 to refresh `HOST`, `URL` and `LB_IP`.
Remove any DNS record you created.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enable Identity-Aware Proxy (IAP) for authentication and authorization via Kubernetes Gateway. Requires enable_custom_domain or enable_cdn to be true. IAP provides zero-trust security with Google authentication, protecting your application with enterprise-grade access control. (e.g., false) |
| `iap_authorized_users` | `[]` | Yes | List of user emails authorized to access via IAP (e.g., ['user:alice@example.com', 'serviceAccount:ci@project.iam.gserviceaccount.com']). Users must have a Google account. Service accounts can be used for automated access. |
| `iap_authorized_groups` | `[]` | Yes | List of Google Groups authorized to access via IAP (e.g., ['group:engineering@example.com']). Using groups simplifies access management. At least one of iap_authorized_users or iap_authorized_groups must be specified when IAP is enabled. |
| `iap_oauth_client_id` | `""` | Yes | OAuth client ID for IAP. Required when enable_iap is true. Create this in Google Cloud Console > APIs & Services > Credentials. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth client secret for IAP. Required when enable_iap is true. Create this in Google Cloud Console > APIs & Services > Credentials. |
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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Healthchecks's own sign-in page. A user not on the list sees an IAP access-denied page.

#### Explore further

- **IAP blocks pinging.** Ping URLs are called by cron jobs and scripts with no Google identity, so with IAP on every ping gets the IAP sign-in redirect and every check goes down. Try `curl -s -o /dev/null -w "%{http_code}\n" "<a ping URL>"` — not the `OK` it returned before. IAP suits Healthchecks only if every pinging job can present an IAP token.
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

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Creates the policy `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE at priorities 1000–1003; 500 req/min per IP rate-based ban at 2000; default allow) and attaches it via the `GCPBackendPolicy`. Activates the Gateway. Requires `service_type = "LoadBalancer"` or `enable_custom_domain` (plan-time check). |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted to bypass certain network restrictions for administrative access. Use to allowlist office or VPN IP ranges for direct access to services or Cloud SQL. (e.g., ['203.0.113.0/24', '198.51.100.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Set to true to enable Cloud CDN via GCPBackendPolicy for faster content delivery globally. Automatically configures Gateway API with CDN settings. (e.g., false) |

#### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). If the Gateway was not already active (Lab 19 reverted), it is created now with a `nip.io` certificate, and the regional LB IP is released. ~10 minutes, plus certificate time.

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

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/accounts/login/"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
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

The policy is detached and deleted; if no other Group 19–21 feature keeps the Gateway, it is removed and a regional LB IP is reserved again (re-read `LB_IP`).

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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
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
   curl -s "$URL/api/v3/status/"; echo      # OK — the app's own SELECT 1 through the proxy
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # uWSGI requests plus the sendalerts / sendreports output
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="healthchecks"` for the app only, or `severity>=ERROR` for failures.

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
- **`/api/v3/status/` fails or pages return 500:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (a namespace ResourceQuota; this module does not expose one on its form), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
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

### Healthchecks-specific notes for Tasks 3–6

- **Who watches the watcher.** Healthchecks alerts only while its pod runs: the alert loop lives in
  the same container as the web server. Keep one pod running, add the uptime check from Lab 10,
  and do not `kubectl scale --replicas=0` it to save money.
- **Checks go down all at once.** Usually the address changed (Lab 19) or IAP was turned on
  (Lab 20): the jobs' pings no longer reach Healthchecks. Compare the ping URLs the jobs call with
  `SITE_ROOT` (Task 2, step 2).
- **Pod Ready but the Gateway serves 503.** The liveness path does not answer a literal 200 — move
  `liveness_probe` to `/api/v3/status/` (Lab 10).
- **No alert emails.** SMTP is not configured by the module (Task 2, step 5); `sendalerts` logs
  the delivery error to the pod log.
- **Upgrading Healthchecks.** Pin `application_version` (Lab 3); run `manage.py migrate` once if
  the new version changed the schema, and take an export first (Lab 17).
- **Cannot sign in as the administrator.** Read the `admin-bootstrap` job log — the job reports
  success even when `createsuperuser` failed.
- **Tear-down.** Deleting the deployment drops the Healthchecks database — every check, its ping
  history and every user — and every ping URL stops answering. Take an export first (Lab 17).

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. (e.g., "Healthchecks: a self-hosted cron job and heartbeat monitoring service. This module deploys a production-ready Healthchecks application on GKE Autopilot with Cloud SQL (PostgreSQL) and Secret Manager integration.") |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. (e.g., 'https://docs.radmodules.dev/docs/modules/Healthchecks_GKE') |
| `module_dependency` | `["Services_GCP"]` | **No** | Specify the names of the modules this module depends on in the order in which they should be deployed. (e.g., ["Services_GCP"]) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Specify the module services. (e.g., ["GKE Autopilot", "Kubernetes Deployments", "Kubernetes Services", "Cloud Build", "Artifact Registry", "Cloud SQL", "Cloud SQL Auth Proxy", "VPC Network", "Secret Manager", "Workload Identity", "Cloud IAM", "Cloud Logging", "Cloud Monitoring", "Uptime Checks"]). |
| `credit_cost` | `75` | **No** | Specify the module cost. (e.g., 100) |
| `require_credit_purchases` | `false` | **No** | Set to true to require credit purchases to deploy this module. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Set to true to enable the module to be available to all platform users. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts (discovery scripts, image mirroring, NFS setup, etc.). Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `resource_creator_identity` | see `variables.tf` | Yes | The terraform Service Account used to create resources in the destination project. Needs the Editor role and the few admin roles that RAD's set-up script grants in the target project; Owner is not required. (e.g., "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `network_name` | `""` | Yes | Name of the VPC network to use for this deployment. Leave empty to auto-discover a single Services_GCP-managed network. Required when more than one Services_GCP-managed network exists in the project. Not referenced — setting this variable has no effect on deployment in this application module. |
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) by creating a ServiceExport for the application. Allows the service to be consumed from other GKE clusters in the same fleet. Requires the GKE Hub Multi-Cluster Services feature to be enabled on the cluster. Not referenced — setting this variable has no effect on deployment in this application module. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Cluster Selection. Strategy for choosing target cluster. (e.g., 'explicit', 'round-robin', or 'primary') Not referenced — setting this variable has no effect on deployment in this application module. |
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
| `backup_file` | `"backup.sql"` | Yes | Name of the file to import, in the backups bucket. Read only when `enable_backup_import = true`. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | Path to the directory containing initialisation and utility scripts. Defaults to the module's built-in scripts directory when left blank. Override when providing custom scripts from a wrapper module. Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_module` | `""` | Yes | Select a pre-configured application module for automatic configuration. Leave empty or null for manual configuration. When using a module, container image, port, database type, resource limits, and other settings are automatically configured. You can still override any module value by explicitly setting the corresponding variable. Not referenced — setting this variable has no effect on deployment in this application module. |
| `description` | `"Create Healthchecks Database and User"` | Yes | Brief description of the Healthchecks deployment's purpose. Populates the GKE workload description field and platform documentation. (e.g., 'Healthchecks Web Application on GKE Autopilot') Not referenced — setting this variable has no effect on deployment in this application module. |
| `db_name` | `"healthchecks"` | Yes | Name of the PostgreSQL database to create within the Cloud SQL instance for Healthchecks. Injected into Healthchecks as the DATABASE_NAME environment variable. (e.g., 'healthchecks', 'healthchecks_prod') Not referenced — setting this variable has no effect on deployment in this application module. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"healthchecks"` | Yes | Username of the PostgreSQL database user created for Healthchecks. Injected into the Healthchecks application as the DATABASE_USER environment variable. (e.g., 'healthchecks', 'healthchecks_svc') Not referenced — setting this variable has no effect on deployment in this application module. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each Healthchecks container instance. Specified in millicores (e.g., '1000m' = 1 vCPU) or whole numbers (e.g., '2'). Increase for compute-intensive views, background tasks, or high request concurrency. (e.g., '1000m', '2000m') Not referenced — setting this variable has no effect on deployment in this application module. |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to each Healthchecks container instance. Specified in Mi or Gi (e.g., '512Mi', '1Gi'). Healthchecks applications with large datasets or ORM-heavy queries may require 2Gi or more. (e.g., '1Gi', '2Gi') Not referenced — setting this variable has no effect on deployment in this application module. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators and users see, set the administrator and sender addresses, and pin the Healthchecks version |
| Lab 4 — Runtime & Scaling | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic |
| Lab 7 — StatefulSet / PVC | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read |
| Lab 9 — Reliability | Keep the app available during node upgrades with a PodDisruptionBudget and spread replicas across zones |
| Lab 10 — Observability | Move Healthchecks's probes to a path that answers a literal 200 (it also drives the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Chain your own Jobs after Healthchecks's `db-init` and `admin-bootstrap`, add a scheduled CronJob that pings a check, and a sibling service |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Move the shared NFS mount (which Healthchecks itself does not use) and prove files on it survive a restart |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Turn Redis on and see exactly which variables reach the pod — and that Healthchecks reads none of them |
| Lab 16 — Database Backend | See which database settings really name Healthchecks's database, add extensions and env-var aliases, and run a real password rotation |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see which file a restore actually reads |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the Healthchecks database |
| Lab 19 — Access & Networking | Inspect the Gateway API load balancer Healthchecks already runs behind, move it to your own domain (which moves every ping URL), and control its static IP |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of Healthchecks with IAP, and see why it breaks pinging |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
