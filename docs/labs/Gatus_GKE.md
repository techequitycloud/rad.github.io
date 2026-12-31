---
title: "Gatus on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Gatus on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Gatus on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Gatus_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–45 minutes, most of it the image build and
the first deploy; each feature lab 10–40 minutes; every lab end to end about 8 hours.

Gatus is an open-source status page and health-check monitor written in Go: it polls a list of
endpoints on its own schedule, evaluates conditions on each response (status code, response
time, body content), and shows the results on a public dashboard. The **Gatus on GKE Autopilot**
module builds a thin wrapper image with Cloud Build (`FROM ghcr.io/twin/gatus:<tag>`, the tag
taken from `application_version`; the default `latest` resolves to the pinned `v5.36.0`) and runs
it as a single-replica **Deployment** on the shared GKE Autopilot cluster, listening on port
**8080**, behind a Kubernetes `LoadBalancer` Service that answers plain HTTP on port 80 at an
ephemeral external IP. The wrapper adds only the module's `config.yaml` at `/config/config.yaml`
and an empty `/data` directory; the upstream image is distroless (**no shell**), so there is no
entrypoint script — and `kubectl exec` into the Gatus container cannot run `sh`, `ls` or `curl`.
This guide reads Gatus from outside instead: its API, the pod spec, and a throwaway debug pod.

The baked `config.yaml` defines **one example endpoint** — `https://example.org`, checked every
5 minutes for HTTP 200 and a response under 5000 ms — and stores history in SQLite at
`/data/data.db`, on a disk of its own by default. This lab starts without that disk, so **history
starts again whenever the pod is replaced**, until Lab 7. Gatus forces SQLite's WAL journal mode, which SQLite does
not support on network filesystems, so the module does not offer NFS as the fix; on GKE the safe
way to keep history is a per-pod **block persistent disk** (Lab 7). There is no database, no
secret, no bucket mount and no initialization job; everything else — networking, identity,
security and monitoring — comes from the App_GKE foundation.

> **Gatus's product is a background loop.** Checks run on timers inside the process, with no
> inbound request. On GKE the pod keeps running whether anyone visits or not, which is what a
> monitor needs. Keep it at **exactly one replica** (`min_instance_count = max_instance_count =
> 1`): every replica runs every check, so a second one doubles the probes and the alerts and
> keeps its own separate history.

> **Changing what Gatus monitors means rebuilding the image.** Endpoints, alerting and access
> control live in `config.yaml`, baked into the image from the Gatus application configuration's
> `scripts` directory; Gatus has no editing UI and no reload API. The dashboard has **no login by
> default**: anyone who reaches the address sees every endpoint and its results.

This lab is about operating the **GKE module and the Google Cloud platform**, not about writing
Gatus checks. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  proof that Gatus's own checks are running. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Several groups (13, 15–17) configure things this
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
| Task 1 | 1 | Deploy Gatus with defaults, prove its checks are running, and find every resource it created | 30–45 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the Gatus pod, keep it at exactly one replica, and learn which runtime settings take effect only at creation | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Require Google sign-in in front of the public dashboard with IAP | 30–40 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Add environment variables and secrets for `config.yaml`, isolate the namespace with a NetworkPolicy, and tune Service exposure and rollout timing | 25–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--stateful-workloads--backups-group-7) | 7 | Move Gatus's check history onto a per-pod block disk and **prove** it survives a pod replacement | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica monitor gets no PodDisruptionBudget, and add topology spread constraints | 20 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune the probes on `/health` (which also drive the Gateway health check), and add an uptime check that watches Gatus from outside | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--jobs--services-group-11) | 11 | Run ordered initialization Jobs, a CronJob that reads Gatus's status API, and a sibling service Gatus can monitor | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven build that is also the way to ship a new `config.yaml` | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | See what the NFS fields would do to Gatus's SQLite history, and why the module leaves NFS off | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, prove the mount from the pod spec, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See exactly which Redis variables the module injects — on an app that does not use Redis | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | See that Gatus has no database, and why the form's `database_type` is the one database field here that would provision something | 10 min | No | None |
| [Lab 17](#lab-17--backup-import-group-17) | 17 | See why the backup import has nothing to act on, and read the plan-time refusal | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Put the app behind the Gateway API load balancer with a zero-config `nip.io` HTTPS certificate (or your own domain) and control its static IP | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Gatus on GKE Autopilot from the RAD platform, prove its own checks are running, and
  locate every resource it provisions.
- Explain why a monitor must run exactly one replica, where its configuration and check history
  live, and how to make the history survive a pod replacement.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed object back — without a shell in the Gatus container.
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
- `curl` and `python3` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="gatus"              # application_name (Group 3) — change if you chose another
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
export WL="deploy/$SERVICE"                # the baseline workload is a Deployment
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Two more variables come from the running deployment and are set in Task 1: `LB_IP` (the
Service's external IP) and `URL`.

Because the Gatus image has no shell, this guide uses a short-lived debug pod whenever it needs
to look from inside the cluster:

```bash
kdebug() { kubectl run "dbg-$RANDOM" -n "$NS" --rm -i --restart=Never --quiet \
  --image=curlimages/curl:8.10.1 --command -- sh -c "$1"; }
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

> **One setting to change for this lab: `stateful_pvc_enabled = false`.** The module keeps the check history on a disk by default.
> The lab starts without it, so that Lab 7 can show the difference. On a site you use, leave it on.

The baseline is the module's defaults. Group 1 (`project_id`, `tenant_id`, `region`) is the only
group you must set, so it is covered here rather than in its own lab.

What the defaults give you: one Gatus pod (1 vCPU / 512 MiB limits) in a **Deployment**, with
`min_instance_count = max_instance_count = 1` (an HPA pinned to one replica); a `LoadBalancer`
Service on port 80 with an **ephemeral** external IP (`reserve_static_ip = false`, no Gateway);
no persistent disk, so history is on the pod's own disk; and one bucket, `gcs-<service>-backups`,
which the foundation creates for every deployment. There is no Cloud SQL database, no Redis, no
NFS mount, no secret and no initialization job.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Gatus (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. If a Gatus deployment already runs on the same tenant in this project — including the Cloud Run variant, which shares the tenant's names — set `tenant_id` to something distinct and update `TENANT` in your shell variables. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the image
   with Cloud Build (`FROM ghcr.io/twin/gatus:v5.36.0` for the default `latest`, plus
   `config.yaml`), creates the namespace, the bucket, the Deployment and the Service. A first
   deploy takes roughly **20–35 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources are
   > registered. The platform's create pipeline runs a second, Kubernetes-aware apply
   > automatically; expect two apply phases in the log. That second pass is also what picks up
   > the LoadBalancer IP for the `service_url` output.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,pvc,jobs,cronjobs -n "$NS"
   ```

   Expect a Deployment `$SERVICE` with one Ready pod, a `LoadBalancer` Service `$SERVICE` with an
   external IP, an HPA with `MINPODS 1  MAXPODS 1`, no PodDisruptionBudget (the module skips it
   when `max_instance_count` is 1), no PVC, and no Jobs or CronJobs.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also read it
   from the Service:

   ```bash
   export LB_IP=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   export URL="http://${LB_IP}"
   echo "$URL"
   ```

   This is plain HTTP on an ephemeral IP: it changes if the Service is recreated. Lab 19 adds a
   Gateway with an HTTPS certificate, or a reserved IP.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health and dashboard.** `/health` is the path of the startup, liveness and readiness probes:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"         # expect: 200
   curl -s "${URL}/" | grep -o "<title>[^<]*</title>"
   ```

   Expect `200` and the title `Health Dashboard | Gatus`. *The title and a 200 on `/` were
   recorded on this module in an earlier test.* If `LB_IP` is
   empty, the load balancer is still being provisioned; reach the pod meanwhile with
   `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80` and use `http://localhost:8080`.

2. **Prove Gatus's own checks are running** — a page that loads proves only that the web server
   is up:

   ```bash
   curl -s "${URL}/api/v1/endpoints/statuses" | python3 -c "import json,sys; \
   [print(e['name'], len(e.get('results') or []), (e.get('results') or [{}])[-1].get('success')) for e in json.load(sys.stdin)]"
   ```

   Expect one line: `example`, the number of results so far, and `True`. *An earlier test recorded this
   API answering 200 with the one example endpoint and a successful last result.* Results arrive
   every 5 minutes (the example's `interval`).

3. **Probe the pod the way kubelet does** — from inside the cluster, at the pod IP, without
   following redirects:

   ```bash
   POD_IP=$(kubectl get pods -n "$NS" -l app="$APP" -o jsonpath='{.items[0].status.podIP}')
   kdebug "curl -s -o /dev/null -w '%{http_code}\n' http://$POD_IP:8080/health"   # 200
   ```

4. **Read the wiring** (the container has no shell, so read the spec, not the environment):

   ```bash
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}{.spec.template.spec.containers[0].ports}{"\n"}{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"\n"}{.spec.strategy.type}{"\n"}'
   ```

   Expected: the image from your project's Artifact Registry, container port `8080`, liveness
   path `/health`, and strategy `RollingUpdate` (inferred, because NFS is off).

5. **History is not durable yet.** Note the result count from step 2, then replace the pod and
   run step 2 again:

   ```bash
   kubectl delete pod -n "$NS" -l app="$APP" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

   The count starts again from one — the old pod's SQLite file went with it. Lab 7 fixes that.
   *Code only; the test records did not test a pod replacement.*

There is no first-run sign-in: the dashboard is public and read-only. Lab 5 puts a Google
sign-in in front of it.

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `Gatus - GKE Dashboard (…)` (named after `application_display_name`, Lab 3). Google sends a verification email to new notification addresses. *Labels, notification channels and default alerts verified on `App_GKE`; not re-run on Gatus.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) to see the CPU panels move.

#### Watch out for

- Labels must be lowercase keys/values (GCP label rules). An invalid label fails the apply on the first GCP resource that rejects it.
- `support_users` is for alerting only. Access to the dashboard is controlled by IAP (Lab 5), not by this list.
- These alerts watch the Gatus **pod**. Gatus's own alerts about **your endpoints** are configured in `config.yaml` (Slack, email, PagerDuty and others), not here.

#### Revert

```hcl
support_users   = []
resource_labels = {}
```

Reverting deletes the channels, alerts and dashboard (unless another monitoring feature — an uptime check or `alert_policies` — keeps monitoring switched on).

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** Change what operators see about the application without disturbing any resource name, pin a Gatus release, and know which identity field must never change.

**You will:** set a display name and description and find where they surface · pin `application_version` and watch a new build roll out · understand why `application_name` is fixed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"gatus"` | **No** | Internal identifier for the application. (e.g., 'gatus', 'gatus-analytics') |
| `application_display_name` | `"Gatus"` | Yes | Human-readable name for the application. (e.g., 'Gatus', 'Gatus Analytics') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Gatus on GKE') |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image. Use a postgresql-prefixed tag (e.g., 'latest', 'postgresql-v2.11.3'). |

**What the Gatus fields in this group do.** All four are passed to the Gatus application
configuration:

- `application_display_name` becomes the name on the Cloud Monitoring dashboard. It does not
  change the title of Gatus's own page, which comes from `config.yaml`.
- `application_description` is recorded in the application configuration; on GKE it is
  documentation only.
- `application_version` is the `ghcr.io/twin/gatus` tag the wrapper is built `FROM`, passed as the
  build argument `GATUS_VERSION` (not `APP_VERSION`, which the foundation sets itself). `latest`
  is translated to the pinned `v5.36.0`; any other value is used verbatim, and Gatus tags carry a
  `v` prefix.
- `application_name` (`gatus`) is the base of every resource name — see *Watch out for*.

#### Step 1 — Configure

```hcl
application_display_name = "Gatus (lab)"
application_description  = "Gatus status page - lab"
application_version      = "<an exact ghcr.io/twin/gatus tag, e.g. vX.Y.Z>"
```

#### Step 2 — Apply

**Update**. The version change runs a Cloud Build build of the wrapper and rolls the Deployment;
the dashboard title updates in place. Check history starts again in the new pod (unless Lab 7's
disk is on). ~8 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Gatus (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}{.spec.template.spec.containers[0].image}{"\n"}'
# still $SERVICE — names did not move; the image now carries your tag
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Then run Task 2 step 2 again: the `example` endpoint is checked under the new version. *Version
bump, build and rollout verified on `App_GKE`;
not re-run on Gatus.*

#### Explore further

- Open the latest build log in **Cloud Build → History** and find `GATUS_VERSION` among the build
  arguments. Custom images are pulled with `imagePullPolicy: Always`, so a rebuilt image under a
  reused tag still reaches the pod.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded in every resource name; a change creates a new namespace, Deployment and buckets and removes the old ones.
- A tag that does not exist fails the Cloud Build step; the Deployment keeps the previous image.
- The baked `config.yaml` is written for the 5.x configuration schema; read the upstream release
  notes before jumping a major version. *Untested here.*
- With the inferred `RollingUpdate` strategy a rollout briefly runs the new pod beside the old
  one, so for a moment two Gatus processes run checks.

#### Revert

```hcl
application_display_name = "Gatus"
application_description  = "Gatus status page and health-check monitor on GKE Autopilot"
application_version      = "latest"     # triggers another build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Size the Gatus pod, understand why a monitor stays at exactly one replica, read how the image is built, and learn which runtime settings take effect only when the workload is created.

**You will:** read the HPA pinned to one replica · change the size of the pod and see it replaced · read the build configuration and the image-source switch · see the plan refuse VPA with a minimum above 1.
**Time:** 25–30 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false to provision supporting infrastructure only. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA). Recommended for GKE Autopilot clusters to reduce cost. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'custom' (default) to build a wrapper image via Cloud Build, or 'prebuilt' to deploy the official Gatus image directly. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Sets the HPA minReplicas field. (e.g., 1, 2) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed. Sets the HPA maxReplicas field. (e.g., 10, 20) |
| `container_image` | `""` | Yes | Image URI deployed to GKE. (e.g., 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `8080` | Yes | TCP port that the application listens on inside the container. Gatus defaults to 8080. |
| `container_resources` | see `variables.tf` | Yes | CPU/Mem limits for the Gatus container. Example: &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds the load balancer waits for a backend pod response. Valid range: 0–3600. (e.g., 300) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Dockerfile/Context for custom builds. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. Recommended to avoid registry rate limits. |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod for secure Unix socket connections to Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |
| `workload_type` | `"Deployment"` | **No** | Kubernetes workload controller type. Use 'Deployment' for stateless workloads (default for Gatus). |

**Why one replica.** Every Gatus process runs every check in `config.yaml` on its own timer and
keeps its own SQLite history. With `max_instance_count = 2` the HPA could start a second pod,
which would double the requests sent to your endpoints, send every alert twice, and show
whichever pod's history the Service routes you to. Keep `min_instance_count = max_instance_count
= 1`. Unlike Cloud Run, GKE does not stop an idle pod, so the loop keeps running with no visitors.

**How the Gatus fields here flow.**

- `container_resources` is passed to the Gatus application configuration, which hands
  `cpu_limit` and `memory_limit` to the foundation (requests and ephemeral-storage values are
  added by the wrapper). A changed size replaces the pod — see Step 3.
- `container_image_source = "custom"` (default) builds the wrapper with Cloud Build; `"prebuilt"`
  would deploy `ghcr.io/twin/gatus` directly, **without the module's `config.yaml`**, so the
  upstream image's own configuration would apply. *Untested on this module.* `container_image`
  overrides the image either way.
- `container_build_config` is merged over the application's build settings: your `build_args`
  are added to `GATUS_VERSION` (and can override it), and the foundation then adds `APP_VERSION`.
- `container_port` is passed to the application configuration and moves the container port and
  every probe; it must match Gatus's `web.port` (8080) in `config.yaml`.
- `workload_type` applies only without the disk. With the disk (Lab 7, and the module's default) the
  module always uses a `StatefulSet`.
- `timeout_seconds` is the backend timeout of the Gateway load balancer, so it has an effect only
  once Lab 19 or Lab 21 turns the Gateway on.
- `enable_cloudsql_volume = true` is refused at plan time while `database_type` is `NONE`;
  `cloudsql_volume_mount_path` and `container_protocol` have nothing to act on here.

#### Step 1 — Configure

```hcl
container_resources = {
  cpu_limit    = "1000m"
  memory_limit = "1Gi"          # the pod is replaced with this size (see Verify)
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
service_labels      = { tier = "monitoring" }
```

#### Step 2 — Apply

**Update**. The pod is replaced with the new size: the old pod stops before the new one starts, so expect a short gap. ~3–5 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 1
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get svc "$SERVICE" -n "$NS" --show-labels | grep -o "tier=monitoring"
```

Expected: the resource columns show the sizes you set (`1` CPU / `1Gi` limits, `500m` / `512Mi`
requests; Autopilot can round a size up to one it allows): the pod is replaced with the new size.
*Read from the code (`App_GKE/container_sizes.tf`).* `service_labels` is create-time only on the
Service, so the label may be absent although the apply is green.

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` with `min_instance_count
  = 2` — the plan fails because VPA removes the HPA. With `min_instance_count = 1` VPA applies,
  `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`, and the HPA is gone; Gatus still runs one pod.
- `deploy_application = false` keeps everything but the workload — and so stops all monitoring.

#### Watch out for

- Do not raise `max_instance_count` (above).
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `container_image_source`'s form text is accurate here; the Cloud Run variant's mentions a
  database mapping that does not exist.

#### Revert

```hcl
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
service_labels      = {}
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

---

### Lab 5 — Identity-Aware Proxy (Group 5)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the Gatus dashboard — which otherwise has no login at all.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access Gatus. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. (e.g., ['group:engineering@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. Required when enable_iap is true. |
| `iap_support_email` | `""` | Yes | Support email shown on the IAP consent screen. Required when enable_iap is true. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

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

Set `HOST` first as in Lab 19 Step 3. Open `https://$HOST/` in a browser signed in as an authorised user: after sign-in you see the Gatus dashboard. A user not on the list sees an IAP access-denied page. *IAP on the Gateway verified on `App_GKE`; not re-run on Gatus.*

#### Explore further

- IAP also covers `/api/v1/endpoints/statuses`, so a script or status widget that reads the API needs an IAP-authorised identity. Kubernetes probes are unaffected: they call the pod directly.
- If the dashboard is meant to be a **public** status page, leave IAP off; use Gatus's own `security` block in `config.yaml` if only part of it should be private.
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

### Lab 6 — GKE Backend & Cluster (Group 6)

> **Objective:** deliver environment variables and secrets the way `config.yaml` can use them, isolate the namespace with a NetworkPolicy without breaking Gatus's outbound checks, and tune Service exposure and rollout timing.

**You will:** add a plain variable and a Secret Manager secret and read them back from the pod spec · watch a credential-named plain variable move into a Kubernetes Secret · enable network segmentation and see which kinds of check it still allows · tune grace period and rollout timeout.
**Time:** 25–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1). Multi-Cluster Services needs a registered fleet and service mesh needs Cloud Service Mesh — both optional and not used here.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the pod at runtime. Use for non-sensitive Gatus configuration (e.g., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. Valid range: 0–300. (e.g., 30) |
| `gke_cluster_name` | `""` | **No** | Name of the target GKE Autopilot cluster. Leave empty to auto-discover a Services_GCP-managed cluster. |
| `namespace_name` | `""` | **No** | Kubernetes namespace in which the Gatus workload is deployed. Leave empty to auto-generate from application_name and tenant_id. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Yes | Kubernetes Service session affinity. Use 'None' for stateless or 'ClientIP' to pin requests to the same pod. |
| `enable_multi_cluster_service` | `false` | Yes | Registers the service with GKE Multi Cluster Services for cross-cluster routing. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Injects Anthos Service Mesh (Istio) sidecar proxies into the pod. |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits for the pod to terminate before force-killing. (e.g., 30) |
| `deployment_timeout` | `1800` | Yes | Maximum seconds to wait for the GKE deployment to reach a healthy state before reporting failure. (e.g., 600) |
| `network_tags` | `[]` | Yes | GCE network tags applied to GKE nodes in the cluster. Used for firewall rules. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_network_segmentation` | `false` | **No** | Applies Kubernetes NetworkPolicy rules to restrict pod-to-pod traffic within the namespace. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

**Environment variables and Gatus.** Gatus takes its settings from `config.yaml`, not from the
environment. It does expand `${NAME}` references inside `config.yaml` from the environment, which
is how a webhook token or SMTP password is meant to reach an alerting provider — but the baked file
references none, so the variables in this lab reach the pod and change nothing until
`config.yaml` uses them (a rebuild). The form's example, `DISABLE_TELEMETRY`, is not a Gatus
setting.

**Network segmentation and Gatus.** With `enable_network_segmentation = true` the module's
NetworkPolicy denies all egress except a short list: DNS (53), **TCP 443 to any address**, the
metadata server on port 80, pods in the same namespace, and the NFS server and Redis when they are
configured. Gatus's checks are outbound traffic, so under that policy an HTTPS check works, while
a check on plain HTTP (port 80), any other TCP port, or ICMP is dropped and reported as down.
*Read from `App_GKE/network_policy.tf`; not tested on Gatus.*

#### Step 1 — Configure

```bash
printf 'lab-demo-value' | gcloud secrets create lab-webhook-token --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  LAB_LEVEL          = "info"               # plain
  LAB_WEBHOOK_SECRET = "not-a-real-secret"  # credential-named: moved into a Kubernetes Secret
}
secret_environment_variables     = { WEBHOOK_TOKEN = "lab-webhook-token" }   # existing secret by NAME
enable_network_segmentation      = true
termination_grace_period_seconds = 60
deployment_timeout               = 2400
```

#### Step 2 — Apply

Creates a NetworkPolicy and the secret plumbing; the pod template changes, so the pod is replaced
(and history restarts unless Lab 7's disk is on). 5–10 minutes.

#### Step 3 — Verify

```bash
# Variables on the pod spec (the container has no shell, so read the spec)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "LAB_|WEBHOOK"
# LAB_LEVEL with a plain value; LAB_WEBHOOK_SECRET and WEBHOOK_TOKEN from a Secret

kubectl get networkpolicy -n "$NS"
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'   # 60

# The dashboard and Gatus's own HTTPS check still work
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"                       # 200
```

Then run Task 2 step 2 after the next 5-minute interval: the `example` check (HTTPS) still
succeeds. *Plain and secret-backed variables and the NetworkPolicy verified on `App_GKE` and `Odoo_GKE`; not re-run on Gatus.*

#### Explore further

- From another namespace, try to reach Gatus directly — it should time out:
  `kubectl run np-test -n default --rm -i --restart=Never --image=curlimages/curl:8.10.1 -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/health`.
- `session_affinity = "ClientIP"` has no visible effect with one replica.
- `service_type = "ClusterIP"` removes the external IP (a public status page then needs the
  Gateway, Lab 19); keep `LoadBalancer` otherwise.

#### Watch out for

- **Segmentation can turn your monitor's checks red.** Any endpoint Gatus checks over plain HTTP,
  a non-443 TCP port or ICMP will start failing the moment the policy is applied — the targets
  are fine; Gatus can no longer reach them.
- `network_tags` is forwarded but the foundation never applies it to anything; setting it changes
  nothing.
- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app. If you ever pin them, pin them to the derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy = "Recreate"` stops the old pod before starting the new one, so there is
  never a moment with two Gatus processes running checks; the inferred `RollingUpdate` briefly
  overlaps them. With a persistent disk (Lab 7) the workload is a StatefulSet, which replaces the
  pod in place.
- Secret values are read at **pod start**; a new secret version needs a pod restart.

#### Revert

```hcl
environment_variables            = {}
secret_environment_variables     = {}
enable_network_segmentation      = false
termination_grace_period_seconds = 30
deployment_timeout               = 1800
```

Then delete your own secret: `gcloud secrets delete lab-webhook-token --project="$PROJECT"`.

---

### Lab 7 — Stateful Workloads & Backups (Group 7)

> **Objective:** Keep Gatus's check history across pod replacements by moving it onto a per-pod block persistent disk, and prove it with a replace-and-re-read.

**You will:** switch the workload to a StatefulSet with a PVC mounted at `/data` · record the
history count, delete the pod, and read the count back · see what the two backup fields here do for
Gatus. **Time:** 30 min · **Cost:** one 10 GiB standard persistent disk · **Prerequisites / external
setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup job. Leave empty to disable. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7, 30) |
| `stateful_pvc_enabled` | `true` | **No** | Enables PersistentVolumeClaim templates in the StatefulSet spec (a real block device, not gcsfuse). Gatus hardcodes SQLite WAL journal mode for its optional history store (no config option disables it), and WAL is documented by SQLite itself as unsupported on network filesystems -- so a block PVC is the ONLY storage option in this catalogue verified safe for Gatus's durable history. Gatus runs stateless with an ephemeral SQLite file by default; set true (with stateful_pvc_mount_path = /data and stateful_pvc_storage_class = "rad-hdd-rwo" for HDD, not the SSD-backed default) only for durable check-history across restarts. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Only used when stateful_pvc_enabled is true. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Filesystem path inside each pod container where the per-pod PVC is mounted. For Gatus this is the SQLite history-store directory baked into config.yaml (storage.path = /data/data.db). (e.g., '/data') |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. Gatus's SQLite history store needs no SSD IOPS and the default SSD-backed 'standard-rwo' class draws the tight regional SSD_TOTAL_GB quota, so this defaults to 'rad-hdd-rwo' (HDD, pd-standard, can take the snapshots the nightly backup needs) -- still a real block device, so WAL-mode SQLite works correctly. (e.g., 'standard', 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service alongside the StatefulSet. |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created, updated, and deleted in the StatefulSet. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update Strategy for StatefulSet. 'RollingUpdate' vs 'OnDelete'. |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave fsGroup unset. |

**Why a block disk, and why `/data`.** The baked `config.yaml` sets `storage.type: sqlite` and
`storage.path: /data/data.db`, and Gatus opens SQLite in WAL mode, which needs file locking that
network filesystems do not guarantee. A per-pod PVC is a real block device, so it is the storage
the module recommends (see the `stateful_pvc_enabled` description); `stateful_pvc_mount_path`
already defaults to `/data`, the directory the app writes. If you rename the mount path, the PVC
mounts and Gatus keeps writing to the pod's own disk — change `config.yaml` too (a rebuild).

**The two backup fields** (`backup_schedule`, `backup_retention_days`). Gatus has no Cloud SQL
database, so there is no database export CronJob, and on the baseline (no disk) no backup job at
all. With the disk of this lab the foundation creates the CronJob `$SERVICE-files-export` on
`backup_schedule`: its pod takes a snapshot of the disk (`data-$SERVICE-0`), makes a temporary
disk from it, and the job `$SERVICE-files-archive` writes `backups/backup-<time>.tar.gz` (the
files, and a checked copy of each SQLite database) to `gcs-$SERVICE-backups`; snapshot, temporary
disk and job are removed afterwards. After a new archive is complete the job removes its own
archives older than `backup_retention_days` and keeps the newest three. *Read from the
foundation's code (`App_GKE/files_backup.tf`); not run on Gatus.*

#### Step 1 — Configure

```hcl
stateful_pvc_enabled      = true
stateful_pvc_size         = "10Gi"
stateful_pvc_mount_path   = "/data"         # where config.yaml writes data.db
stateful_pvc_storage_class = "rad-hdd-rwo"     # HDD pd-standard (does not draw the SSD quota)
```

Before applying, record the current history count (Task 2 step 2). It will be lost once — the
Deployment's pod and its disk are replaced by the StatefulSet's.

#### Step 2 — Apply

**Update** (warning: `workload_type` and `stateful_pvc_enabled` are not update-safe). The
Deployment is deleted and a StatefulSet `$SERVICE` with one pod (`$SERVICE-0`) and a PVC is
created. ~5–10 minutes. If the apply fails with the Kubernetes provider's "Missing Resource
Identity After Update" error, re-run **Update**.

#### Step 3 — Verify

```bash
export WL="statefulset/$SERVICE"
kubectl get statefulset,pvc -n "$NS"                     # 1/1 ready; PVC Bound, 10Gi, rad-hdd-rwo
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].volumeMounts[*]}{.mountPath}{"\n"}{end}'   # includes /data

count() { curl -s "${URL}/api/v1/endpoints/statuses" | python3 -c "import json,sys; print(sum(len(e.get('results') or []) for e in json.load(sys.stdin)))"; }
sleep 600; count                                          # wait for at least two checks, note the number
kubectl delete pod "$SERVICE-0" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
count                                                     # the same number or higher — not 1
```

The second count must not start again from one; that is the proof that history now lives on the
disk. *The StatefulSet/PVC conversion and write–restart–read are verified on `App_GKE`; on Gatus, persistence across a pod replacement
was not tested in the test records.* The `LB_IP` does not change: the Service survives the
switch.

#### Explore further

- Look at the disk: `kubectl get pv -o custom-columns=NAME:.metadata.name,CLAIM:.spec.claimRef.name,CLASS:.spec.storageClassName,SIZE:.spec.capacity.storage`.
- `stateful_fs_group` (default `0`) sets the pod's `fsGroup`, which decides group ownership of the
  mounted disk. *How it interacts with the Gatus image's user was not tested.*
- The StatefulSet replaces its one pod in place on every update, so there is never a second Gatus
  process — the rollout overlap described in Lab 4 does not happen here.

#### Watch out for

- **The PVC outlives the workload.** Scaling down or switching back to a Deployment keeps the disk
  (and its quota) until you delete the PVC.
- `standard-rwo` (SSD) draws the tight regional SSD quota; the module's default `rad-hdd-rwo` is HDD.
- `stateful_pvc_size` can be raised but not lowered.

#### Revert

```hcl
stateful_pvc_enabled = false
```

Set `WL="deploy/$SERVICE"` again, then delete the leftover claim:
`kubectl delete pvc -n "$NS" --all` (this deletes the history).

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap what the Gatus namespace can request, and see the quota block a pod that would exceed it.

**You will:** add a namespace ResourceQuota sized for Gatus plus a rollout · read its usage · try a quota that is too tight and watch the rollout stall.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed across all pods in the namespace. Leave empty for no quota. (e.g., '4', '4000m') |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed across all pods in the namespace. Leave empty for no quota. (e.g., '8', '8000m') |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods in the namespace. Must use binary unit suffixes (e.g., '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods in the namespace. Must use binary unit suffixes (e.g., '8Gi', '16384Mi'). |

#### Step 1 — Configure

```hcl
enable_resource_quota  = true
quota_cpu_requests     = "2"
quota_cpu_limits       = "4"
quota_memory_requests  = "2Gi"     # binary suffixes: a bare number means bytes
quota_memory_limits    = "4Gi"
```

The baseline pod requests and limits 1 vCPU / 512 MiB. Size the quota for **two** pods: under the
inferred `RollingUpdate` strategy the new pod starts before the old one stops.

#### Step 2 — Apply

**Update** (warning: `enable_resource_quota` is not update-safe). A ResourceQuota is created; the
pod is not restarted. ~2 minutes.

#### Step 3 — Verify

```bash
kubectl get resourcequota -n "$NS"
kubectl describe resourcequota -n "$NS" | sed -n '/Resource/,$p'     # Used vs Hard
```

*ResourceQuota creation and enforcement verified on `App_GKE`; not re-run on Gatus.*

#### Explore further

- Set `quota_memory_limits = "600Mi"` and roll the workload (`kubectl rollout restart "$WL" -n "$NS"`):
  the new pod cannot be admitted beside the old one and `kubectl get events -n "$NS"` shows
  `exceeded quota`. Set `deployment_strategy = "Recreate"` (Lab 6) and it goes through, because the
  old pod is removed first. Revert the limit afterwards.
- A debug pod (`kdebug`) also counts against the quota.

#### Watch out for

- Quota memory values need `Mi`/`Gi`; plan-time validation rejects a bare integer.
- Jobs and sibling services (Lab 11) count too.

#### Revert

```hcl
enable_resource_quota = false
quota_cpu_requests    = ""
quota_cpu_limits      = ""
quota_memory_requests = ""
quota_memory_limits   = ""
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** Understand how the reliability settings apply to a single-replica monitor, and why the module deliberately skips the PodDisruptionBudget for it.

**You will:** confirm there is no PDB at one replica · add topology spread constraints and see them on the pod spec · read the plan-time refusal for custom SQL scripts.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes the custom SQL scripts as the root database user. |
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget (PDB) that limits how many pods can be simultaneously unavailable during voluntary disruptions. |
| `pdb_min_available` | `"1"` | Yes | Minimum number or percentage of pods that must remain available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds Kubernetes TopologySpreadConstraints to distribute pods evenly across GKE node zones. |
| `topology_spread_strict` | `false` | Yes | Controls the whenUnsatisfiable behaviour of the topology spread constraint. When true, pods are rejected if the spread constraint cannot be satisfied. |

**A PDB needs two replicas — and Gatus must have one.** The module creates a PDB only when
`max_instance_count > 1`; with one replica, a PDB of `min_available = 1` would permit zero
evictions and block every Autopilot node upgrade. The usual way to survive a drain — run two
replicas — is wrong for Gatus (Lab 4: duplicate checks and alerts). So for Gatus a node upgrade
means a brief gap: the pod is evicted, rescheduled, and checks resume. With Lab 7's disk the
history survives the move.

**Custom SQL scripts** (`enable_custom_sql_scripts` and the three fields after it) run SQL files
from a bucket against the app's Cloud SQL database. Gatus has none, so `enable_custom_sql_scripts
= true` is refused at plan time.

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

With one replica the constraints have nothing to spread; they matter only for apps with several
replicas. *PDB and topology spread verified on `App_GKE`; not re-run on Gatus.*

#### Explore further

- Set `enable_custom_sql_scripts = true` with any bucket and path: the plan fails with
  `enable_custom_sql_scripts = true requires database_type to be set to a valid database engine
  (not "NONE")`. Nothing is changed.

#### Watch out for

- Do not raise `max_instance_count` to get a PDB; you would get two monitors instead.

#### Revert

```hcl
enable_topology_spread    = false
enable_custom_sql_scripts = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune Gatus's own probes — which on this module also drive the Gateway health check — and add an uptime check so that something outside Gatus watches the monitor.

**You will:** change the liveness probe and read it back on the pod · enable an uptime check and see when the module actually creates it · add an alert on container restarts.
**Time:** 30 min · **Cost:** a Cloud Monitoring uptime check (free tier covers it) · **Prerequisites / external setup:** a reserved static IP or the Gateway (Lab 19) before the uptime check is created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness Probe config. Gatus exposes /health for health checks. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup Probe config. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime Check config. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**On Gatus these two probe variables are live.** On most GKE modules `health_check_config` and
`startup_probe_config` are inert. Here the Gatus wrapper maps them straight into the application
configuration (`liveness_probe = var.health_check_config`, `startup_probe = var.startup_probe_config`
in `Gatus_GKE/gatus.tf`), and the foundation takes the pod's liveness and readiness probes — and
the Gateway's `HealthCheckPolicy` — from that liveness probe. The defaults probe `/health` on 8080:
startup every 10 s for up to 30 failures after 30 s; liveness every 30 s, 3 failures. `/health`
returns 200 with no redirect, which is what the Gateway health check needs.

**Who watches the watcher?** Gatus's own checks prove your endpoints are up, not that Gatus is.
An uptime check from Cloud Monitoring is the outside view. On GKE the module creates one only for
a stable public address: a reserved static IP (`reserve_static_ip = true`, Lab 19), a domain, or
the Gateway. With the baseline's ephemeral IP, `enabled = true` is accepted and **no check is
created** (`App_GKE/monitoring.tf`). Do not make Gatus check its own URL instead: it then reports
its own health from inside, which says nothing when the pod is down.

#### Step 1 — Configure

```hcl
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"
  initial_delay_seconds = 30
  timeout_seconds       = 10
  period_seconds        = 20        # visible change from 30
  failure_threshold     = 3
}
reserve_static_ip   = true          # Group 19: gives the uptime check a stable host
uptime_check_config = { enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "gatus-restarts"
  metric_type        = "kubernetes.io/container/restart_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 0
  duration_seconds   = 60
  aggregation_period = "300s"
  per_series_aligner = "ALIGN_DELTA"
}]
```

#### Step 2 — Apply

**Update** (warning: `uptime_check_config` is not update-safe). The pod is replaced with the new
probe; a regional static IP is reserved, so **the Service's IP changes** — re-read `LB_IP` and
`URL` (Task 1 step 4). The uptime check and alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.containers[0].livenessProbe.httpGet.path}{" "}{.items[0].spec.containers[0].livenessProbe.periodSeconds}{"\n"}'
# /health 20
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host)"     # host <ip>.nip.io, path /health
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep -i gatus
```

*Probe tuning, uptime-check creation rules and custom alerts verified on `App_GKE`; the probe mapping above is read from the Gatus
wrapper's code, not tested on Gatus.*

#### Explore further

- Set `path = "/nonexistent"` in `health_check_config` and update: Gatus returns 404 there, the
  pod is restarted repeatedly (`kubectl get pods -n "$NS" -w`), and with the Gateway on, the load
  balancer marks the backend unhealthy. Revert straight away.
- Remove `reserve_static_ip` and confirm the uptime check is deleted on the next update.

#### Watch out for

- A probe on a path that redirects passes kubelet (2xx/3xx) but fails the Gateway's health check
  (literal 200). `/health` returns 200.
- An over-aggressive `startup_probe_config` restarts the pod before it finishes starting; Gatus
  starts in seconds, but leave the defaults unless you have a reason.

#### Revert

```hcl
health_check_config = { enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
reserve_static_ip   = false     # the Service gets a new ephemeral IP: re-read LB_IP
```

---

### Lab 11 — Jobs & Services (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob that reads Gatus's status API, and a sibling service inside the namespace that Gatus could monitor.

**You will:** add an ordered two-Job chain · add a CronJob and run it on demand · add an `nginx` sibling and reach it by its injected URL from a debug pod.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Init Jobs. Kubernetes Jobs to run before app starts. Gatus has no external database and needs no init job by default -- its SQLite history store initialises itself on first startup; this list is available for any operator-supplied bootstrap job. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. (e.g., '0 2 * * *') |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services. Removing an entry that has a persistent_volume deletes that disk with its data. |

Gatus ships with **no** initialization jobs (the default list is empty, and its SQLite store
creates itself on first start), so the list below adds jobs rather than replacing one. Jobs and
CronJobs use their own images; nothing here runs inside the shell-less Gatus image.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
    needs_db         = false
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
  name     = "lab-status"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["curl -s -o /dev/null -w 'gatus api %{http_code}\\n' http://<SERVICE>/api/v1/endpoints/statuses"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL on the Gatus pod
  image = "nginx:alpine"
  port  = 80
}]
```

Replace `<SERVICE>` with the value of `$SERVICE`: the Gatus Service answers on port 80 inside the
namespace.

#### Step 2 — Apply

**Update**. New Jobs, a CronJob, a Deployment and Service for `nginx`, and a rollout of Gatus (it
gains `NGINX_URL`). The apply waits ~45 s for `lab-base`. ~8 minutes.

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE

kubectl create job lab-status-manual --from=cronjob/"$SERVICE"-lab-status -n "$NS"
kubectl wait --for=condition=complete job/lab-status-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-status-manual                              # gatus api 200

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[?(@.name=="NGINX_URL")]}{.value}{"\n"}{end}'
# http://<SERVICE>-nginx:80
kdebug "curl -s -o /dev/null -w '%{http_code}\n' http://$SERVICE-nginx:80/"                   # 200
```

To have Gatus actually check the sibling you would add an endpoint with `url: "${NGINX_URL}"` to
`config.yaml` and rebuild (Lab 12). Note that this is a check that keeps Gatus's own namespace
busy, not the outside world; real targets belong outside the cluster. *Ordered jobs, CronJobs and
sibling services verified on `App_GKE`; not
re-run on Gatus.*

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs are re-created only when their definition changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-status-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Group 12)

> **Objective:** Switch Binary Authorization on for this app, see what it does and does not do, and understand how the GitHub-triggered Cloud Build pipeline and the Cloud Deploy promotion pipeline are configured.

**You will:** enable Binary Authorization and read back the cluster setting and the project policy · see that the default policy blocks nothing · walk through the CI/CD trigger, which is also how a changed `config.yaml` reaches Gatus.
**Time:** 20 min for Binary Authorization; +40 min for CI/CD if you have a repo · **Cost:** none for BinAuthz; Cloud Build minutes for CI/CD · **Prerequisites / external setup:** **[External setup required for CI/CD]** a GitHub repository containing a Dockerfile, plus a GitHub Personal Access Token (`repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger that automatically builds and deploys the application when code is pushed to the configured GitHub repository. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT) used to authenticate Cloud Build to the GitHub repository. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Preferred for organisation-level repositories. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. Only used when enable_cicd_trigger is true. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger to be true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Cloud Deploy Stages. Defines promotion pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true    # the mode is the foundation default, ALWAYS_ALLOW
```

The evaluation mode cannot be chosen on this module: `binauthz_evaluation_mode` is declared in
Group 0 but not forwarded, so the foundation's default `ALWAYS_ALLOW` (every image runs) always applies.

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

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster. *Binary Authorization on GKE verified on `App_GKE`; not re-run on Gatus.*

#### CI/CD walkthrough (read-only unless you have a repository)

Gatus's checks live in `config.yaml`, baked into the image. Keeping a copy of the Gatus build
context (the `Dockerfile` and `config.yaml` from the application's `scripts` directory) in your
own repository and pointing the trigger at it turns "add a check" into "commit and push".
With a repository and token you would set:

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Verify with `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, push a commit that adds an endpoint to `config.yaml`, and watch **Cloud Build → History** build and roll out a new image; the new endpoint then appears in `/api/v1/endpoints/statuses` (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). Adding `enable_cloud_deploy = true` creates a delivery pipeline (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) and one namespace per stage; promotions to `prod` wait for approval.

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

> **Objective:** Understand what the NFS fields would do to Gatus, and why the module leaves NFS off and recommends a block disk instead.

**You will:** read the module's own caution · see where the share would be mounted · (optionally) mount it and confirm Gatus's SQLite file moves onto it.
**Time:** 10 min reading; +15 min for the optional step · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** a Services_GCP NFS server, for the optional step.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod. CAUTION for Gatus: its optional SQLite history store hardcodes WAL journal mode (no config option disables it), and SQLite's own documentation warns WAL is unsupported on network filesystems. Prefer stateful_pvc_enabled (a real block device) for durable history on GKE; only use NFS here if you accept the corruption risk or disable the SQLite history store entirely. |
| `nfs_mount_path` | `"/data"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. Defaults to /data to match Gatus's baked-in storage.path (/data/data.db) -- see the enable_nfs caution above before enabling. (e.g., '/data') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. The deployment ID is appended to ensure uniqueness. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**Gatus and NFS.** `enable_nfs` is off by default. `nfs_mount_path` defaults to `/data`, the
directory holding `data.db`, so turning NFS on would put Gatus's SQLite history on the share —
and Gatus opens SQLite in WAL mode, which SQLite documents as unsupported on network filesystems
(the module's own `enable_nfs` description says so). The module therefore recommends the per-pod
block disk of Lab 7 for durable history. With NFS on, the inferred deployment strategy also
becomes `Recreate` (so two pods never share the file), and the NFS server's address becomes the
default Redis host — which Gatus does not use. `job_active_deadline_seconds` appears in this group
on other modules; on Gatus it is not forwarded and does nothing.

#### Step 1 — Configure (optional, throwaway deployment only)

```hcl
enable_nfs     = true
nfs_mount_path = "/data"     # Gatus's history directory
```

#### Step 2 — Apply

**Update**. The pod template gains the NFS volume and the pod is recreated (strategy `Recreate`).
~5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}{range .spec.template.spec.volumes[*]}{.name}{"\t"}{.nfs.server}{"\t"}{.nfs.path}{"\n"}{end}'
# Recreate, and nfs-data-volume  <nfs-ip>  /share/<SERVICE>
```

Then run Task 2 step 2: Gatus starts and records results, but on a filesystem whose locking WAL
mode cannot rely on. *NFS mounting verified on `App_GKE`; Gatus on NFS was not tested.*

#### Watch out for

- A healthy start is not evidence of safety: SQLite lock problems show up under contention or after
  an unclean stop, not on the first boot.
- If you also enable Lab 7's disk at the same `/data` path, Kubernetes rejects two volumes on one
  mount path — use one or the other.

#### Revert

```hcl
enable_nfs = false
```

The history written while NFS was on stays on the share and is not copied back.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an extra bucket, mount it into the Gatus pod with the GCS Fuse CSI driver, prove the mount is wired, and encrypt the module's buckets with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` · prove the mount from the pod spec and the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage bucket configurations. Gatus does not require file storage; leave as default unless you need additional buckets. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse Volumes. Mounts GCS buckets via CSI. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the Cloud KMS encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from Artifact Registry. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

Gatus itself never reads or writes a bucket: its configuration is baked in and its history is
SQLite on `/data`. A bucket mount is useful only if you change `config.yaml` to use it. The one
bucket the module always creates is `gcs-<service>-backups`, for the foundation's backup, which
has nothing to back up on the baseline (Lab 17).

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
  readonly   = true                    # Gatus has no reason to write here
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket
and possibly a KMS key are created, and the pod is recreated with the Fuse sidecar. ~8 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.readOnly}{"\n"}{end}'
# /srv/gcs  true
```

The Gatus container has no shell, so you cannot list the mount from inside it; the pod spec and
the bucket are the evidence. *Bucket creation, GCS Fuse mounts and CMEK verified on `App_GKE`; not re-run on Gatus.*

#### Explore further

- Note that `gcs-$SERVICE-backups` exists with no objects: `gcloud storage ls "gs://gcs-$SERVICE-backups/"`.
- A writable mount for a non-root process needs explicit `uid`/`gid`/mode options, because the GKE
  Fuse driver does not default to a writable owner.

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**.
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs if you set it.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.
- Never mount a bucket at `/data`: SQLite on GCS Fuse is not safe, and a GCS mount path must not equal the PVC mount path (plan-time check).

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** See exactly which Redis variables the module injects, on an app that does not use Redis — and why the right setting for Gatus is off.

**You will:** enable Redis and read the injected variables from the pod spec · change the port and see it follow · confirm the password field on this module has no effect.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** a Redis host — the shared NFS server (Lab 13) or a Memorystore private IP.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Injects `REDIS_HOST`, `REDIS_PORT` and (without a password) `REDIS_URL`. Requires a host: `redis_host`, or NFS (plan-time check). Set `false` for apps that do not use Redis. |
| `redis_host` | `""` | Yes | Redis host; empty = the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM). |
| `redis_port` | `"6379"` | Yes | Port; validated as a number at plan time. |

Gatus does not use Redis; nothing in `config.yaml` reads these variables, and `enable_redis`
defaults to `false`. With it on and `redis_host` empty, the default host is the NFS server's
address, so the plan needs an explicit `redis_host`, `enable_nfs = true`, or an NFS server it can discover in the project. The password field
(`redis_auth`) is declared by this module but **not forwarded** to the foundation, so setting it
changes nothing.

#### Step 1 — Configure

```hcl
enable_redis = true
redis_host   = "10.0.0.10"     # any private address; Gatus never connects to it
redis_port   = "6380"
```

#### Step 2 — Apply

**Update**. The pod template changes and the pod is replaced. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.0.0.10
# REDIS_PORT  6380
# REDIS_URL   redis://10.0.0.10:6380
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"     # 200: Gatus ignores them
```

*Redis variable injection verified on `App_GKE`;
not re-run on Gatus.*

#### Watch out for

- With network segmentation (Lab 6) on, the NetworkPolicy also opens egress to the Redis host.

#### Revert

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** See that Gatus runs with no database, and understand why `database_type` is the one field in this group that would still provision something.

**You will:** read the baseline's absence of database wiring · understand what each field here would do · see the plan-time refusals.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Database engine. Gatus has no external database (its optional history store is a local SQLite file), so this defaults to NONE. (e.g., 'NONE') |
| `application_database_name` | `"gatus"` | Yes | Name of the database to create within the Cloud SQL instance. (e.g., 'gatus') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"gatus"` | Yes | Username of the database user created for the application. (e.g., 'gatus') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database. (e.g., ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Not applicable to Gatus (PostgreSQL only). |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins. Not applicable to Gatus (PostgreSQL only). |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of the database user password. |
| `rotation_propagation_delay_sec` | `90` | Yes | Time in seconds to wait after a new database password is written to Secret Manager before restarting GKE pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**Gatus has no SQL database.** Its history is SQLite inside the pod (Lab 7), and its settings are
in `config.yaml`. The baseline creates no Cloud SQL database, no user, no password secret, and no
Cloud SQL proxy.

**`database_type` is live on GKE — leave it at `NONE`.** The Gatus wrapper merges the form's
`database_type` into the application configuration (`Gatus_GKE/gatus.tf:58`) and also forwards it
to the foundation, so choosing `POSTGRES` would create a database, user and password secret and
inject `DB_*` variables that Gatus never reads. (On the Cloud Run variant the same field is
ignored.) The other fields in this group — names, password length, extensions, plugins, rotation
and the `db_*_env_var_name` aliases — act only when a database exists, so at `NONE` they do
nothing.

#### Step 1 — Verify the baseline has no database

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[*]}{.name}{"\n"}{end}'    # only the gatus container: no cloud-sql-proxy
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c '^DB_'   # 0
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"            # no db-password secret
```

*No-database behaviour on GKE: Verified on Homepage_GKE (2026-11-18 representative run).*

#### Explore further

- Set `enable_auto_password_rotation = true` or `enable_postgres_extensions = true` and run
  **Update** — nothing changes, because there is no database for them to act on.

#### Watch out for

- Do not set `database_type = "POSTGRES"` "to be safe": it bills a database nobody uses.

#### Revert

Nothing to revert if you only read; otherwise restore `database_type = "NONE"`.

---

### Lab 17 — Backup Import (Group 17)

> **Objective:** See why the backup import has nothing to act on for Gatus, and read the plan-time refusal.

**You will:** try to enable the import and read the error · note what does and does not back up Gatus.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to import. |
| `backup_format` | `"sql"` | Yes | Backup file format. (e.g., 'sql', 'tar', 'gz', 'auto') |

The import restores a backup: a SQL dump into the app's Cloud SQL database or, for a site without
a database, the files backup onto its disk. On the baseline Gatus has no database, no disk and no
bucket of its own, so `enable_backup_import = true` is refused at plan time, and the remaining
fields are unused. Gatus's own state is its SQLite history on `/data`; with Lab 7's disk the
`files-export` CronJob archives it (Lab 7), and a restore is then into a **new** site with
`backup_file = "backups/backup-<time>.tar.gz"`. The configuration needs no backup beyond your
copy of `config.yaml`.

#### Step 1 — Configure

```hcl
enable_backup_import = true
```

#### Step 2 — Apply

**Update**. On the baseline the plan fails with the message `enable_backup_import = true,
but this site has no database, no disk of its own, no shared disk and no bucket of its own:
there is nothing to restore into`. Nothing is changed.

*Read from the foundation's code (`App_GKE/validation.tf`, rule 6); not run on Gatus.*

#### Revert

```hcl
enable_backup_import = false
```

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Serve the app over HTTPS through the Gateway API global load balancer — with a zero-config `nip.io` certificate or your own domain — and control its static IP.

**You will:** activate the Gateway with `enable_custom_domain = true` and no domain · watch the managed certificate become ACTIVE and browse `https://<a-b-c-d>.nip.io` · see the Gateway health check mirror your liveness probe · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_domain` | `false` | **No** | Provisions a Kubernetes Ingress resource to route traffic using the hostnames specified in application_domains. Defaults to false -- the default service_type = "LoadBalancer" already gives Gatus's status page a reachable external IP with no custom hostname needed; enable this only if you want to route a real domain name to it. |
| `application_domains` | `[]` | **No** | Custom domain names to associate with the application Ingress. Only used when enable_custom_domain is true. (e.g., ['analytics.example.com']) |
| `reserve_static_ip` | `false` | Yes | Provisions a global static external IP address for the load balancer. Gatus's config.yaml is static and self-contained (no self-referencing URL, OIDC issuer, or absolute asset URL baked in at boot), so this defaults to false to avoid drawing down the project's often-tight IN_USE_ADDRESSES quota; set true if you need a stable IP for DNS/firewall allow-listing. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to automatically generate. |

#### Step 1 — Configure

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

To use your own domain instead, set `application_domains = ["app.example.com"]` and, after the apply, create an `A` record for it pointing at the Gateway IP.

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

# The Gateway health check mirrors the liveness probe (health_check_config on Gatus)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s "https://$HOST/" | grep -o "<title>[^<]*</title>"      # Health Dashboard | Gatus
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/endpoints/statuses"   # 200
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. Gatus does not need to know its own public URL, so nothing inside the app changes when the address does. *Gateway, `nip.io` certificate and `HealthCheckPolicy` verified on `App_GKE`; not re-run on Gatus.*

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- With the Gateway active, add `uptime_check_config = { enabled = true, path = "/health" }` (Lab 10): the check now probes `https://<a-b-c-d>.nip.io/health`.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag"]` and confirm nothing changes: the variable is forwarded but the foundation applies it to nothing.

#### Watch out for

- Switching the Gateway on or off changes the public address: on, the regional LB IP is released; off, a new regional IP is reserved. Update DNS records and bookmarks accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = false
application_domains  = []
static_ip_name       = ""
network_tags         = []
```

The Gateway, certificate and global IP are deleted and the Service returns to an ephemeral external IP — re-read `LB_IP` and `URL` (Task 1, step 4). Remove any DNS record you created.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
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
enable_cdn         = true                   # only if IAP (Lab 5) is OFF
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

*Cloud Armor on the Gateway verified on `App_GKE`; not re-run on Gatus.*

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
| `enable_vpc_sc` | `false` | Yes | Enforces VPC Service Controls perimeters around the GCP APIs used by this module. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. Auto-discovered when empty. (e.g., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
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

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads its image and any secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Audit logging and the VPC-SC skip report verified on `App_GKE`; not re-run on Gatus.*

If you also requested VPC-SC, the apply log contains a warning when the perimeter is skipped, and the platform's outputs report `vpc_sc_enabled = false` with no perimeter name — the module states what happened rather than what you asked for. Gatus's own outbound checks leave the VPC through Cloud NAT and are not affected by a perimeter, which governs Google API access. Where it is created: `gcloud access-context-manager perimeters list --policy=<policy-id>` and dry-run violations under `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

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

1. **Inspect the workload** — controller, pod, autoscaler and volumes:

   ```bash
   kubectl get deploy,sts,pods,hpa,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory
   ```

2. **Change what Gatus monitors.** Edit `config.yaml` in the build context and rebuild — through
   the CI/CD trigger (Lab 12), or by changing `application_version` (any change triggers a new
   build and rollout). Then confirm the endpoint list:

   ```bash
   curl -s "${URL}/api/v1/endpoints/statuses" | python3 -c "import json,sys; print([e['name'] for e in json.load(sys.stdin)])"
   ```

   Pass credentials that `config.yaml` references as `${NAME}` through `secret_environment_variables`
   (Lab 6), never in the file.

3. **Keep one replica.** Leave `min_instance_count = max_instance_count = 1` (Lab 4). There is no
   parked state that keeps Gatus monitoring: setting `deploy_application = false` or scaling the
   Deployment to zero stops every check.

4. **Restart the pod** to pick up a new secret version or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

   Without Lab 7's disk this also resets the check history.

5. **Check that results are still arriving** — the dashboard renders even if checks have stopped:

   ```bash
   curl -s "${URL}/api/v1/endpoints/statuses" | python3 -c "import json,sys; \
   [print(e['name'], (e.get('results') or [{}])[-1].get('timestamp')) for e in json.load(sys.stdin)]"
   ```

   The last timestamp of each endpoint should be no older than its interval.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — Gatus logs each check result to stdout:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   resource.labels.container_name="gatus"
   ```

   Add `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open the dashboard named after
   `application_display_name` in **Monitoring → Dashboards**, and review **Alerting → Policies**
   and **Uptime checks** (Lab 10). These watch the Gatus pod; Gatus's own alerting about your
   endpoints is configured in `config.yaml`.

3. **Load-balancer view** — once the Gateway is active (Labs 19–21), **Network services → Load
   balancing** shows request rate, latency and backend health, and Cloud Armor decisions appear in
   the load balancer's request logs.

---

## Task 5 — Troubleshoot & debug [Manual]

- **The Gatus container has no shell.** `kubectl exec … -- sh` fails with an executable-not-found
  error; that is the distroless image, not a fault. Use the `kdebug` pod from Prerequisites, or
  `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- **Pod not Ready / CrashLoopBackOff:**

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  A `config.yaml` that Gatus cannot parse stops it at start, and the reason is the last log line.
  `exitCode 137` with `reason: Error` is a probe kill, not out-of-memory (`OOMKilled`). Remember the
  probes come from `health_check_config` and `startup_probe_config` on this module (Lab 10).
- **The dashboard loads but checks look stale or fail:** check the last result timestamps (Task 3,
  step 5). If every check fails at once, look at network segmentation (Lab 6: only TCP 443 egress
  is allowed) before blaming the targets.
- **History reset after an update:** expected without Lab 7's disk — every pod replacement starts a
  new SQLite file.
- **Duplicate alerts or doubled request counts at your endpoints:** more than one Gatus pod is
  running — a raised `max_instance_count`, or a rolling update in progress. `kubectl get pods -n "$NS"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"`; an address quota
  (`IN_USE_ADDRESSES`) is exhausted.
- **`service_url` output shows an in-cluster `…svc.cluster.local` address after a single local
  apply:** the LoadBalancer IP was not yet assigned. A second apply or refresh returns `http://<ip>`
  (recorded on this module in an earlier test); the platform's pipeline does this itself.
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for
  the certificate; `/health` returns a literal 200, so a health-check mismatch is unlikely.
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug — run
  **Update** again unchanged.
- **Image build failed:** review **Cloud Build → History**; a wrong `application_version` tag fails
  the `FROM` step. The workload keeps its previous image.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the
namespace and workload, the Service and any static IP or Gateway, the buckets, Kubernetes Jobs,
the Cloud Armor policy and monitoring objects. Resources owned by **Services_GCP** (the VPC, GKE
cluster, NFS server, registry) are managed separately and are not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-webhook-token` (created outside the module) | `gcloud secrets delete lab-webhook-token --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaim (and its disk) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete it, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Job `lab-status-manual` | Removed with the namespace |
| Lab 13 | History files on the NFS share | Removed when the share's directory is cleaned up by Services_GCP; otherwise leave |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; destroy key versions in **Security → Key Management** if required |
| Lab 5 | OAuth client and consent screen | **APIs & Services → Credentials** |
| Lab 19 | DNS `A` records for your own domain | Delete them at your DNS provider |
| Lab 12 | Binary Authorization attestor, note and signing key; project policy | Shared with other apps — leave unless the project is yours alone |

After deletion, confirm:

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

---

These Group 0 variables are declared by the Gatus module but **not forwarded** to the foundation,
so setting them changes nothing: `requires_services`, `require_services_gcp_module`,
`shared_users` (the platform enforces it, not Terraform), `technical_support_users`,
`sql_instance_name`, `sql_instance_base_name`, `network_name`, `gke_cluster_selection_mode`,
`prereq_gke_subnet_cidr`, `prereq_gke_master_cidr_override`, `prereq_subnet_cidr_override`,
`binauthz_evaluation_mode`, `explicit_secret_values`, `scripts_dir`, `job_execution_wait_timeout`,
`job_active_deadline_seconds`, `redis_auth` and `extra_service_ports`.


## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose and capabilities. Used for documentation and UI display. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `40` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Metadata only. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance to use. Leave empty to auto-discover. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. |
| `resource_creator_identity` | see `variables.tf` | Yes | Creator SA. IAM bindings. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `network_name` | `""` | Yes | Name of the VPC network to use. Leave empty to auto-discover. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target cluster. Not referenced. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Not referenced. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced. |
| `scripts_dir` | `""` | Yes | Path to the directory containing initialisation and utility scripts. Not referenced. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size the Gatus pod, keep it at exactly one replica, and learn which runtime settings take effect only at creation |
| Lab 5 — Identity-Aware Proxy | Require Google sign-in in front of the public dashboard with IAP |
| Lab 6 — GKE Backend & Cluster | Add environment variables and secrets for `config.yaml`, isolate the namespace with a NetworkPolicy, and tune Service exposure and rollout timing |
| Lab 7 — Stateful Workloads & Backups | Move Gatus's check history onto a per-pod block disk and **prove** it survives a pod replacement |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | See why a single-replica monitor gets no PodDisruptionBudget, and add topology spread constraints |
| Lab 10 — Observability | Tune the probes on `/health` (which also drive the Gateway health check), and add an uptime check that watches Gatus from outside |
| Lab 11 — Jobs & Services | Run ordered initialization Jobs, a CronJob that reads Gatus's status API, and a sibling service Gatus can monitor |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven build that is also the way to ship a new `config.yaml` |
| Lab 13 — NFS Storage | See what the NFS fields would do to Gatus's SQLite history, and why the module leaves NFS off |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, prove the mount from the pod spec, and encrypt it with CMEK |
| Lab 15 — Redis Cache | See exactly which Redis variables the module injects — on an app that does not use Redis |
| Lab 16 — Database Backend | See that Gatus has no database, and why the form's `database_type` is the one database field here that would provision something |
| Lab 17 — Backup Import | See why the backup import has nothing to act on, and read the plan-time refusal |
| Lab 19 — Access & Networking | Put the app behind the Gateway API load balancer with a zero-config `nip.io` HTTPS certificate (or your own domain) and control its static IP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
