---
title: "LangFlow on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy LangFlow on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# LangFlow on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/LangFlow_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

LangFlow is an open-source, low-code visual builder for AI agents and workflows: you assemble
language-model chains, retrieval pipelines and agents by wiring components on a canvas, then call
them as APIs. The **LangFlow on GKE Autopilot** module builds a thin wrapper image with Cloud Build
(`FROM langflowai/langflow:<version>`, where `latest` maps to the pinned **1.10.2**) and runs it on
port **7860**. A start-up script in the image composes LangFlow's `LANGFLOW_DATABASE_URL` from the
database variables the foundation injects (on GKE the Cloud SQL Auth Proxy sidecar on `127.0.0.1`,
with `sslmode=disable`), runs `langflow migration --fix` to reconcile LangFlow's own database
migrations, and then starts `langflow run`. Flows, users and stored credentials live in a
**Cloud SQL for PostgreSQL 15** database. Authentication is on (`LANGFLOW_AUTO_LOGIN=false`): the
module generates the superuser password and a stable credential-encryption key
(`LANGFLOW_SECRET_KEY`) in Secret Manager. Uploaded files and LangFlow's own cache go to
`LANGFLOW_CONFIG_DIR`, which the module binds to a **per-pod persistent disk** at `/data`, so the
default workload is a **StatefulSet**. The module's defaults also put LangFlow behind the
**Gateway** — a global HTTPS load balancer with a Google-managed `nip.io` certificate. There is no
NFS and no Redis by default. Everything else — networking, secrets, jobs, security and monitoring
— comes from the App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not about building
flows. It is many labs in one: everyone deploys and verifies a baseline, then you pick the feature
labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy the baseline and verify it: health, sign-in, and what was
  provisioned. Everyone does this.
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
| Task 1 | 1 | Deploy LangFlow with its defaults, sign in as the generated superuser, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see, pin the LangFlow release, and learn which identity fields are fixed at the first deploy | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Lengthen the load-balancer timeout for long flows, and see why LangFlow stays at one pod with at least 2 GiB | 20 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isolate the LangFlow namespace with a NetworkPolicy and tune shutdown and rollout timing, keeping the Gateway and database paths working | 25 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Inspect the per-pod disk LangFlow writes its uploads to, and **prove** persistence with a write–restart–read | 25 min | No (the baseline already has it) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota, and see which quota sizes this module lets you set | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single LangFlow pod gets no PodDisruptionBudget, and add topology spread constraints | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune LangFlow's `/health` probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service next to the module's `db-init` | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share, prove a file survives a restart, and see why LangFlow's uploads do not go there | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as LangFlow's uid 1000, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See what enabling Redis injects, and why LangFlow does not use it | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Add PostgreSQL extensions, expose the connection under alias names, and rotate the database password without breaking LangFlow | 40 min | Small (rotation job + trigger) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the backup of the database and the `/data` disk, run one on demand, and understand when an import is refused | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the app database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the default Gateway (`nip.io` HTTPS, managed certificate, health check on `/health`), and optionally move it to your own domain | 30 min | No (the baseline already has it) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy LangFlow from the RAD platform, find every resource it provisions, and sign in as the
  generated superuser.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed Kubernetes object, secret, bucket or policy back.
- Tell apart the settings that are live for LangFlow from those that are inert or create-time only.
- Operate, observe, troubleshoot and tear down the deployment without losing flows, credentials or
  uploaded files.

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
export APP="langflow"           # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, secrets, NetworkPolicy)
export WL="sts/$SERVICE"                   # the baseline is a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Run the derived-name block again after Task 1, once the namespace exists. `HOST`, `URL` and the
secret names are set in Tasks 1 and 2.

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

What the defaults give you: one LangFlow pod (1 vCPU / 2 GiB) in a **StatefulSet** with a 10 GiB
`standard-rwo` disk at `/data` (`LANGFLOW_CONFIG_DIR`) and `fsGroup 1000`; `min_instance_count` and
`max_instance_count` both 1; a Cloud SQL Auth Proxy sidecar; HTTP probes on `/health`; a PostgreSQL
15 database and user named after the service; secrets `secret-<tenant-prefix>-langflow-password`
(the superuser password) and `secret-<tenant-prefix>-langflow-secret-key` (the credential
encryption key), plus the foundation's database password secret; the backups bucket
`gcs-<service>-backups` and a nightly backup CronJob (`…-files-export`: the database, then the
`/data` disk; Lab 17); and a Gateway with a reserved
global IP, a Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname. Because
the Gateway is on, the Service is created as `ClusterIP` with `ClientIP` session affinity. There
is no PodDisruptionBudget (off by default), no NFS and no Redis.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **LangFlow (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default (optionally set `langflow_username` in Group 3 — it is the superuser's login, so decide it now), and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   LangFlow wrapper image with Cloud Build, creates the secrets, the namespace and the Kubernetes
   Secrets synced from Secret Manager, the backups bucket, and runs the database jobs: the
   foundation's `db-create` and LangFlow's own `db-init` (a `postgres:15-alpine` job that creates
   or updates the role and database and grants schema rights). Finally it creates the StatefulSet
   and the Gateway. On its first start the container runs `langflow migration --fix`, LangFlow's
   migrations and component loading before `/health` answers. A first deploy takes roughly
   **25–40 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. Re-run the derived-name block from **Prerequisites**, then list what is in the namespace:

   ```bash
   kubectl get sts,pods,svc,hpa,pdb,pvc,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a StatefulSet `$SERVICE` with one pod `$SERVICE-0` (two containers Ready), a PVC
   `data-$SERVICE-0`, completed jobs `…-db-create` and `…-db-init`, the CronJobs `…-files-export`
   (the nightly backup) and `…-db-export` (suspended; Lab 17), a `ClusterIP` Service and a
   Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   export GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g. 'us-west2'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/health` is the path the probes and the Gateway health check use, and it must
   return a literal `200`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"      # expect: 200
   curl -s "${URL}/health_check"; echo                             # LangFlow's own status, including the database
   ```

   *The `200` is the healthy response recorded in the LangFlow_GKE baseline and in the
   2026-08-12 GKE record.* The module's start-up script notes that `/health_check` reports
   `db: ok` once LangFlow is connected to its database. A brand-new Gateway and certificate can
   take **5–15 minutes** after the deploy before HTTPS answers; meanwhile, test from inside the pod:
   `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- python3 -c "import urllib.request;print(urllib.request.urlopen('http://127.0.0.1:7860/health').status)"`.

2. **Read the start-up log.** It shows the migration step before LangFlow starts:

   ```bash
   kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep -E "cloud-entrypoint|Welcome to"
   ```

   Expect `[cloud-entrypoint] Running 'langflow migration --fix' …` on every start. It does real
   work only on a database's first boot and is a no-op afterwards.

3. **Sign in as the superuser.** Self-registration does not create an administrator: the module
   sets `LANGFLOW_AUTO_LOGIN=false` and `LANGFLOW_SUPERUSER` to `langflow_username` (default
   `admin`), and generates the password:

   ```bash
   export PW_SECRET="secret-${PREFIX}-${APP}-password"
   export KEY_SECRET="secret-${PREFIX}-${APP}-secret-key"
   gcloud secrets versions access latest --secret="$PW_SECRET" --project="$PROJECT"
   ```

   Open `$URL` in a browser and sign in as `admin` with that password. You can also check the
   credentials from the shell; a JSON body containing `access_token` means they were accepted:

   ```bash
   LF_PASS=$(gcloud secrets versions access latest --secret="$PW_SECRET" --project="$PROJECT")
   curl -s -X POST "${URL}/api/v1/login" -H 'Content-Type: application/x-www-form-urlencoded' \
     --data-urlencode "username=admin" --data-urlencode "password=${LF_PASS}" | grep -o '"access_token"'
   ```

   *The API sign-in is not recorded on the baseline; treat it as your own check.* **Never change
   `LANGFLOW_SECRET_KEY`** (`$KEY_SECRET`): it encrypts every credential stored in a flow, and a
   different key makes them undecryptable.

4. **See what the baseline provisioned.** Run each and match it to the description in Task 1:

   ```bash
   # Workload: StatefulSet, one pod, the PVC and its owner
   kubectl get sts,hpa,pvc -n "$NS"
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # langflow + cloud-sql-proxy
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $LANGFLOW_CONFIG_DIR; df -h /data; id'
   # /data ; an ext4 block device ; uid=1000 gid=0

   # Database: the shared instance, your database and user
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --filter="name~${SERVICE//-/_}"
   gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" --filter="name~${SERVICE//-/_}"

   # Secrets: Secret Manager and the Kubernetes Secrets synced from it
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE} OR name~${PREFIX}-${APP}" --format="value(name)"
   export DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)" | grep -v github | head -1)
   kubectl get secretsync,secret -n "$NS"

   # Edge: Gateway IP, certificate, Service type
   gcloud compute addresses list --global --project="$PROJECT" --filter="name~${SERVICE}"
   gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~${SERVICE}"
   kubectl get svc "$SERVICE" -n "$NS"            # ClusterIP, no external IP: the Gateway is the only door
   ```

   *The StatefulSet, the ext4 PVC at `/data`, `fsGroup 1000` and the live `LANGFLOW_CONFIG_DIR`
   are recorded in the LangFlow_GKE baseline.*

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a GKE dashboard for the deployment. Google sends a verification email to new notification addresses.

*Verified on `App_GKE`*, Group 2, which calls the same Foundation code; not re-run on LangFlow. Group 2 also passed on LangFlow_GKE in the 2026-08-12 record.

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

> **Objective:** Change what operators see about the application without disturbing any resource name, and know which identity field must never change.

**You will:** set a display name and description and find where they surface · understand why `application_name` is fixed · see what `application_version` does on a custom build.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"langflow"` | **No** | Internal identifier for the application. Used as a base name for K8s deployment and Secret Manager secrets. (e.g., 'langflow') |
| `application_display_name` | `"LangFlow"` | Yes | Human-readable name for the application. (e.g., 'LangFlow') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'LangFlow AI Workflow Builder on GKE') |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image. (e.g., '2.1.0', 'latest') |
| `langflow_username` | `"admin"` | Yes | LangFlow admin username. Used to authenticate to the LangFlow UI. (e.g., 'admin') |

**What each setting really does in this module.**

- `application_version` selects the `langflowai/langflow` tag through the `LANGFLOW_VERSION` build
  argument: `latest` (the default) builds the pinned **1.10.2**, any other value builds that tag.
  The module deliberately uses its own build argument, so the foundation's `APP_VERSION` cannot
  overwrite it. The form's example `2.1.0` is only a format example.
- `application_display_name` and `application_description` reach the foundation's dashboard and
  documentation fields; they do not change the workload.
- `langflow_username` becomes `LANGFLOW_SUPERUSER`, the superuser LangFlow creates at start-up with
  the generated password. Decide it at the first deploy: what a rename does to the existing
  superuser has not been tested (*code only*).
- `application_name` is part of every resource name. Never change it after the first deploy.

#### Step 1 — Configure

```hcl
application_display_name = "LangFlow (lab)"
application_description  = "LangFlow lab deployment"
application_version      = "1.10.2"     # the version latest already maps to: same image, explicit pin
```

#### Step 2 — Apply

**Update**. The dashboard updates in place. The version string changed, so a build may run; the
image content is the same. About 5–10 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "langflow"
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $LANGFLOW_SUPERUSER'      # admin (or your value)
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'                        # still $SERVICE — names did not move
```

*Verified on `App_GKE`*, Group 3, which calls the same Foundation code; not re-run on LangFlow. Group 3 also passed on LangFlow_GKE in the 2026-08-12 record. The dashboard
exists only when monitoring is on (Lab 2's `support_users`).

#### Explore further

- **Upgrade LangFlow.** Set `application_version` to a newer `langflowai/langflow` release and
  apply. The start-up script runs `langflow migration --fix` before the new version starts, so
  check the start-up log (Task 2, step 2) and `/health_check` afterwards. Take a backup first
  (Lab 17).
- The pods use `imagePullPolicy: Always`, so a rebuilt image under a reused tag is still pulled.

#### Watch out for

- A version bump rebuilds the image; if the build fails the workload keeps the previous image.
- **Never change `application_name` (or `tenant_id`) after the first deploy.** A new name means a
  new database, new secrets and a new disk — an empty LangFlow — while the old resources are
  orphaned or deleted.

#### Revert

```hcl
application_display_name = "LangFlow"
application_version      = "latest"     # optional; triggers another build
```

Restore `application_description` to the value it had before the lab.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** give long-running flows enough time at the load balancer, and understand why LangFlow runs as one pod of at least 2 GiB.

**You will:** lengthen the Gateway backend timeout and read it back · change the size of the pod and see it replaced · learn the memory floor and the single-replica rule.
**Time:** 20 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false to provision infrastructure only. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA) to automatically adjust CPU and memory requests. Recommended for GKE Autopilot. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'prebuilt' for existing image URI, or 'custom' to build from source. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Set to 1 to keep LangFlow warm for AI workflow execution. |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas. Acts as a cost ceiling. Must be >= min_instance_count. |
| `container_image` | `""` | Yes | Image URI to deploy to GKE. Leave empty to use the module-built image. (e.g., 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `7860` | Yes | TCP port that the LangFlow application listens on inside the container. Defaults to 7860. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits for the container. Example: &#123; cpu_limit = "1000m", memory_limit = "2Gi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Maximum duration the load balancer waits for a backend pod response. Increase for long-running AI workflows. Valid range: 0–3600. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. (e.g., 'http1' or 'h2c') |
| `container_build_config` | see `variables.tf` | Yes | Build configuration for Cloud Build. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar container for secure database connectivity. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |

**What applies here.**

- `timeout_seconds` (default 300) is the Gateway backend timeout. A flow that calls a slow model
  can run longer than that, and the load balancer then cuts the request off. It is live on the
  baseline because the Gateway is on.
- `container_resources` is this module's live size field: the wrapper passes its `cpu_limit` and
  `memory_limit` into the LangFlow configuration (default 1 vCPU / **2 GiB**). **Do not go below
  2 GiB**: the module's own comment records a 1 GiB pod OOM-killed during boot, while it loaded
  components and starter projects.
- **Keep `max_instance_count = 1`.** LangFlow keeps flow-editor and session state in the process,
  and each StatefulSet replica gets its **own** `/data` disk, so a second pod would split uploaded
  files between disks. `min_instance_count` is 1 by default; GKE never scales to zero.
- `enable_cloudsql_volume` (default `true`) is the Cloud SQL Auth Proxy sidecar that the start-up
  script relies on (`127.0.0.1`, `sslmode=disable`). Leave it on.

#### Step 1 — Configure

```hcl
timeout_seconds = 900          # 15 minutes for long flows (0–3600)
container_resources = {
  cpu_limit    = "2000m"       # the pod is replaced with this size (see Verify)
  memory_limit = "4Gi"
}
```

#### Step 2 — Apply

**Update**. The GCPBackendPolicy is updated in place, and the pod is replaced with the new size: the old pod stops before the new one starts, so expect a short gap. About 5 minutes.

#### Step 3 — Verify

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.timeoutSec}{"\n"}'   # 900
kubectl get hpa -n "$NS"                                             # MINPODS 1  MAXPODS 1
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: `timeoutSec` 900; one pod; and the limits show the size you set (`2` CPU / `4Gi`;
Autopilot can round a size up to one it allows): the pod is replaced with the new size. *The new
size is read from the code (`App_GKE/container_sizes.tf`); the rest is verified on `App_GKE`, Group 4; not re-run on LangFlow.* Group 4 passed on
LangFlow_GKE in the 2026-08-12 record, with the 2 GiB floor in place.

#### Explore further

- **Choose a size.** A resize replaces the pod and keeps the disk (`data-$SERVICE-0`). Watch
  `kubectl top pods -n "$NS" --containers` during a heavy flow first to see whether you need
  it.
- **Prove the VPA guard:** set `enable_vertical_pod_autoscaling = true` with
  `min_instance_count = 2` and read the plan error; nothing changes.

#### Watch out for

- On Autopilot you pay for **requests**; with no request set, requests equal the limits.
- `max_instance_count` above 1 creates a second pod with its own, empty `/data` disk.

#### Revert

```hcl
timeout_seconds     = 300
container_resources = { cpu_limit = "1000m", memory_limit = "2Gi" }
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Static env vars injected into the container. (e.g., &#123; LOG_LEVEL = "info" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to secret name. (e.g., &#123; OPENAI_API_KEY = "langflow-openai-key" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. (e.g., '2592000s' for 30 days) |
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

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/health / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. *Verified on `App_GKE`*, Group 5, which calls the same Foundation code; not re-run on LangFlow.

**LangFlow's own variables.** `environment_variables` is merged **over** the module's LangFlow
settings, so a key such as `LANGFLOW_AUTO_LOGIN` or `LANGFLOW_CONFIG_DIR` here replaces the module's
value. Leave those two alone: the first turns authentication off, the second moves uploads off the
persistent disk. `LANGFLOW_SUPERUSER_PASSWORD` and `LANGFLOW_SECRET_KEY` arrive as secret
references (`kubectl get "$WL" -n "$NS" -o yaml | grep -A3 LANGFLOW_SECRET_KEY`).

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `secret_rotation_period` does not rotate anything — it only schedules notifications.
- **Never add a new version to `$KEY_SECRET`** (`LANGFLOW_SECRET_KEY`): stored flow credentials would become undecryptable.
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

> **Objective:** isolate the LangFlow namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the Gateway and database paths working.

**You will:** enable network segmentation · prove LangFlow still reaches Cloud SQL and the Gateway path still works · tune the grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh (not available in RAD-managed projects) — both optional and not used here.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) by creating a ServiceExport for the application. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Use 'Deployment' for LangFlow (stateless). |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating the container. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Creates Kubernetes NetworkPolicy resources to restrict pod-to-pod traffic. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for the application. Leave empty to auto-generate. (e.g., 'langflow-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | Session affinity mode for the Kubernetes Service. (e.g., 'None' or 'ClientIP') |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes Deployment rollout to complete. (e.g., 1800) |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

**What applies here.** The baseline is a StatefulSet, so `deployment_strategy` (forwarded,
although its form text says "Not referenced") has nothing to act on; the StatefulSet's own update
strategy replaces its single pod in place. `session_affinity` defaults to `ClientIP`, which matters
only with more than one pod. `service_type` is overridden to `ClusterIP` while the Gateway is on
(Lab 19). `deployment_timeout` bounds how long the apply waits for the rollout — LangFlow's first
boot includes migrations and component loading.

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight flow runs finish
deployment_timeout               = 2400
```

#### Step 2 — Apply

**Update** (not update-safe: the form warns). One NetworkPolicy is created; the pod template
changes (grace period), so `$SERVICE-0` is replaced. 5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# LangFlow still reaches its database through the proxy, and the Gateway path still works
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"      # 200
curl -s "${URL}/health_check"; echo                             # database status ok
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.terminationGracePeriodSeconds}{"\n"}'   # 60
```

*Verified on `Odoo_GKE`*, Group 6, the PostgreSQL reference on GKE, which calls the same Foundation code; not re-run on LangFlow. The policy allows traffic inside the namespace, from Google's load-balancer and
health-check ranges, DNS, the Cloud SQL instance's private IP, and HTTPS egress to Google APIs.

#### Explore further

- **Model providers.** A flow that calls an external model API (OpenAI, Anthropic and so on) needs
  HTTPS egress to that provider. Run one such flow with segmentation on and read the result; a
  blocked call fails inside the flow, not at deploy time. *Not tested on LangFlow.*
- Start a throwaway pod in another namespace and try to reach LangFlow directly — it should time
  out: `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/health`.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** understand the per-pod disk LangFlow writes its uploads to, and prove that what is on it survives a pod replacement.

**You will:** read how the disk, the mount path and `LANGFLOW_CONFIG_DIR` are bound together · write, replace the pod, read back · see what turning the disk off would do.
**Time:** 25 min · **Cost:** none beyond the baseline's 10 GiB disk · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Provisions a block PersistentVolumeClaim and mounts it at stateful_pvc_mount_path (/data), which the wrapper also passes to LangFlow as LANGFLOW_CONFIG_DIR so uploaded files are written exactly there. Defaults TRUE. Flows, users and credentials live in Cloud SQL and are safe either way -- LANGFLOW_SECRET_KEY is supplied as an env var, so the encryption key survives a restart too, which was checked rather than assumed. What is NOT safe without a volume are UPLOADED FILES: measured on GKE 2026-09-13, two uploads landed in /app/data/.cache/langflow on overlay, and after a pod replacement the v2 files API still LISTED the file while downloading it returned 404 'File not found'. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each StatefulSet PVC. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Filesystem path where the per-pod PVC is mounted. (e.g., '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for StatefulSet PVCs. (e.g., 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service alongside the StatefulSet for stable pod DNS entries. |
| `stateful_pod_management_policy` | `null` | Yes | Pod creation order policy: 'OrderedReady' or 'Parallel'. |
| `stateful_update_strategy` | `null` | Yes | StatefulSet update strategy: 'RollingUpdate' or 'OnDelete'. |
| `stateful_fs_group` | `1000` | Yes | Numeric fsGroup applied to the pod so the mounted PersistentVolume is group-writable. Must be 1000, the uid LangFlow runs as (confirmed in the container: uid=1000(user) gid=0(root)). A freshly provisioned PVC mounts root-owned and App_GKE treats 0 as no fsGroup at all, which is exactly what made Vikunja crash-loop the moment its PVC was enabled -- checked here BEFORE enabling the PVC rather than after a CrashLoopBackOff. |

**What applies here.** `stateful_pvc_enabled` defaults to `true`, so the baseline is already a
StatefulSet with a 10 GiB disk at `/data`. The wrapper passes `stateful_pvc_mount_path` to LangFlow
as `LANGFLOW_CONFIG_DIR`, so the app writes **exactly** where the disk is mounted — uploaded files,
LangFlow's cache and its migration log. Flows, users and credentials are in Cloud SQL and are safe
either way. `stateful_fs_group = 1000` matches LangFlow's uid, so the disk is writable. (The
`workload_type` form text says "Use 'Deployment' for LangFlow (stateless)"; the module's own
default produces a StatefulSet, and that is the configuration that was tested.)

#### Step 1 — Configure

Nothing to change: the baseline already uses the disk. Optionally move it to HDD for a **new**
deployment (`stateful_pvc_storage_class = "rad-hdd-rwo"`); on a running one it affects only new
disks. Do not use `standard`: a disk of that class cannot take a snapshot, so it is in no backup.

#### Step 2 — Apply

Nothing to apply.

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                                          # sts 1/1; pvc data-$SERVICE-0 Bound 10Gi
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $LANGFLOW_CONFIG_DIR; df -h /data; ls /data'

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /data/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /data/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"               # 200
```

*Recorded in the LangFlow_GKE baseline: StatefulSet, `/data` on an ext4 PVC, `fsGroup 1000`,
`LANGFLOW_CONFIG_DIR` live, and a file uploaded through LangFlow's API written under
`/data/<user-id>/` that downloaded byte-identical after a pod replacement (it returned `404` before
the fix).* Upload a file in the UI (a **File** component) and repeat the pod deletion to see it
yourself.

#### Explore further

- **What turning the disk off would do** (*code only*): `stateful_pvc_enabled = false` makes the
  workload a Deployment, but `LANGFLOW_CONFIG_DIR` stays `/data`, which is then on the pod's
  disposable disk. Uploads would vanish on every restart while LangFlow kept listing them — the
  exact defect the module fixed. Leave it on.

#### Watch out for

- The default class `standard-rwo` is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on
  lab projects. The disk is **kept** when the pod is scaled down or the StatefulSet removed.
- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). Run **Update** again unchanged.

#### Revert

Delete the marker: `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /data/marker.txt`.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** cap the total CPU and memory the namespace may use, sized so the database jobs and a pod replacement still fit, and see which quota sizes this module lets you set.

**You will:** create a ResourceQuota · read live usage against it · see which limits come from the foundation.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed in the namespace. (e.g., '4', '4000m') |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed in the namespace. (e.g., '8', '8000m') |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed in the namespace. (e.g., '4Gi') |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed in the namespace. (e.g., '8Gi') |

**What applies here.** The wrapper passes `enable_resource_quota` and the four CPU/memory sizes to
the foundation. `quota_max_pods`, `quota_max_services` and `quota_max_pvcs` are declared but not
passed on (their form text says so), so those three always take the foundation defaults: 20 pods,
10 Services and 5 PVCs.

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # app (1) + proxy sidecar + database jobs, with headroom
quota_cpu_limits      = "8"
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"; LangFlow alone needs 2Gi
quota_memory_limits   = "16Gi"
```

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. About 3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Expected: `Used` shows the LangFlow pod and its proxy sidecar well under `Hard`, and `pods 20`,
`services 10`, `persistentvolumeclaims 5` as the hard limits whatever you typed in the three
undeclared fields. *Verified on `App_GKE`*, Group 8, which calls the same Foundation code; not re-run on LangFlow.

#### Explore further

- Set `quota_memory_requests = "8"`: the plan fails on variable validation before anything changes.

#### Watch out for

- The quota counts **every** pod in the namespace, including the database jobs and the backup
  CronJob's pods. A quota sized exactly to the running pod blocks them.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** see why a single LangFlow pod gets no PodDisruptionBudget, and what topology spread adds to the pod spec.

**You will:** turn the PDB on and confirm none is created at one replica · add topology spread constraints and read them on the pod.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | Yes | Creates a Kubernetes PodDisruptionBudget limiting pod unavailability during voluntary disruptions. |
| `pdb_min_available` | `"1"` | Yes | Minimum pods that must remain available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds TopologySpreadConstraints to distribute pods evenly across GKE node zones. |
| `topology_spread_strict` | `false` | Yes | When true, uses 'DoNotSchedule' if topology spread cannot be satisfied. Only used when enable_topology_spread is true. |

**What applies here.** `enable_pod_disruption_budget` defaults to `false`, and even when it is on
the foundation skips the PDB while `max_instance_count` is 1 — a budget that keeps one of one pod
would block every node drain and GKE upgrade. LangFlow should stay at one pod (Lab 4), so a node
upgrade restarts `$SERVICE-0`; its disk and database survive, and users sign in again.

#### Step 1 — Configure

```hcl
enable_pod_disruption_budget = true
pdb_min_available            = "1"
enable_topology_spread       = true
topology_spread_strict       = false   # ScheduleAnyway: never blocks a single pod
```

#### Step 2 — Apply

**Update**. The pod template gains the spread constraints, so `$SERVICE-0` is replaced. You may see
the provider's "Missing Resource Identity" error on the StatefulSet — run **Update** again. 5–10
minutes.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                                  # No resources found (max_instance_count = 1)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Verified on `App_GKE`*, Group 9, which calls the same Foundation code; not re-run on LangFlow. The PDB skip at one replica is read from the foundation code (`App_GKE/pdb.tf`).

#### Watch out for

- A PDB whose minimum equals the replica count blocks every drain and GKE upgrade.
- The PVC is zonal: a StatefulSet pod can only be rescheduled in the zone its disk lives in, so a
  strict zone spread cannot move it.

#### Revert

```hcl
enable_pod_disruption_budget = false
enable_topology_spread       = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** tune the probes that decide when LangFlow is started, alive and ready — which on this module also set the Gateway health check — and add synthetic and metric-based monitoring.

**You will:** set probe timings and see them on the live pod and in the HealthCheckPolicy · create an uptime check against the `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness probe config. LangFlow uses /health. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe config. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check config. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**Which variables are live here.** This wrapper maps `startup_probe_config` to the startup probe
and **`health_check_config` to the liveness probe**, and the foundation mirrors the liveness probe
into the readiness probe and the Gateway's `HealthCheckPolicy`. So on LangFlow_GKE these two
variables are the live ones. Both default to an HTTP check of `/health`; the startup probe allows
30 s plus 30 × 10 s for LangFlow's slow first boot.

#### Step 1 — Configure

```hcl
startup_probe_config = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 10
  failure_threshold     = 45      # up to ~8 minutes for a slow first boot
}
health_check_config = {
  enabled = true, type = "HTTP", path = "/health"   # must return a literal 200
  initial_delay_seconds = 15, timeout_seconds = 6, period_seconds = 20, failure_threshold = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/health"
  check_interval = "60s"          # note the field name: check_interval
  timeout        = "10s"
}
alert_policies = [{
  name               = "langflow-memory-limit"
  metric_type        = "kubernetes.io/container/memory/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

#### Step 2 — Apply

**Update**. The pod template changes (`$SERVICE-0` is replaced), the HealthCheckPolicy is updated,
and an uptime check and an alert policy are created. About 5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness: path /health, periodSeconds 20, failureThreshold 5; startup: failureThreshold 45
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~langflow-memory-limit" \
  --format="table(displayName,enabled)"
```

*Verified on `App_GKE`*, Group 10, which calls the same Foundation code; not re-run on LangFlow. The `/health` probes and the Gateway health check passing are part of the
baseline (`200` in the 2026-08-12 record). An uptime check is safe here because
`min_instance_count = 1` keeps the pod running.

#### Explore further

- A memory alert is the useful one for LangFlow: an OOM-killed pod shows `reason: OOMKilled` in
  `kubectl describe pod "$SERVICE-0" -n "$NS"`, and memory grows with loaded components.

#### Watch out for

- The Gateway health check needs a **literal 200**. Do not point `health_check_config` at a path
  that redirects or requires sign-in (`/` serves the web app, the API paths need a token).
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped
  without an error.

#### Revert

```hcl
startup_probe_config = { enabled = true, path = "/health" }
health_check_config  = { enabled = true, path = "/health" }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of Jobs next to the module's `db-init` · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the LangFlow container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs to run before the application starts. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks as Kubernetes CronJobs. |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services deployed alongside LangFlow. Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

**What applies here.** LangFlow's own `db-init` job always runs; it creates the user and database and
gives the user its grants. Jobs you list run alongside it. Only a job of yours named `db-init` would
replace it, so do not use that name.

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

*Verified on `App_GKE`*, Group 11, which calls the same Foundation code; not re-run on LangFlow. That `db-init` stays is read from `LangFlow_Common/main.tf` — code only.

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

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []      # empty restores LangFlow's own db-init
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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automatic builds and deployments from GitHub. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced Cloud Build trigger configuration. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Cloud Deploy promotion pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` is declared by this module but never passed on (Appendix), so the
evaluation mode is whatever the project's Binary Authorization policy already says.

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

*Verified on `App_GKE`*, Group 12, which calls the same Foundation code; not re-run on LangFlow.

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

- A CI/CD pipeline builds from your repository's Dockerfile, replacing the module's wrapper; the repository must keep the start-up script (`langflow-entrypoint.sh`), or LangFlow loses its database URL and the `migration --fix` step.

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

> **Objective:** mount the shared NFS share, prove a file survives a pod replacement, and see why LangFlow's uploads do not go there.

**You will:** turn NFS on · write, restart, read · confirm `LANGFLOW_CONFIG_DIR` still points at the disk · compare `NFS_SERVER_IP` with `REDIS_HOST`.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** a Services_GCP NFS server.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) for persistent shared file storage. Useful for LangFlow workflow file uploads. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Kubernetes volume name for the mount. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**What applies here.** LangFlow writes uploaded files to `LANGFLOW_CONFIG_DIR`, which the wrapper
binds to `stateful_pvc_mount_path` (`/data`), never to `nfs_mount_path`. So `enable_nfs = true`
mounts a real, healthy share that LangFlow does not write to — despite the form's "Useful for
LangFlow workflow file uploads". This lab shows the mount and proves that. NFS is also what
provides a default Redis host (Lab 15). `job_active_deadline_seconds` is declared but not passed
on by this module.

#### Step 1 — Configure

```hcl
enable_nfs     = true
nfs_mount_path = "/mnt/nfs"
```

#### Step 2 — Apply

**Update** (not update-safe). The pod template changes and `$SERVICE-0` is replaced with the share
mounted. About 5 minutes.

#### Step 3 — Verify

```bash
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /mnt/nfs /data      # an NFS export, and the disk
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $LANGFLOW_CONFIG_DIR'   # still /data

# Persistence across a pod replacement
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab13-marker > /mnt/nfs/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /mnt/nfs/marker.txt   # lab13-marker

kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
# REDIS is empty: enable_redis is off
```

*Verified on `App_GKE`*, Group 13, which calls the same Foundation code; not re-run on LangFlow. That LangFlow's uploads stay on `/data` is read from the wrapper
(`langflow.tf` sets `config_dir = var.stateful_pvc_mount_path`) — code only.

#### Watch out for

- Do not set `stateful_pvc_mount_path` to the NFS path: a container cannot mount two volumes at one
  path, and the plan fails.

#### Revert

```hcl
enable_nfs = false
```

The marker file stays on the share (`/share/<SERVICE>`); it is removed when the deployment is
deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options for LangFlow's uid 1000 · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | see `variables.tf` | **No** | Cloud Storage bucket configurations for the LangFlow application. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse volumes to mount via CSI. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates CMEK KMS keys and enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption on container images in Artifact Registry. |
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
  # writable by LangFlow, which runs as uid 1000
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

The write must reach the **bucket**, not just succeed in the container — the last command proves it. *Verified on `App_GKE`*, Group 14, which calls the same Foundation code; not re-run on LangFlow.

LangFlow does not use this bucket on its own: its uploads stay on `/data` (Lab 7). A GCS mount is
for files you want to share with other tools; a flow can read them by path.

#### Explore further

- Remove the `uid`/`gid`/mode options and write again. The mount is then owned by root and the uid-1000 LangFlow process typically gets `Permission denied` — the GKE Fuse driver does not default to a writable owner for non-root users. (On a StatefulSet with `stateful_fs_group` set, the fsGroup makes it group-writable instead — that is how it worked in testing.)
- Upload a file from your shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) and list it from the pod after the stat cache expires (60 s).
- Note the backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless of `storage_buckets`.

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**.
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.
- A GCS mount path must not equal the PVC mount path `/data` (plan-time check).
- The pod is replaced to add the Fuse sidecar; on this StatefulSet the `/data` disk is kept.

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** see exactly what enabling Redis injects, and why LangFlow does not use it.

**You will:** enable Redis with the NFS server as its host · read the injected `REDIS_*` variables · see how a password changes them.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** a Services_GCP NFS server (it co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis as a cache backend. Not required for LangFlow core functionality. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Required when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if not required. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**What applies here.** The form says Redis is "not required for LangFlow core functionality", and
this module sets none of LangFlow's own cache settings, so LangFlow keeps its default cache and
ignores the generic `REDIS_*` variables the foundation injects. This lab inspects them. The
module's plan guard refuses `enable_redis = true` without either `redis_host` or `enable_nfs`.

#### Step 1 — Configure

Try `enable_redis = true` alone first and read the plan error. Then:

```hcl
enable_redis = true
enable_nfs   = true                        # the NFS server is the default Redis host
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> a REDIS_AUTH secret
```

#### Step 2 — Apply

**Update**. The pod template changes and `$SERVICE-0` is replaced. About 5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  <the NFS server IP>
# REDIS_PORT  6379
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL once redis_auth is set)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | grep -c "^LANGFLOW_.*REDIS"'   # 0
```

*Verified on `App_GKE`*, Group 15, which calls the same Foundation code; not re-run on LangFlow.

#### Revert

```hcl
enable_redis = false
enable_nfs   = false
redis_auth   = ""
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** extend LangFlow's PostgreSQL database with extensions, expose its connection under extra env-var names, and rotate its password without breaking LangFlow.

**You will:** install `pg_trgm` and `uuid-ossp` · add `LF_DB_*` aliases · enable automatic rotation and run one rotation end to end.
**Time:** 40 min · **Cost:** small (a Cloud Run job and an Eventarc trigger for rotation) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database type. (e.g., 'POSTGRES_15', 'NONE') |
| `application_database_name` | `"langflowdb"` | Yes | Name of the database to create within the Cloud SQL instance. (e.g., 'langflowdb') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"langflowuser"` | Yes | Username of the database user created for LangFlow. (e.g., 'langflowuser') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database user password. Valid range: 16–64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions. Only applies when database_type is a PostgreSQL variant. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install. (e.g., ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Only applies when database_type is a MySQL variant. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of the database user password via a Kubernetes CronJob. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting GKE pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** `database_type` defaults to `POSTGRES_15` and the wrapper passes it into the
LangFlow configuration, so the form's value is the live one. LangFlow does not need extensions;
this lab uses two harmless ones to show the mechanism. The start-up script builds
`LANGFLOW_DATABASE_URL` from `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` and `DB_NAME` **at
every container start**, so a rotated password reaches LangFlow on the next restart.

#### Step 1 — Configure

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm", "uuid-ossp"]
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LF_DB_HOST"
db_port_env_var_name           = "LF_DB_PORT"
db_user_env_var_name           = "LF_DB_USER"
db_password_env_var_name       = "LF_DB_PASSWORD"
db_name_env_var_name           = "LF_DB_NAME"
```

#### Step 2 — Apply

Creates the extensions job `…-db-extensions`, the rotation job `<service>-pw-rotator`, the Eventarc
trigger, and replaces `$SERVICE-0` with the alias env vars. 8–15 minutes.

#### Step 3 — Verify

```bash
kubectl logs -n "$NS" job/"$SERVICE"-db-extensions --all-containers | tail -5     # the CREATE EXTENSION results
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo "$DB_HOST=$LF_DB_HOST $DB_NAME=$LF_DB_NAME $DB_USER=$LF_DB_USER"'
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Now run one rotation end to end (`$DB_SECRET` is from Task 2, step 4):

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version

# Restart LangFlow so its start-up script rebuilds the database URL, then check it reconnects
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=900s
curl -s "${URL}/health_check"; echo                                        # database status ok
```

*Verified on `Odoo_GKE`*, Group 16, the PostgreSQL reference on GKE, which calls the same Foundation code; not re-run on LangFlow. Group 16 passed on LangFlow_GKE in the 2026-08-12 record; the rotation step
was not part of it.

#### Watch out for

- **Restart after a rotation.** The running pod keeps the password it started with.
- **Rotate only the database password.** Never add versions to `$KEY_SECRET`
  (`LANGFLOW_SECRET_KEY`).
- **Do not change `database_password_length` on a running deployment**: it writes a new password
  while the database keeps the old one, and the old version is destroyed.
- `application_database_name` / `application_database_user` change nothing; the database and user
  are always named after the service.
- **Do not change `database_type`.** `NONE` removes the database the start-up script expects, and a
  MySQL engine cannot be reached with the PostgreSQL URL it builds.

#### Revert

`enable_postgres_extensions = false`, `postgres_extensions = []` (installed extensions stay in the
database — harmless), `enable_auto_password_rotation = false` (the job and trigger are deleted;
the current password stays valid), all five `db_*_env_var_name` back to `""`.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** schedule LangFlow's backups (the database and the `/data` disk), take one on demand, and understand when an import is refused.

**You will:** change the backup schedule and retention · run a backup now and find its two archives · read through an import.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** an import needs a second, new deployment; it goes only into an empty database.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Backup cron schedule in UTC. (e.g., '0 2 * * *' for daily at 2am) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to import. (e.g., 'backup.sql') |
| `backup_format` | `"sql"` | Yes | Backup file format. (e.g., 'sql', 'auto') |

**What a backup covers.** LangFlow has a SQL database and a disk of its own, so it has one schedule:
the CronJob `$SERVICE-files-export`. Each run first backs up the Cloud SQL database (a job
`$SERVICE-files-database`, made from the `db-export` CronJob's template): flows, users, API keys and
stored credentials (encrypted with `LANGFLOW_SECRET_KEY`, so a restore is only useful with the same
key). Only when that ended well it takes a snapshot of the `/data` disk and archives the uploaded
files. The two archives have the same name: `backups/backup-<time>.tar.gz` (the database) and
`disk-backups/backup-<time>.tar.gz` (the disk). The CronJob `$SERVICE-db-export` stays, suspended;
a job made from it by hand backs up the database only. The job removes its own archives older than
`backup_retention_days` after a new one is complete and keeps the newest three; a disk archive goes
when its database archive has gone. If the disk part fails, the database archive of that run stays
and the run ends failed with "THE DISK IS NOT IN IT". See the
[App_GKE guide](../modules/App_GKE.md), Group 17. Unlike the foundation's sample app, this module
stages no sample `backup.sql`.

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. The CronJob schedule and the backup job's retention setting are updated. About 3 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjob "$SERVICE-files-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'       # 30 4 * * *
kubectl get cronjob "$SERVICE-db-export" -n "$NS"                                               # SUSPEND True
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now: the database first, then the disk
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-files-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=900s
kubectl logs -n "$NS" job/lab-export-now | tail -5
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"        # backup-<time>.tar.gz: the database
gcloud storage ls -l "gs://gcs-$SERVICE-backups/disk-backups/"   # backup-<time>.tar.gz, same time: the disk
kubectl get pvc,volumesnapshot -n "$NS"                          # only data-$SERVICE-0 is left
```

*The database export was verified on `Odoo_GKE`*, Group 17, the PostgreSQL reference on GKE, which calls the same Foundation code; that run predates the disk backup. The backup of a database with its disk was run on Vaultwarden (about 2.5 minutes: database 35 s, snapshot 40 s, archive 75 s; the application's pod was not restarted). Neither was re-run on LangFlow.

#### Step 4 — Read through an import

A restore is into a **new** site. Deploy it with `deploy_application = false`, copy
`backups/backup-<time>.tar.gz` and `disk-backups/backup-<time>.tar.gz` into its backups bucket, then
set `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`,
`backup_format = "auto"` and `backup_file = "backups/backup-<time>.tar.gz"` (a path inside `gs://gcs-<service>-backups/`, not a
`gs://` URI). The import Job restores the database. The pod's first step, `files-import`, restores
the `/data` disk from the archive of the same name, and from no other. If that archive is not in
the bucket, the pod does not start and the step says so; an empty object
`disk-backups/backup-<time>.none` lets it go on without the disk on purpose. The restore reads the
backups bucket only, not Google Drive.

Do not turn the import on for this running site: the import Job stops because the database already has tables, and `files-import` never unpacks over files — on a disk that already holds files it stops
with an error and the pod does not start. Set `enable_backup_import = false` again when a restore is
done. *Code only on LangFlow.*

#### Watch out for

- Keep the **`LANGFLOW_SECRET_KEY`** value with your backups; without it the stored credentials in
  a restored database cannot be decrypted.
- A job made by hand from `$SERVICE-db-export` backs up the database only; use `$SERVICE-files-export`.
- Delete your manual Job afterwards: `kubectl delete job lab-export-now -n "$NS"`.

#### Revert

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** Run your own SQL scripts, in a guaranteed order, against the app database during deployment.

**You will:** stage two scripts whose order matters · run them as the app user · read the Job log proving the order.
**Time:** 20 min · **Cost:** negligible · **Prerequisites / external setup:** a GCS bucket you create (Step 1). The module grants the workload service account read access to it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing SQL scripts. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are executed. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes custom SQL scripts as the root database user. |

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

*Verified on `App_GKE`*, Group 18, which calls the same Foundation code; not re-run on LangFlow. LangFlow ignores the `lab_order_check` table.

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

> **Objective:** understand the Gateway that the baseline already uses — `nip.io` HTTPS, a managed certificate, a health check on `/health` — and optionally move it to your own domain.

**You will:** read the Gateway, certificate and health check · confirm there is no second door · optionally add your own domain.
**Time:** 30 min (certificate issuance for a new domain is most of it) · **Cost:** none beyond the baseline · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record for your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods for VPC firewall rules. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress resource for the hostnames in application_domains. |
| `application_domains` | `[]` | **No** | Custom domain names for the application Ingress. (e.g., ['langflow.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisions a global static external IP for the load balancer. Recommended for production DNS mapping. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to auto-generate. |

**What applies here.** `enable_custom_domain` defaults to `true` and `reserve_static_ip` to `true`,
so the baseline already serves LangFlow through a Gateway with a reserved global IP and a
Google-managed certificate for `<a-b-c-d>.nip.io`. The Gateway's health check mirrors the liveness
probe (`health_check_config`, `/health`).

#### Step 1 — Configure

Nothing to change for `nip.io`. To use your own domain:

```hcl
application_domains = ["langflow.example.com"]
```

then create an `A` record for it pointing at `$GW_IP`.

#### Step 2 — Apply

**Update** only if you added a domain (not update-safe: the form warns). A certificate for the new
name is created. About 5 minutes, plus certificate issuance.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health
kubectl get svc "$SERVICE" -n "$NS"                             # ClusterIP, EXTERNAL-IP <none>
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"       # 200
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

*Verified on `App_GKE`*, Group 19, which calls the same Foundation code; not re-run on LangFlow. The Gateway serving `200` on `/health` is part of the LangFlow baseline.

#### Explore further

- **Without the Gateway** (*code only*): `enable_custom_domain = false` (with Cloud Armor and CDN
  off) makes the Service an L4 `LoadBalancer` on port 80 over plain HTTP, with a reserved regional
  IP. Passwords and API keys would then cross the internet unencrypted — keep the Gateway.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-langflow-ip"` re-addresses the
  Gateway — new IP, new `nip.io` host, new certificate.

#### Watch out for

- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no
  certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the
  Gateway IP.
- A fresh Gateway can return `404`/`502` for 5–15 minutes after it reports `PROGRAMMED`.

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
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy (IAP) to require Google identity authentication. Recommended for production LangFlow deployments. |
| `iap_authorized_users` | `[]` | Yes | IAP user allowlist. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | IAP group allowlist. (e.g., ['group:devs@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. Required when enable_iap is true. |
| `iap_support_email` | `""` | Yes | Support email shown on the OAuth consent screen when IAP is enabled. (e.g., 'help@example.com') Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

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

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach LangFlow's own sign-in page, so users authenticate twice. A user not on the list sees an IAP access-denied page.

*Verified on `App_GKE`*, Group 20, which calls the same Foundation code; not re-run on LangFlow.

**Flows called as APIs.** Behind IAP, every request — including API calls to your flows with a
LangFlow API key — must also carry an IAP-accepted Google identity token. Plan for that before
turning IAP on for a deployment whose flows other systems call. *Code only.*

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

`curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"` returns 200 again. Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. |
| `admin_ip_ranges` | `[]` | Yes | Admin CIDR ranges for privileged access. (e.g., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the GKE Ingress backend. Only applies when enable_custom_domain is true. |

#### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). The baseline Gateway is already active, so the policy attaches to its backend; the regional LB IP is released. ~10 minutes, plus certificate time.

#### Step 3 — Verify

*Verified on `App_GKE`*, Group 21, which calls the same Foundation code; not re-run on LangFlow.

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

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- The WAF rules inspect request bodies and parameters. A flow input that legitimately contains SQL or HTML (a prompt about databases, say) can be blocked with a 403 — test your real flows with Armor on.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. A remaining external L4 IP on the Service (Lab 19 *Explore further*) is not protected.
- A CDN setting you add out-of-band is managed by GKE's Gateway controller, which may reset it when it reconciles the backend — re-check `enableCDN` after later updates.

#### Revert

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

The policy is detached and deleted. The Gateway stays, because `enable_custom_domain` keeps it on.

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** Turn on detailed Cloud Audit Logs for the project, and understand how the module builds — or honestly declines to build — a VPC Service Controls perimeter.

**You will:** enable data-access audit logs and read them back · request a VPC-SC perimeter in dry-run and read the module's own report of whether it was created.
**Time:** 15 min · **Cost:** increased Cloud Logging volume · **Prerequisites / external setup:** **[External setup required for VPC-SC]** the project must belong to an **organisation**, the deployer needs Access Context Manager admin at organisation scope, `admin_ip_ranges` must be non-empty, and a folder-nested project needs `organization_id`. In a RAD-managed project the VPC-SC fields are hidden. Audit logging needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enforces VPC Service Controls perimeters around the GCP APIs used by this module. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. (e.g., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. Auto-discovered when empty. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all supported GCP services. |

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

*Verified on `App_GKE`*, Group 22, which calls the same Foundation code; not re-run on LangFlow. Group 22 also passed on LangFlow_GKE in the 2026-08-12 record.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl delete pod "$SERVICE-0" -n "$NS"   # the restart reads the LangFlow secrets again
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

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and `$SERVICE-0` is replaced, so expect a short gap. The start-up script runs `langflow migration --fix` before the new version serves; check `/health_check` afterwards. Keep `max_instance_count = 1`.

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, files-export, db-export (suspended), your cron jobs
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

7. **Inspect the database** — the shared instance uses private IP, so check it from LangFlow's own
   view rather than connecting from your workstation:

   ```bash
   curl -s "${URL}/health_check"; echo
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

8. **Lost the superuser password?** Re-read it from `$PW_SECRET` (Task 2, step 3); it is not shown
   anywhere else. **Never rotate `$KEY_SECRET`.**

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # LangFlow server log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="langflow"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open the deployment's GKE dashboard in **Monitoring → Dashboards**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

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
- **OOMKilled during boot** (`reason: OOMKilled` in `kubectl describe pod`): LangFlow needs at least
  2 GiB to load its components. Check `container_resources.memory_limit`, and raise it if needed;
  the pod is replaced (Lab 4).
- **Start-up fails with `AutogenerateDiffsDetected` / "mismatch between the models and the
  database":** LangFlow's own migration check. The start-up script runs `langflow migration --fix`
  first; read the `[cloud-entrypoint]` lines in `kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" --previous`.
  On the Cloud Run variant a database left behind by an earlier failed deploy needed recreating
  even after `--fix`; a fresh database needs only the fix.
- **`/health_check` reports a database error:** confirm the `cloud-sql-proxy` sidecar is running,
  the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation
  on (Lab 6), check the NetworkPolicy still allows the Cloud SQL IP. Do not set
  `LANGFLOW_DATABASE_URL` yourself unless you mean to bypass the start-up script.
- **An uploaded file lists but downloads `404`:** the file is not on the persistent disk. Check
  `LANGFLOW_CONFIG_DIR` equals `stateful_pvc_mount_path` and `/data` is a block device (Lab 7).
- **Stored credentials fail after a restart:** `LANGFLOW_SECRET_KEY` changed. Restore the previous
  version of `$KEY_SECRET` and restart.
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; raise the quota or use binary memory suffixes), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`** (only without the Gateway): `kubectl describe svc "$SERVICE" -n "$NS"`; an address quota (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) is exhausted — free unused addresses (`gcloud compute addresses list --filter="status=RESERVED"`).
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
| Baseline | The PVC `data-$SERVICE-0` if it survives the namespace | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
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

**Before deleting**, export what you want to keep: flows (**Export** in the UI), the two archives of
a backup (Lab 17: the database and the `/data` disk) together with the value of `$KEY_SECRET`. The database, the
secrets and the disk are deleted with the deployment.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

**Declared but not forwarded by this wrapper.** `main.tf` never passes these on, so in this module
they have no effect whatever the row says: `quota_max_pods`, `quota_max_services`,
`quota_max_pvcs`, `binauthz_evaluation_mode`, `job_active_deadline_seconds`,
`job_execution_wait_timeout`, `extra_service_ports`, `network_name`, `sql_instance_name`,
`sql_instance_base_name`, `gke_cluster_selection_mode`, `prereq_gke_subnet_cidr`,
`prereq_subnet_cidr_override`, `prereq_gke_master_cidr_override`, `explicit_secret_values` and
`scripts_dir` (the wrapper supplies its own). Conversely `health_check_config` and
`startup_probe_config` **are** the live probe settings here (Lab 10), and `deployment_strategy` is
forwarded although its row says it is not.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose and capabilities. Used for documentation and UI display. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. (e.g., ['Services_GCP']) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. (e.g., 100) |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `quota_max_pods` | `""` | Yes | Maximum number of pods allowed in the namespace. (e.g., '20') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_services` | `""` | Yes | Maximum number of Kubernetes Services allowed in the namespace. (e.g., '10') Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pvcs` | `""` | Yes | Maximum number of PVCs allowed in the namespace. (e.g., '5') Not referenced — setting this variable has no effect on deployment in this application module. |
| `resource_creator_identity` | see `variables.tf` | Yes | Creator service account for IAM bindings. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts (discovery scripts, image mirroring, NFS setup, etc.). Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `network_name` | `""` | Yes | Name of the VPC network. Leave empty to auto-discover. Not referenced — setting this variable has no effect on deployment in this application module. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target GKE cluster. (e.g., 'explicit', 'round-robin', or 'primary') Not referenced — setting this variable has no effect on deployment in this application module. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance to use. Leave empty to auto-discover. Not referenced — setting this variable has no effect on deployment in this application module. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. (e.g., 'app-sql') Not referenced — setting this variable has no effect on deployment in this application module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Must not overlap with other subnets. (e.g., '10.201.0.0/24') Not referenced — setting this variable has no effect on deployment in this application module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for Binary Authorization. (e.g., 'ALWAYS_ALLOW', 'REQUIRE_ATTESTATION') Not referenced — setting this variable has no effect on deployment in this application module. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | Path to the directory containing initialisation scripts. Defaults to the module's built-in scripts directory. Not referenced — setting this variable has no effect on deployment in this application module. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see, pin the LangFlow release, and learn which identity fields are fixed at the first deploy |
| Lab 4 — Runtime & Scaling | Lengthen the load-balancer timeout for long flows, and see why LangFlow stays at one pod with at least 2 GiB |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend & Cluster | Isolate the LangFlow namespace with a NetworkPolicy and tune shutdown and rollout timing, keeping the Gateway and database paths working |
| Lab 7 — StatefulSet / PVC | Inspect the per-pod disk LangFlow writes its uploads to, and **prove** persistence with a write–restart–read |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota, and see which quota sizes this module lets you set |
| Lab 9 — Reliability | See why a single LangFlow pod gets no PodDisruptionBudget, and add topology spread constraints |
| Lab 10 — Observability | Tune LangFlow's `/health` probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service next to the module's `db-init` |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share, prove a file survives a restart, and see why LangFlow's uploads do not go there |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as LangFlow's uid 1000, and encrypt it with CMEK |
| Lab 15 — Redis Cache | See what enabling Redis injects, and why LangFlow does not use it |
| Lab 16 — Database Backend | Add PostgreSQL extensions, expose the connection under alias names, and rotate the database password without breaking LangFlow |
| Lab 17 — Backup & Maintenance | Schedule the backup of the database and the `/data` disk, run one on demand, and understand when an import is refused |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the app database |
| Lab 19 — Access & Networking | Inspect the default Gateway (`nip.io` HTTPS, managed certificate, health check on `/health`), and optionally move it to your own domain |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
