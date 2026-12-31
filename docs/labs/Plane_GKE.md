---
title: "Plane on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Plane on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Plane on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Plane_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the first
deploy and the Gateway certificate; each feature lab 15–40 minutes; every lab end to end about
9–10 hours.

Plane is an open-source project-management tool: workspaces, projects, issues, cycles and
modules, in a web UI and a REST API. The **Plane on GKE Autopilot** module deploys it as a
Kubernetes Deployment on the shared GKE Autopilot cluster, backed by Cloud SQL for PostgreSQL 15
through a Cloud SQL Auth Proxy sidecar, with a Gateway, a Google-managed certificate and a
`nip.io` hostname in front. It is a thin wrapper. The Plane-specific pieces come from the shared
Plane application configuration:

- a custom image built `FROM makeplane/plane-aio-community` (the tag `v1.5.3` when
  `application_version` is `latest`). It is Plane's **all-in-one** image: one container runs the
  web front ends, the Django API with Gunicorn, the live server, the Celery workers and Celery
  beat under supervisord, with Caddy in front listening on port **80**. The module adds a
  start-up script that composes `DATABASE_URL`, `REDIS_URL` and `AMQP_URL` from the platform's
  variables, sets Plane's public URL from the platform-resolved `GKE_SERVICE_URL`, and hands over
  to the image's own `/app/start.sh`;
- **RabbitMQ**, Plane's Celery broker, as a sibling service named `mq`
  (`rabbitmq:3.13-management-alpine`, 0.5 vCPU / 512 MiB, exactly one replica), reached at
  `<service>-mq.<namespace>.svc.cluster.local:5672`. It keeps its queues on the pod's temporary
  disk;
- Redis, reached through the Redis server the shared NFS VM runs (Plane reads it as `REDIS_URL`);
- two initialization jobs, `db-init` (creates the role and the database) and `migrate` (runs
  Plane's Django migrations to completion, then creates the first instance administrator);
- four generated secrets: the first password of the administrator `admin@example.com`, Django's
  `SECRET_KEY`, the live server's `LIVE_SERVER_SECRET_KEY`, and
  the RabbitMQ password shared by the app and `mq`.

Everything else — networking, secrets, jobs, backups, security and monitoring — comes from the
App_GKE foundation. **File uploads are off by default**, so attachments and pictures are refused
until you set `enable_file_uploads = true` (Lab 5). Issues, projects and cycles work without them.

This lab is about operating the **GKE module and the Google Cloud platform**, not Plane's
project-management features. It is many labs in one: everyone deploys and verifies a baseline,
then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as Plane's instance administrator. Everyone does this.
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
| Task 1 | 1 | Deploy Plane with defaults, sign in as the instance administrator, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see, pin the Plane release, and understand which identity fields are immutable | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the pod, see why more than one Plane replica duplicates the scheduler, and learn which runtime settings take effect only at creation | 30 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, switch on file uploads, and see what wins over the module's values | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Shape the Service, the grace period and the rollout strategy, and lock the namespace down with a NetworkPolicy without cutting Plane off from RabbitMQ | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Understand what a StatefulSet with a per-pod disk would and would not give Plane | 15 min | No (read-only) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Find which probe variables are live (they are in Group 14), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Read the `db-init` → `migrate` chain and the `mq` sibling, and add jobs, a CronJob and a sibling of your own without losing them | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | See that Plane writes nothing to the NFS share and why it must stay mounted anyway | 15 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Read the storage wiring, mount a bucket into the pod with GCS Fuse, and tune the live probes this group carries | 30 min | Small (bucket, KMS key) | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Find Plane's database and credentials, add env-var aliases, and run an automatic password rotation end to end | 30 min | Small | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see which file a restore reads | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the app database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the Gateway, `nip.io` HTTPS certificate and static IP the baseline runs behind, then move it to your own domain | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of Plane with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Attach a Cloud Armor WAF, and see where Plane's `REDIS_URL` comes from and what `redis_auth` does to it | 35 min | Yes (Armor policy) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Plane from the RAD platform, sign in as its instance administrator, and locate every
  resource it provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL,
  Redis/NFS, Artifact Registry, and shared service accounts this module depends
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
export APP="plane"              # application_name (Group 3) — change if you chose another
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

What the defaults give you: one Plane pod (2 vCPU / 4 GiB) with an HPA whose floor and ceiling
are both 1 (every pod runs Plane's task scheduler, so the default is one pod); a Deployment with the `Recreate` update strategy (because NFS is mounted at `/mnt/nfs`); a
Cloud SQL Auth Proxy sidecar, so Plane reaches PostgreSQL on `127.0.0.1`; the `mq` RabbitMQ
Deployment and Service; a Gateway with a reserved global IP, a Google-managed certificate and a
`<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); a PostgreSQL database
and user named after the service; the three Plane secrets and the database password in Secret
Manager; the `gcs-<service>-storage` bucket (created, not mounted) and the foundation's
`gcs-<service>-backups`; a nightly database-export CronJob; and `REDIS_URL` pointing at the Redis
server on the NFS VM.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Plane (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. If a Plane deployment already runs on the same tenant in this project — including the Cloud Run variant, which shares the tenant's names — set `tenant_id` to something distinct and update `TENANT` in your shell variables. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   Plane image with Cloud Build, creates the secrets, the namespace, the Kubernetes Secrets
   synced from Secret Manager and the buckets, and runs the one-shot jobs: the foundation's
   `nfs-setup` and `db-create`, then Plane's `db-init` and `migrate`. It creates the Plane
   Deployment, the `mq` Deployment and the Gateway. The startup probe allows about five and a
   half minutes for the all-in-one container to answer `/health`. A first deploy takes roughly
   **25–40 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

   > Both Plane jobs have `execute_on_apply = true`, so Terraform waits for them and creates the
   > Plane Deployment only after `migrate` has finished.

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

   Expect `deploy/$SERVICE` (pod 2/2) and `deploy/$SERVICE-mq`, Services for both, Jobs
   `…-db-init` and `…-migrate` complete, and the export CronJob. The Gateway is the only public
   entry point: with it on, the Plane Service is created as `ClusterIP` even though `service_type`
   defaults to `LoadBalancer`. A fresh Gateway can return `404`/`502` or refuse TLS for 5–15
   minutes after it reports `PROGRAMMED`, and the `nip.io` certificate typically takes 10–60
   minutes to become `ACTIVE`; wait before diagnosing anything.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm Plane is up through the Gateway. `/health` is the probe path and therefore the
   Gateway's health check, which needs a literal 200:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"     # the probe path
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"           # expect 200
   ```

   The earlier record shows `/` answering **200**.

2. Check what Plane actually runs with. The pod spec carries the platform's values; the start-up
   script rewrites some of them, so read the running process too:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo WEB_URL=$WEB_URL; echo GKE_SERVICE_URL=$GKE_SERVICE_URL; echo DB_HOST=$DB_HOST; echo REDIS_HOST=$REDIS_HOST NFS=$NFS_SERVER_IP; echo RABBITMQ_HOST=$RABBITMQ_HOST'
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     "tr '\0' '\n' < /proc/1/environ | grep -E '^(WEB_URL|DOMAIN_NAME|REDIS_URL)=|^AMQP_URL=amqp://plane:' | sed 's#plane:[^@]*@#plane:***@#'"
   ```

   Expected, read from the code: in the pod spec, `WEB_URL` is the in-cluster address
   `http://<service>.<namespace>.svc.cluster.local` while `GKE_SERVICE_URL` is
   `https://<ip-with-dashes>.nip.io`; `DB_HOST=127.0.0.1` (the proxy sidecar); `REDIS_HOST` equal
   to `NFS_SERVER_IP`; `RABBITMQ_HOST=<service>-mq.<namespace>.svc.cluster.local`. In the running
   process `WEB_URL` and `DOMAIN_NAME` follow `GKE_SERVICE_URL` (an earlier finding), `REDIS_URL` is
   `redis://<NFS VM IP>:6379`, and `AMQP_URL` points at the `mq` Service, vhost `plane`. `kubectl exec`
   on `$WL` (the Deployment) picks one of its pods for you.

3. **Sign in as the instance administrator.** The `migrate` job creates the instance administrator
   `admin@example.com` with a generated password before the Plane Deployment is created. The
   deployment's **Outputs** show `admin_password_secret`, the name of the Secret Manager secret
   that holds it:

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Open `$URL/god-mode/` in a browser — Plane's instance-admin panel — and sign in with that
   password. Then open `$URL/`, sign in with the same account, and create a workspace and a project
   with one issue. You can then change the password in Plane.

   The module patches Plane's proxy so `/god-mode` without the trailing slash redirects (308) to
   `/god-mode/`. The earlier record does not include this sign-in; it is read from the code.

4. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~plane" --format="value(name)"
   # the DB password plus …-plane-key, …-plane-live-key, …-plane-rabbitmq-password and …-plane-admin-password
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get deploy,svc -n "$NS" | grep -- "-mq"
   ```

   **Do not rotate the `…-plane-key` secret** casually: it is Plane's Django `SECRET_KEY`; a new
   one signs every user out.

5. **Uploads.** Try attaching a file to your issue. Expect it to fail: the S3 client has no
   credentials GCS accepts (Overview). Lab 5 shows how to supply them.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Identity (Group 2)

> **Objective:** Send monitoring alerts to named people and apply cost-attribution labels to every resource the module creates.

**You will:** add `support_users` and see the notification channels, default alerts and GKE dashboard appear · add `resource_labels` and confirm they land on an **already existing** namespace, Deployment and bucket.
**Time:** 15 min · **Cost:** none beyond alert/dashboard objects · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users to be granted access to the Google Cloud project and monitoring alerts. (e.g., ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources. (e.g., &#123; env = "prod", team = "engineering" }) |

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
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "Plane"
```

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard named after `display_name` (`Plane - Document Management System …`). Google sends a verification email to new notification addresses.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/health" >/dev/null; done`) to see request and CPU panels move.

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

> **Objective:** Change what operators see about Plane without disturbing any resource name, pin the Plane release the image is built from, and know which identity field must never change.

**You will:** set a display name and description and find where they surface · pin
`application_version` and trace the build and rollout · understand why `application_name` is
fixed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"plane"` | **No** | Internal identifier for the application. Must be lowercase, start with a letter, and contain no spaces. (e.g., 'plane', 'plane-prod') |
| `display_name` | `"Plane - Project Management"` | Yes | Human-readable name for the application. Shown in the platform UI. (e.g., 'Plane PM') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Plane - Open-source project management tool') |
| `application_version` | `"v1.5.3"` | Yes | Plane release to run, as an exact tag of its image. 'latest' means the tested release 'v1.5.3', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. A moving tag such as 'stable' follows every new release without a test and is not recommended. |

**What each setting really does in this module.**

- `display_name` names the deployment's monitoring dashboard; `description` is recorded on the
  workload. `application_display_name` and `application_description` (Appendix) are not forwarded
  and change nothing.
- `application_version` chooses the Plane release. The Plane configuration passes it to the
  Dockerfile as the build argument `APPLICATION_VERSION`, which the `FROM` line uses:
  `makeplane/plane-aio-community:<version>`. The default is `v1.5.3`, and `latest` is also
  translated to `v1.5.3`, an exact release. It is also the image tag, and a change triggers a build
  and a rollout.

#### Step 1 — Configure

```hcl
display_name        = "Plane GKE (lab)"               # shows up in the dashboard title
description         = "Plane GKE lab walkthrough"
application_version = "<a Plane release tag>"         # an exact tag published for plane-aio-community
```

Choose a tag that exists on Docker Hub for `makeplane/plane-aio-community`; the default
`v1.5.3` is the tested release.

#### Step 2 — Apply

**Update**. The dashboard is updated in place; the version change runs a Cloud Build build and
replaces the Plane pod (with `Recreate`, the old pod stops first). ~8–12 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Plane GKE (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # …/plane:<your tag>
```

The build log's `FROM` step (Cloud Build → History) names `makeplane/plane-aio-community:<your tag>`.
Custom images are pulled with `imagePullPolicy: Always`, so a rebuilt image under a reused tag is
still pulled.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded
  in every resource name, including the storage bucket, the secrets and the `mq` service.
- The moving tag `stable` can still be set by hand, but then any rebuild can pick up a newer
  Plane, whose migrations then run against your database. Take a backup (Lab 17) before any
  version change, and keep an exact release for anything you care about. The
  `Recreate` strategy also means a short outage on each rollout.

#### Revert

```hcl
display_name        = "Plane - Project Management"
description         = "Plane - Open-source project management tool (Jira/Linear alternative) for issues, cycles, modules and roadmaps"
application_version = "v1.5.3"     # the default, an exact release
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Size the Plane pod, understand why more than one Plane replica duplicates its scheduler, and learn which runtime settings are applied only when the workload is created.

**You will:** read the HPA and the pod's real size · change the size of the pod and see it replaced · lengthen the load-balancer timeout · see the plan refuse VPA with a minimum above 1.
**Time:** 30 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Set to 1 or more to ensure Plane is always available. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas. Acts as a cost ceiling. Must be >= min_instance_count. Default 1: every container runs Plane's task scheduler (beat), so with more than one each periodic task runs once per container. Raise it only if you accept that. (e.g., 1) |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar into the GKE pod, enabling secure Unix socket connections to Cloud SQL. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit for each container instance. (e.g., '2000m' = 2 vCPU) |
| `memory_limit` | `"4Gi"` | Yes | Memory limit for each container instance. (e.g., '4Gi') |
| `container_port` | `80` | Yes | TCP port that Plane's internal reverse proxy (Caddy) listens on inside the all-in-one container. Defaults to 80. |
| `enable_pod_disruption_budget` | `false` | Yes | Creates a PodDisruptionBudget to ensure minimum pod availability during node maintenance. |
| `pdb_min_available` | `1` | Yes | Minimum number of pods that must remain available during disruptions. Only used when enable_pod_disruption_budget is true. (e.g., 1) |

**Module-specific notes.** On this module `cpu_limit` and `memory_limit` are the live size
settings; they reach the pod through the Plane configuration, and the foundation's
`container_resources` (a platform-wiring variable here) is ignored. `container_port` must stay
`80`, where Caddy listens. `enable_pod_disruption_budget` creates a PodDisruptionBudget
(`<PREFIX>-pdb`) requiring `pdb_min_available` pods during voluntary disruptions; the foundation
creates it only while `max_instance_count` is above 1, so not with the default of 1. The `mq` Deployment's size and its single
replica are fixed in the wrapper.

**More than one Plane pod duplicates the scheduler, so the default is one
(`max_instance_count = 1`).** Every Plane
pod runs its own Celery workers **and its own Celery beat**. Sessions and data are shared
(PostgreSQL), and all pods share the one `mq` broker, so extra workers are fine — but from the
code, each extra pod also sends every periodic task again (an earlier measurement counted one
`stack_email_notification` every five minutes with one pod). With a higher ceiling the HPA adds
pods under CPU load, so this would happen without anyone changing a setting again. Not measured.
Raise `max_instance_count` only if you accept that (duplicate notifications are the likely
symptom).

#### Step 1 — Configure

```hcl
max_instance_count = 1          # the default — one Plane pod: one scheduler
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
cpu_limit          = "3000m"    # the pod is replaced with this size (see Verify)
memory_limit       = "6Gi"
```

#### Step 2 — Apply

**Update**. The HPA is updated in place; the Gateway backend policy picks up the timeout. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600

# The size of the running pod
kubectl get "$WL" -n "$NS" -o custom-columns=\
"CPU_LIM:.spec.template.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.template.spec.containers[0].resources.limits.memory"
```

Expected: the HPA shows a maximum of 1 and the timeout is 600. The resource columns show the sizes you set (Autopilot can round a size up to one it allows): the pods are replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`); the linked record is older.*

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` while `min_instance_count = 2`. The update fails at plan with *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. With `min_instance_count = 1` it applies, `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`, and `kubectl get hpa -n "$NS"` shows **No resources found**.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- `enable_cloudsql_volume` must stay `true`: it is the proxy sidecar Plane reaches the database through (`DB_HOST=127.0.0.1`).
- With the `Recreate` strategy (NFS mounted), a rollout stops every pod before starting new ones, so a PodDisruptionBudget protects against node drains, not against your own rollouts.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.

#### Revert

```hcl
max_instance_count = 1          # the default
timeout_seconds    = 300
cpu_limit          = "2000m"
memory_limit       = "4Gi"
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
| `environment_variables` | `{}` | Yes | Static environment variables for the Plane application as key-value pairs. (e.g., &#123;LOG_LEVEL='INFO', WEB_API_CORS_ALLOW_ORIGINS='*'}). |
| `secret_environment_variables` | `{}` | Yes | Environment variables from Secret Manager. Map environment variable name to Secret Manager secret name. (e.g., &#123;OPENAI_API_KEY='my-openai-key'}). |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. (e.g., '2592000s' for 30 days) |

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

Plane ignores the `LAB_*` variables; they only show the mechanism. A value you set in
`environment_variables` replaces the Plane configuration's own value for the same name — with
one exception: the start-up script resets `WEB_URL`, `CORS_ALLOWED_ORIGINS` and `DOMAIN_NAME`
from `GKE_SERVICE_URL` on every start, so setting those here has no effect. `DATABASE_URL`,
`REDIS_URL` and `AMQP_URL` set here are used as they are (the script composes each only when it
is unset).

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting.

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `secret_rotation_period` does not rotate anything — it only schedules notifications.
- Rotated values reach the Kubernetes Secret in ~2 minutes but reach the **pod** only on restart.

#### Uploads: letting people attach files

Uploads are off by default. Try to attach a file to an issue first: Plane reports an error. Then set

```hcl
enable_file_uploads = true
```

and apply. The module makes one service account (`plane-files-…`) and one storage key for it. That
account can use the bucket `gcs-$SERVICE-storage` and nothing else. Attach the file again and look at it
in the bucket:

```bash
gcloud storage ls "gs://gcs-$SERVICE-storage/**" --project="$PROJECT"
gcloud storage hmac list --project="$PROJECT" --format="value(serviceAccountEmail,state)"
```

**The key does not expire.** It stands in Secret Manager and in the deployment's state. To replace it,
switch the setting off, apply, switch it on and apply; files cannot be opened in between.

#### Revert

```hcl
enable_file_uploads          = false
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Then delete the lab secret: `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — GKE Backend Config (Group 6)

> **Objective:** Shape how the workload is exposed inside the cluster and how it rolls out, and isolate the namespace with a NetworkPolicy without cutting off real traffic.

**You will:** switch session affinity · set the grace period and rollout timeout · enable network segmentation and prove Plane still serves and still reaches its database, Redis and RabbitMQ.
**Time:** 30 min · **Cost:** none · **Prerequisites / external setup:** service mesh requires Cloud Service Mesh on the cluster and is not available in RAD-managed projects; the `prereq_*` CIDRs only apply to an inline cluster (not this lab's foundation path).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type: 'ClusterIP' (internal only), 'LoadBalancer' (external access), or 'NodePort'. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. |
| `workload_type` | `null` | **No** | Kubernetes workload type: 'Deployment' (stateless) or 'StatefulSet' (stateful). |
| `termination_grace_period_seconds` | `60` | Yes | Number of seconds Kubernetes waits after SIGTERM before forcibly terminating the container. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation, restricting pod-to-pod traffic. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover a Services_GCP-managed cluster. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment resources. Leave empty to auto-generate from application_name and tenant_id. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | Session affinity mode: 'ClientIP' to route requests from the same client to the same pod, or 'None' for round-robin. |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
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
# one port to 80, sessionAffinity None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic, the DB and Redis still work
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"                    # 200 through the Gateway
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,socket; s=socket.create_connection((os.environ['REDIS_HOST'],int(os.environ['REDIS_PORT'])),5); print('redis reachable')"
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,socket; s=socket.create_connection((os.environ['RABBITMQ_HOST'],5672),5); print('rabbitmq reachable')"
```

The NetworkPolicy explicitly allows the load balancer and health-check ranges, client traffic on the container port (an L4 load balancer preserves the client IP), DNS, HTTPS to Google APIs, egress to the real Cloud SQL private IP and to the Redis host, and all
traffic between pods in the namespace — which is what keeps Plane and `mq` talking. Running
`python3` inside the Plane container assumes the image's Python (Plane's API is Django) is on the
path; it was not checked for this guide.

#### Explore further

- `deployment_strategy` is forwarded to the foundation since 2026-11-18 (the baseline predates it). Setting `"RollingUpdate"` makes two Plane pods overlap during a rollout — two schedulers for a short while (Lab 4). The inferred `Recreate` avoids that.
- `service_type` matters only with the Gateway off (Lab 19): while the Gateway is on, the Service is `ClusterIP` whatever you set. A `kubectl port-forward` reaches Plane, but Plane's `WEB_URL` still names the Gateway address, so use it for the API or a health check, not for signing in.
- `namespace_name = "lab-shared"` (on a fresh deployment) places the app in a namespace you name; `NS` and `SERVICE` then differ.

#### Watch out for

- Enable segmentation only after mapping the app's real traffic. The module covers DB, Redis, DNS, Google APIs, the LB and the namespace itself; anything else (an SMTP server on 587, a webhook target on a non-443 port, another namespace) is blocked.
- `extra_service_ports` is declared on this module but **not forwarded**, so it changes nothing here.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---


---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Understand what switching Plane to a StatefulSet with a per-pod disk would and would not give it, before you spend a disk on it.

**You will:** find where Plane's state actually lives · see why the default mount path would give
a disk nothing writes to · read the plan guards around the workload type.
**Time:** 15 min · **Cost:** none (read-only) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Enable Persistent Volume Claim for StatefulSet. Only used when workload_type is 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Only used when stateful_pvc_enabled is true. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Filesystem path inside each pod container where the per-pod PVC is mounted. (e.g., '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. Leave null to use the cluster's default. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created, updated, and deleted in the StatefulSet. Use 'OrderedReady' to start and stop pods sequentially. Use 'Parallel' to start all pods simultaneously. Defaults to 'OrderedReady' when null. |
| `stateful_update_strategy` | `null` | Yes | Update strategy for StatefulSet. Use 'RollingUpdate' to automatically replace pods one at a time. Use 'OnDelete' to update pods only when manually deleted. Defaults to 'RollingUpdate' when null. |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Kubernetes will chown the PVC mount to this GID on attach. Set to 0 to leave fsGroup unset. |

**Plane has nothing to put on a per-pod disk.** Its durable state is in PostgreSQL (workspaces,
projects, issues) and, once uploads are configured (Lab 5), in the `storage` bucket through S3.
The `mq` broker runs in its own Deployment, not in the Plane pod, so a disk on the Plane
workload would not make the queues durable either. And `stateful_pvc_mount_path` defaults to
`/data`, which is not a Plane path: with it, a StatefulSet would provision and mount a disk that
nothing writes to. The module's own description of `stateful_pvc_enabled` makes no Plane-specific
claim. An earlier run used the default Deployment.

#### Step 1 — Configure

Nothing to apply. Read what the pod writes locally:

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h / /mnt/nfs; ls /data 2>/dev/null || echo "no /data"'
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.volumes[*]}{.name}{"\n"}{end}'
```

#### Step 2 — Apply

No update.

#### Step 3 — Verify

Expected: `/` is the container's overlay, `/mnt/nfs` the NFS share (empty, Lab 13), no `/data`,
and volumes for the NFS share, the synced secrets and the proxy's socket — no persistent disk.
StatefulSet conversion and the PVC guards are Foundation code, verified on
App_GKE.

#### Explore further

- **Read the guards without applying them:** `stateful_pvc_enabled = true` with
  `workload_type = "Deployment"` fails the plan, and `stateful_pvc_mount_path = "/mnt/nfs"` with
  NFS on fails it too (two volumes at one path).
- **What a StatefulSet would cost Plane.** Switching `workload_type` destroys the Deployment and
  creates a StatefulSet (a short outage), and each replica gets its own disk, kept even after you
  scale to zero — for no data Plane keeps there.

#### Watch out for

- If you do try it, set `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD): the default SSD class draws
  the small regional `SSD_TOTAL_GB` quota, and deleting the StatefulSet does **not** delete the
  PVC.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug); run **Update** again unchanged.

#### Revert

Nothing to revert.

---

### Lab 10 — Observability (Group 10)

> **Objective:** Add synthetic and metric-based monitoring, and learn which probe settings in this group are inert on this module.

**You will:** create an uptime check against the `nip.io` host · add a custom alert policy · see
that `startup_probe_config` and `health_check_config` change nothing here.
**Time:** 20 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**Which probe settings are live.** On this module the pod's probes, and the Gateway health check
that mirrors them, come from `liveness_probe` and `startup_probe` through the Plane configuration — and on this
module those two variables are tagged into **Group 14** (Cloud Storage) on the form, not this
group, so look for them in Lab 14. `startup_probe_config` and `health_check_config` in this group are **not
used**, whatever their descriptions say; editing them applies green and changes nothing.

#### Step 1 — Configure

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/health"         # the probe path
  check_interval = "60s"           # note the field name: check_interval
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

**Update**. An uptime check and an alert policy are created; no rollout. ~3–5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <ip-with-dashes>.nip.io   /health   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.

#### Explore further

- Set `health_check_config = { enabled = true, path = "/nope" }` and apply: the pod's probes and
  the `HealthCheckPolicy` stay on `/health` (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}'`).
  Put it back afterwards.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host; the baseline's
  Gateway with `enable_custom_domain = true` qualifies.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped
  without an error and the default is used.
- `/health` proves Caddy and the API answer, not that Celery beat or `mq` are working; the
  scheduler's log lines (Task 4) are the evidence for those.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Read the `db-init` → `migrate` chain and the `mq` sibling the module supplies, and add Jobs, a CronJob and a sibling service of your own without losing them.

**You will:** read the default jobs and the broker service · chain a job after them · add a CronJob and run it on demand · add an `nginx` sibling next to `mq`.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks (e.g., database setup). Plane runs its own migrations on startup; use this for additional tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy. |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside Plane. Removing an entry that has a persistent_volume deletes that disk with its data. |

**What the module runs by default.**

- `db-init` — image `postgres:15-alpine`, script `db-init.sh` from the Plane configuration. It
  creates the role or resets its password to the current secret, grants the role to `postgres`,
  creates or re-owns the database, and grants the role all on the `public` schema. Its `EXIT`
  trap tells the proxy sidecar to shut down (retried), so the Job reaches `Complete`.
- `migrate` — Plane's own image, `/platform-entrypoint.sh migrate-only`, 1 vCPU / 1 GiB,
  `depends_on_jobs = ["db-init"]`, running Plane's Django migrator to completion and then creating the first instance administrator if there is none.
- `mq` — not a job but an `additional_services` entry: RabbitMQ, one replica, port 5672, its
  password from the Plane RabbitMQ secret. **Your `additional_services` are added after it**, so
  passing a list does not remove `mq`.

**Jobs you pass run alongside both defaults.** The foundation merges the jobs by name, so a job
named `db-init` or `migrate` replaces the built-in one. A `migrate` job of your own also needs
`secret_env_vars = { ADMIN_PASSWORD = "<admin_password_secret>" }`, or it cannot create the first
administrator. Pass only your own job, as below. On GKE,
`depends_on_jobs` orders job creation; only `execute_on_apply = true` on the predecessor makes
Terraform wait for it to finish.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {
    name            = "lab-after-migrate"
    image           = "curlimages/curl:8.11.1"
    command         = ["sh", "-c"]
    args            = ["echo after migrate"]
    depends_on_jobs = ["migrate"]
    needs_db        = false           # no Cloud SQL proxy / DB env needed
    needs_secrets   = false
  }
]
cron_jobs = [{
  name     = "lab-cron"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["curl -s -o /dev/null -w 'plane answered %{http_code}' http://<service>.<namespace>.svc.cluster.local/health"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

Put your `$SERVICE` and `$NS` values into the CronJob's URL.

#### Step 2 — Apply

**Update**. New Jobs, a CronJob, a Deployment + Service for `nginx`, and a rollout of the Plane pod
(it gains `NGINX_URL`). ~8–10 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
kubectl logs -n "$NS" job/"$SERVICE"-migrate --all-containers | grep -i "migrate-only"
kubectl get deploy,svc -n "$NS" | grep -E -- "-mq|-nginx"                # both siblings

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # plane answered 200

kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'         # http://<SERVICE>-nginx:80
```

Expected: `db-init`, `migrate` and `lab-after-migrate` all complete, the `migrate` log starting
with the module's `migrate-only mode` line; `mq` still present beside `nginx`. The earlier record
shows the default chain completing on the baseline; the third job and the siblings are yours.

#### Explore further

- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a
  cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.
- `kubectl get deploy "$SERVICE-mq" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].env}'`
  shows `RABBITMQ_DEFAULT_PASS` coming from a Secret, not a literal.

#### Watch out for

- **A job named `db-init` or `migrate` in `initialization_jobs` replaces the built-in one** (above).
- The `mq` broker keeps its queues on the pod's temporary disk: a restart of `mq` loses queued
  tasks (the module's README lists durable queues as a TODO).
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply
  leaves completed Jobs alone.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module
  does not manage them.

#### Revert

```hcl
initialization_jobs = []      # the two default jobs stay
cron_jobs           = []
additional_services = []      # mq stays: it is the module's own
```

---

### Lab 12 — CI/CD (Group 12)

> **Objective:** Switch Binary Authorization on for this app, see what it does and does not do, and understand how the GitHub-triggered Cloud Build pipeline and the Cloud Deploy promotion pipeline are configured.

**You will:** enable Binary Authorization and read back the cluster setting and the project policy · see that the default policy blocks nothing · walk through the CI/CD and Cloud Deploy settings.
**Time:** 20 min for Binary Authorization; +40 min for CI/CD if you have a repo · **Cost:** none for BinAuthz; Cloud Build minutes for CI/CD · **Prerequisites / external setup:** **[External setup required for CI/CD]** a GitHub repository containing a Dockerfile, plus a GitHub Personal Access Token (`repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enable automated Cloud Build trigger for CI/CD. |
| `github_repository_url` | `""` | Yes | GitHub repository URL for automated CI/CD. (e.g., 'https://github.com/username/repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT). Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | GitHub App installation ID. (e.g., '12345678') |
| `cicd_trigger_config` | see `variables.tf` | Yes | Cloud Build trigger configuration for automated CI/CD pipeline. |
| `enable_cloud_deploy` | `false` | **No** | Enable Google Cloud Deploy for a managed Dev → Staging → Prod promotion pipeline. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of Cloud Deploy pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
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

> **Objective:** See that Plane writes nothing to the NFS share, and why the share must stay mounted anyway.

**You will:** list the empty share · compare `NFS_SERVER_IP` with `REDIS_HOST` · read the plan
guard that ties Redis to NFS.
**Time:** 15 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod. Required when enable_redis is true with no external redis_host. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover or create one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**Why Plane has NFS on at all.** Plane stores nothing on the share: its data is in PostgreSQL and
(once uploads are configured) in the `storage` bucket. `enable_nfs` is on because the NFS VM also
runs the Redis server Plane uses: `REDIS_HOST` names `NFS_SERVER_IP`. An earlier run found
`/mnt/nfs` mounted (nfs4) and holding **zero** files, and kept it for exactly this reason. An empty
share here is expected, not waste. `nfs_instance_name` and `nfs_instance_base_name` pick the NFS
server; leave both at their defaults on a `Services_GCP` foundation. With NFS mounted, the
foundation infers the `Recreate` rollout strategy (Lab 6).

#### Step 1 — Configure

Nothing to apply. Read the share and the Redis wiring:

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /mnt/nfs; ls -A /mnt/nfs | wc -l'
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # same IP
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" \
  --format="table(name,status,networkInterfaces[0].networkIP)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'                          # Recreate
```

#### Step 2 — Apply

No update.

#### Step 3 — Verify

Expected: an NFS filesystem at `/mnt/nfs` with nothing (or nearly nothing) in it; `REDIS_HOST`
equal to `NFS_SERVER_IP` and to the NFS VM's internal IP; `Recreate`. NFS mounting and discovery
are Foundation code, verified on Odoo_GKE; the empty share
and the equal IPs are what the earlier record shows.

#### Explore further

- **The plan guard.** `enable_redis = true` with no `redis_host` and `enable_nfs = false` fails the
  plan **only when no NFS server is discoverable**; with a `Services_GCP` NFS server present it
  passes. Point `redis_host` at a Memorystore instance before you consider turning NFS off.

#### Watch out for

- **Do not turn `enable_nfs` off to "reclaim" the empty share** while Redis depends on the NFS VM.
- If you do mount the share somewhere else (`nfs_mount_path`), nothing in Plane follows it; it
  only matters to your own tooling.

#### Revert

Nothing to revert.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Read the storage wiring Plane's S3 client uses, add a bucket and a GCS Fuse mount, and tune the live probes — which this module puts in this group — that also drive the Gateway health check.

**You will:** read the storage bucket and S3 settings · add an `assets` bucket and mount it · write
from the pod and find it in the bucket · lengthen the startup probe and read it back.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | see `variables.tf` | **No** | Cloud Storage buckets to create. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and enables CMEK encryption on all storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables at-rest encryption of container images with a customer-managed key. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration for Plane. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration for Plane. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

**Where Plane's files go.** Plane stores attachments through its S3 client:
`AWS_S3_BUCKET_NAME = gcs-<service>-storage`, `AWS_S3_ENDPOINT_URL =
https://storage.googleapis.com`. The module creates that bucket (`public_access_prevention =
"inherited"`, `force_destroy = true`) but does not mount it, and uploads fail until you supply S3
credentials (Lab 5). The Plane configuration supplies **no** GCS mount of its own, so a
`gcs_volumes` list adds mounts and displaces nothing.

**`liveness_probe` and `startup_probe` are the live probe settings, and they are in this group.**
They reach the pod through the Plane configuration, and the foundation mirrors `liveness_probe`
into the Gateway's `HealthCheckPolicy`, which needs a literal 200. Both default to HTTP on
`/health`: startup after 30 s, every 10 s, 30 failures allowed (about five and a half minutes);
liveness every 30 s, three failures. The registry-retention settings and
`enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry
owns its own policy.

#### Step 1 — Configure

First find the user the app runs as; the GKE Fuse driver does not default to a writable owner for a
non-root process:

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- id        # use these uid/gid values below
```

```hcl
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets; the storage bucket stays regardless
  versioning_enabled = true
}]
gcs_volumes = [{
  name = "assets", bucket_name = "", mount_path = "/srv/gcs", readonly = false   # bucket derived from name_suffix
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s", "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
startup_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 60   # ~10 min for a slow upgrade
}
```

#### Step 2 — Apply

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket
and possibly a KMS key are created, and the pod is recreated with the mount. ~8 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/gcs among the mounts
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe.failureThreshold}{"\n"}'   # 60
kubectl get healthcheckpolicy -n "$NS" -o yaml | grep -A3 requestPath       # /health — follows liveness_probe

gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key)"                  # versioning enabled, a storage-key
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves it.

#### Explore further

- Upload a file from your shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) and
  list it from the pod after the stat cache expires (60 s).
- Read the S3 settings Plane uses: `kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $AWS_S3_BUCKET_NAME $AWS_S3_ENDPOINT_URL'`.

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry
  you added deletes that bucket **with its contents**. The `storage` bucket is the Plane
  configuration's and is not affected by this list — but it is itself `force_destroy`, so it goes
  with the deployment (Task 6).
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- A liveness path that answers 3xx or 204 keeps kubelet happy but leaves the Gateway serving 503.
  Keep `/health`.

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
startup_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30
}
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** find Plane's PostgreSQL identity, expose it under extra env-var names, and rotate its password without breaking Plane.

**You will:** read the database name, user and host inside the pod · add `LAB_DB_*` aliases ·
enable automatic rotation and run one rotation end to end.
**Time:** 40 min · **Cost:** small (a Cloud Run job and Eventarc trigger for rotation) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database user password. Valid range: 16–64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `db_name` | `"plane_db"` | Yes | Name of the database to create within the Cloud SQL PostgreSQL instance. (e.g., 'plane_db') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"plane_user"` | Yes | Username of the database user created for the Plane application. (e.g., 'plane_user') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_mysql_plugins` | `false` | Yes | Enable automatic installation of MySQL plugins. Only applicable when using MySQL databases. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the application. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What each setting really does here.** Plane needs no aliases: its start-up script builds
`DATABASE_URL` (and the `POSTGRES_*` variables) from the canonical `DB_IP` or `DB_HOST`,
`DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD`, with `sslmode=disable` for the proxy sidecar
on `127.0.0.1` and `sslmode=require` for any other host. It composes `DATABASE_URL` only when it
is unset, so a `DATABASE_URL` you set in Lab 5 wins. The five `db_*_env_var_name` settings add
extra copies under other names for tools that expect them. `db_name` and `db_user` do not name
anything: the database and user are always named after the service (hyphens become
underscores). `enable_mysql_plugins` and `mysql_plugins` apply only to MySQL; Plane needs
PostgreSQL.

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
and restarts Plane with the alias env vars. 8–15 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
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

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart Plane so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"                                   # 200
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "password authentication|OperationalError"   # nothing
```

Sign in and open your Task 2 project's issues — that reads the database.

#### Explore further

- Set `db_name = "labdb"` and apply: `kubectl exec … printenv DB_NAME` is unchanged.

#### Watch out for

- **Restart after a rotation.** The running pod keeps the password it started with, and so does
  the `DATABASE_URL` the start-up script built from it. Plane's `migrate` job also reads the
  password, so let a rotation finish before any update that re-runs jobs.
- **Do not change `database_password_length` on a running deployment.** It writes a new password
  to Secret Manager while the database keeps the old one; connections fail until the database job
  is re-run (Task 3). Rotation is the supported way to change the password.

#### Revert

`enable_auto_password_rotation = false` (the job and trigger are deleted; the current password
stays valid) and all five `db_*_env_var_name` back to `""`.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the database export, take a backup on demand, and understand what this module lets you restore.

**You will:** move the backup CronJob schedule and retention · run an export now and find the
file in the backup bucket · see which file a restore reads.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none; a restore needs a dump of your own in the backups bucket.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated database and NFS backups. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Enable automatic import of database backup during deployment. |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"sql"` | Yes | Backup file format. (e.g., 'sql' or 'tar') |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**There is no sample dump for Plane.** `backup_file` names a file inside
`gs://gcs-<SERVICE>-backups/`, and nothing stages one, so turning on `enable_backup_import`
without uploading a dump first gives an import job with no file to read. The restore was not run
on this module.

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

- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`.

#### Watch out for

- The database dump does not include attachments: once uploads are configured (Lab 5) they are
  objects in `gs://gcs-$SERVICE-storage`. Copy that bucket too, from the same moment.
- A dump from a newer Plane release than the one running may not load, and restoring an older
  dump under a newer image makes the next `migrate` job upgrade it.
- RabbitMQ's queues are not backed up: they live on the `mq` pod's temporary disk.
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
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts (without gs:// prefix). |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user instead of application user. |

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
- Use your own tables, not Plane's: Plane's Django migrations own that schema, and a change to
  their tables can make the next `migrate` job fail.

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Then delete the staged bucket (Task 6 lists it too): `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Understand the Gateway the baseline already runs, move Plane to your own domain, and see how Plane's public URL follows it.

**You will:** read the Gateway, certificate and health check · see the one URL Plane uses for
links and CORS · (optionally) add your own domain and watch Plane switch to it.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** the baseline already pays for a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none to read; a domain and the ability to create a DNS `A` record to move it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods. The default 'nfsserver' tag is required for NFS connectivity. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Enable custom domain configuration via Kubernetes Gateway API with SSL certificates. |
| `application_domains` | `[]` | **No** | List of custom domains for the application. (e.g., ['plane.example.com']) |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP for predictable endpoint configuration. Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate from resource prefix. |

**The baseline already has this.** `enable_custom_domain = true` with no `application_domains`
gives a Gateway on a reserved global IP with a certificate for `<ip-with-dashes>.nip.io`. The
foundation injects that address as `GKE_SERVICE_URL`, and Plane's start-up script copies it into
`WEB_URL`, `CORS_ALLOWED_ORIGINS` and `DOMAIN_NAME` on every start. With `application_domains`
set, `GKE_SERVICE_URL` becomes `https://<first domain>`, so Plane follows the **first** domain
and only that one: the `nip.io` host and any further domains are no longer Plane's origin.
Because the script overwrites those three variables, you cannot add origins through
`environment_variables`. `network_tags` changes nothing: the value is computed but never applied
to anything.

#### Step 1 — Configure (own domain only)

```hcl
enable_custom_domain = true
application_domains  = ["plane.<your-domain>"]
reserve_static_ip    = true
```

After the apply, create an `A` record for `plane.<your-domain>` pointing at the Gateway IP.

#### Step 2 — Apply

**Update**. A certificate for your domain is added to the certificate map, and the pod rolls with
the new `GKE_SERVICE_URL`. ~10 minutes, then up to an hour for the certificate.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 14)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health

curl -s -o /dev/null -w "%{http_code}\n" "https://plane.<your-domain>/health"   # 200 once the certificate is ACTIVE
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c "echo \$GKE_SERVICE_URL; tr '\0' '\n' < /proc/1/environ | grep -E '^(WEB_URL|CORS_ALLOWED_ORIGINS|DOMAIN_NAME)='"
```

Expected, from the code: all four values name `plane.<your-domain>`. Then sign in at
`https://plane.<your-domain>/` in a browser. Not tested on this module.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` shows `ClusterIP`
  with no external IP while the Gateway is active.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the
  Gateway — new IP, new `nip.io` host, new certificate — and Plane's URL follows it on the next
  start.

#### Watch out for

- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no
  certificate, and it is not Plane's origin.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the
  Gateway IP; Plane already uses the new domain in the meantime, so the app is unreachable by
  name until it is `ACTIVE`.
- Turning `enable_custom_domain` off removes the Gateway and gives Plane a regional L4 address
  over plain HTTP (`reserve_static_ip = true` keeps it stable), and Plane's URL follows it. Plain
  HTTP sends passwords unencrypted; use it only in a lab.

#### Revert

```hcl
enable_custom_domain  = true
application_domains   = []
static_ip_name        = ""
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
| `enable_iap` | `false` | Yes | Enable Identity-Aware Proxy (IAP) for authentication via Kubernetes Gateway. Requires enable_custom_domain to be true. |
| `iap_authorized_users` | `[]` | Yes | List of user emails authorized to access via IAP. (e.g., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Yes | List of Google Groups authorized to access via IAP. (e.g., ['group:engineering@example.com']). |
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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Plane's own sign-in page. A user not on the list sees an IAP access-denied page.

#### Explore further

- API clients using a Plane token must now pass IAP too; plan for that before enabling it on an
  instance other systems call.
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

### Lab 21 — Redis Cache (Group 21)

> **Objective:** See where Plane's `REDIS_URL` comes from and what setting `redis_auth` does to it, and attach a Cloud Armor WAF to the Gateway.

**You will:** read the injected Redis variables and the URL Plane composes · understand why a
Redis password does not reach Plane today · enable Cloud Armor and prove XSS and SQL-injection
probes are blocked.
**Time:** 35 min · **Cost:** a Cloud Armor policy · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis; the Gateway is already on).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted for administrative access. (e.g., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the load balancer. |
| `enable_redis` | `true` | Yes | Enables Redis as the Plane Celery task queue backend and cache. Required for Plane background task processing. When true and no redis_host is provided, defaults to the NFS server IP. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Leave blank to default to the NFS server IP. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if authentication is not required. Treated as sensitive. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**What Plane uses.** Plane's Celery broker is **RabbitMQ** (the `mq` service), not Redis, whatever
the `enable_redis` description says. Plane reads Redis through `REDIS_URL`. With `redis_auth`
empty, the foundation injects `REDIS_URL = redis://<redis_host or the NFS VM>:<redis_port>`, and
the start-up script keeps it. The shared NFS VM's Redis has no password.

**What `redis_auth` does, read from the code.** Once `redis_auth` is set, the foundation stops
injecting `REDIS_URL` and injects the password as `REDIS_AUTH` from a Kubernetes Secret, expecting
the module to build the URL itself. Plane's start-up script does build `REDIS_URL` when it is
missing — but it takes the password from `REDIS_PASSWORD`, which nothing sets. The result is
`redis://<host>:<port>/0` **without** the password, and a Redis that requires one rejects Plane.
Not tested on this module; until the script reads `REDIS_AUTH`, give Plane a password-protected
Redis by setting the whole URL yourself as a secret
(`secret_environment_variables = { REDIS_URL = "<a secret holding redis://:<password>@<host>:6379/0>" }`),
which the script then leaves alone.

**Two Plane deployments on one tenant share that Redis**, in database 0. Their task queues do not
collide (each has its own `mq`), but anything Plane keeps in Redis is in one keyspace. Not
measured; give a second Plane its own Redis with `redis_host`, or a distinct tenant.

**The Cloud Armor settings** are in this group too. `enable_cloud_armor` creates the module's own
policy, `<SERVICE>-waf-policy`, and attaches it to the Gateway backend (`cloud_armor_policy_name`
is not applied); `admin_ip_ranges` lists source ranges the policy always allows; `enable_cdn`
turns Cloud CDN on for the backend (it cannot be combined with IAP, Lab 20).

#### Step 1 — Configure

```hcl
enable_redis       = true
enable_cloud_armor = true
admin_ip_ranges    = []                  # add "<your-ip>/32" to always allow yourself
```

#### Step 2 — Apply

**Update**. The Cloud Armor policy is created or reused and attached to the backend through the
`GCPBackendPolicy`. ~5 minutes; the rules took about 7 minutes to take effect at the edge in the reference test.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'env | grep -E "^REDIS|^NFS_SERVER_IP"'
# REDIS_HOST = NFS_SERVER_IP, REDIS_PORT=6379, REDIS_URL=redis://<ip>:6379
kubectl get gcpbackendpolicy -n "$NS" -o yaml | grep -i -A2 securityPolicy

curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"                                            # 200
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health?q=%3Cscript%3Ealert(1)%3C/script%3E"        # 403
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health?id=1%27%20OR%20%271%27=%271"                # 403
```

| `redis_auth` | What the Plane pod receives |
|---|---|
| empty (default) | `REDIS_HOST`, `REDIS_PORT`, `REDIS_URL` (no password) — Plane uses `REDIS_URL` |
| set | `REDIS_HOST`, `REDIS_PORT`, `REDIS_AUTH` from a Kubernetes Secret — **no `REDIS_URL`**; the start-up script composes one without the password |

#### Explore further

- Point `redis_host` at a Memorystore instance's private IP to move Plane off the NFS VM's
  shared Redis; with AUTH on, pass the full `REDIS_URL` as a secret (above).
- Look at the policy's rules: `gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT"`.

#### Watch out for

- Do not set `enable_redis = false` without pointing `REDIS_URL` somewhere else yourself: Plane
  would get no Redis URL from the foundation.
- The WAF also inspects form posts and API calls; an issue title or comment that looks like SQL
  or script can be blocked with 403.

#### Revert

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
redis_auth         = ""
```

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** Turn on detailed Cloud Audit Logs for the project, and understand how the module builds — or honestly declines to build — a VPC Service Controls perimeter.

**You will:** enable data-access audit logs and read them back · request a VPC-SC perimeter in dry-run and read the module's own report of whether it was created.
**Time:** 15 min · **Cost:** increased Cloud Logging volume · **Prerequisites / external setup:** **[External setup required for VPC-SC]** the project must belong to an **organisation**, the deployer needs Access Context Manager admin at organisation scope, `admin_ip_ranges` must be non-empty, and a folder-nested project needs `organization_id`. In a RAD-managed project the VPC-SC fields are hidden. Audit logging needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement for this deployment. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. |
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

2. **Scale** by changing `min_instance_count` / `max_instance_count` and clicking **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The default ceiling is 1: every pod runs Plane's task scheduler (beat), so with more than one each periodic task runs once per pod. The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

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
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # supervisord: Caddy, API, Celery worker and beat, live server
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="plane"` (the `application_name`) for the app only, or `severity>=ERROR` for failures.

   **Is the scheduler running?** Celery beat logs each periodic task it sends; an earlier run used
   `stack_email_notification`, sent every five minutes:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --since=30m | grep -c "Scheduler: Sending due task"
   kubectl logs -n "$NS" deploy/"$SERVICE"-mq --tail=20      # the RabbitMQ broker
   ```

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → the dashboard named after `display_name`**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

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

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path (`/health`) returns a literal 200 through the Gateway (Task 2, step 1).
- **Plane returns 500 or the pod never becomes ready with database errors in its log:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`, `db-init` and `migrate` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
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

### Plane-specific notes

- **Day 2 — upgrades.** The image is built from `makeplane/plane-aio-community:<application_version>`,
  and the default `v1.5.3` is an exact release (Lab 3), so a rebuild does not upgrade Plane. To
  upgrade, set the exact tag of the newer release; the
  `migrate` job then upgrades the schema. Take a database export (Lab 17) first.
- **Day 2 — keep one Plane pod.** Each pod runs its own Celery beat, so the HPA's default ceiling
  is one; a higher `max_instance_count` can send periodic tasks several times (Lab 4).
- **Day 2 — the broker is not durable.** Restarting `$SERVICE-mq` loses queued tasks; the
  workers carry on with new ones.
- **Troubleshoot — blank page with only the logo.** Plane's front end was served a different URL
  from the one in the browser. Check `WEB_URL` in `/proc/1/environ` against the address you
  opened (Task 2, Lab 19).
- **Troubleshoot — background work never happens** (notifications, imports). Check the scheduler
  and the broker (Task 4), and that `AMQP_URL` names the `mq` Service (Task 2).
- **Troubleshoot — reading the environment.** `kubectl exec … printenv` shows the pod spec;
  `/proc/1/environ` shows what the start-up script handed Plane (Task 2).
- **Troubleshoot — attachments fail.** Expected until `enable_file_uploads = true` (Lab 5).
- **Troubleshoot — Gateway 503 behind a ready pod.** Check `/health` answers a literal 200 and
  that the `HealthCheckPolicy` names it (Lab 14).
- **Tear down.** Deleting the deployment deletes the `storage` bucket (`force_destroy`) and the
  database; export both first if you need the data.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `300` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `application_database_name` | `"gkeappdb"` | Yes | **Inert**: the database is always named after `SERVICE`. |
| `application_database_user` | `"gkeappuser"` | Yes | **Inert**: the user is always named after `SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Free-text description for the platform and documentation. |
| `application_display_name` | `"App_GKE Application"` | Yes | Human-readable name used in the monitoring dashboard title and the static IP description. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Socket path setting. On GKE the proxy listens on TCP loopback and this path is not mounted into the app container, so it has no visible effect. |
| `container_build_config` | see `variables.tf` | Yes | Cloud Build settings: `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `container_image` | `""` | Yes | Image URI for `prebuilt`, or the source image when mirroring. |
| `container_image_source` | `"custom"` | Yes | `custom` builds with Cloud Build; `prebuilt` deploys `container_image` as-is (plan fails if it is empty). |
| `container_protocol` | `"http1"` | Yes | `h2c` advertises `appProtocol: kubernetes.io/h2c` on the Service port so Gateway backends speak HTTP/2 cleartext (gRPC). |
| `container_resources` | see `variables.tf` | Yes | Limits plus optional `cpu_request`, `mem_request` (note: `mem_request`, not `memory_request`), `ephemeral_storage_limit`, `ephemeral_storage_request`. Requests default to the limits. |
| `database_type` | `"POSTGRES"` | **No** | `POSTGRES`, `MYSQL`, a pinned version such as `POSTGRES_17`, or `NONE`. `NONE` also requires `enable_cloudsql_volume = false` (plan-time check). Changing the engine later points the app at a different, empty database. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Only applies when database_type is a PostgreSQL variant (e.g., 'POSTGRES', 'POSTGRES_17'). Not referenced in deployment resources — used for input validation only (validates that database_type is a PostgreSQL variant when true). The extension list and enabled flag are injected from the application module configuration when this foundation module is called from a wrapper such as Django_GKE; setting this variable when deploying App_GKE standalone has no effect. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `network_name` | `""` | Yes | VPC to use; required only when several Services_GCP networks exist. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_GKE standalone has no effect on deployment. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `sql_instance_name` | `""` | **No** | Use a specific Cloud SQL instance instead of discovering the Services_GCP one. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see, pin the Plane release, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size the pod, see why more than one Plane replica duplicates the scheduler, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, switch on file uploads, and see what wins over the module's values |
| Lab 6 — GKE Backend Config | Shape the Service, the grace period and the rollout strategy, and lock the namespace down with a NetworkPolicy without cutting Plane off from RabbitMQ |
| Lab 7 — StatefulSet / PVC | Understand what a StatefulSet with a per-pod disk would and would not give Plane |
| Lab 10 — Observability | Find which probe variables are live (they are in Group 14), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Read the `db-init` → `migrate` chain and the `mq` sibling, and add jobs, a CronJob and a sibling of your own without losing them |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | See that Plane writes nothing to the NFS share and why it must stay mounted anyway |
| Lab 14 — Cloud Storage | Read the storage wiring, mount a bucket into the pod with GCS Fuse, and tune the live probes this group carries |
| Lab 16 — Database Backend | Find Plane's database and credentials, add env-var aliases, and run an automatic password rotation end to end |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see which file a restore reads |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the app database |
| Lab 19 — Access & Networking | Inspect the Gateway, `nip.io` HTTPS certificate and static IP the baseline runs behind, then move it to your own domain |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of Plane with IAP |
| Lab 21 — Redis Cache | Attach a Cloud Armor WAF, and see where Plane's `REDIS_URL` comes from and what `redis_auth` does to it |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
