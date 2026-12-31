---
title: "Loki on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Loki on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Loki on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Loki_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–50 minutes, most of it waiting for the image
build and the first deploy; each feature lab 10–40 minutes, plus up to an hour for a certificate in
the labs that switch the Gateway on (5, 19 and 21); every lab end to end about 8 hours.

Grafana Loki is a log-aggregation system: agents such as Promtail, Grafana Alloy or Fluent Bit
**push** log lines to it over HTTP, and Grafana (or `curl`) **queries** them back with LogQL. Loki
has **no user interface of its own** — you verify it by pushing a line and reading it back. The
**Loki on GKE Autopilot** module runs Loki in **monolithic mode** (every Loki component in one
process). It builds a thin wrapper image with Cloud Build (`FROM grafana/loki:<version>`, where the
default `latest` is pinned to `3.6.12`; the wrapper adds a static `busybox` and a start script that
writes the bucket name into Loki's configuration) and runs it as a Kubernetes **Deployment** on the
shared GKE Autopilot cluster: **exactly one** pod (1 vCPU / 512 MiB) serving HTTP on port **3100**
as uid **10001**. Log chunks and the TSDB index are written to a module bucket
`gcs-<service>-storage` through Loki's native Google Cloud Storage client (the module grants the
tenant's `gke-sa-…` account `roles/storage.objectAdmin` on that bucket); everything else Loki keeps
locally — the active index, its cache, the compactor's working directory, the rules directory and
the ingester's write-ahead log — lives under `/loki` on the pod's **ephemeral** disk unless you give
it a persistent disk (Lab 7). Retention is 30 days (`720h`), enforced by the compactor. The pod is
reached through an **internal** load balancer: an address inside the VPC, with no public address,
Gateway or certificate.

**Read this before you deploy:** Loki's configuration sets `auth_enabled: false`, and the module
puts no authentication in front of the internal address. **Whoever is in the VPC and reaches that
address can push log lines into your Loki and query every line in it.** The internet cannot reach
it, and the plan refuses a public address without a Google sign-in (IAP) in front of it. Task 2 shows
you how to check this, and Labs 5, 6, 19 and 21 show the choices you have.

It is a thin wrapper: the Loki-specific pieces (the wrapper Dockerfile and start script, the Loki
configuration, port 3100, the `/ready` probe path, the storage bucket, `database_type = "NONE"` and
the hardcoded single replica) come from the shared Loki application configuration; everything
else — networking, jobs, security and monitoring — comes from the App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not about LogQL or
building dashboards. It is many labs in one: everyone deploys and verifies a baseline, then you
pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it by pushing a
  log line and querying it back. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). On this module the groups are **not** in the usual order: the
  environment-variable settings are in Group 6, IAP is in Group 5, the backup schedule is in
  Group 7 and the custom-SQL settings are in Group 9, so those labs cover them where the form
  shows them. Groups 18 and 20 have no settings and therefore no lab. After the baseline the labs
  are independent of each other and can be run in any order. Each states its objective, time,
  cost and prerequisites, then walks you through configure → apply → verify → explore → revert.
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
| Task 1 | 1 | Deploy Loki with defaults, push a log line and query it back, and find every resource it created | 30–40 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, pin the Loki version, and understand which identity fields are immutable | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the Loki pod, see why it can never scale beyond one replica, and learn which runtime settings take effect only at creation | 25 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Give Loki a public address behind a Google sign-in (Gateway and IAP, switched on together) — and see why that locks out log shippers | 30 min + certificate | Yes (global LB + IP) | **OAuth consent screen + OAuth client** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Pass Loki configuration through environment variables and secrets, see that Loki is private to the VPC, restrict it to the cluster, and isolate its namespace with a NetworkPolicy | 35 min | No | None |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Give Loki a persistent disk at `/loki` so its write-ahead log and index survive a pod replacement, and **prove** it with push–delete pod–query | 35 min | Yes (a 10 GiB disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See what a PodDisruptionBudget does to a single-replica Loki, and see the custom-SQL feature refused for lack of a database | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune Loki's probes (on this module `startup_probe_config` / `health_check_config` are the live ones), add a custom alert, and see why a private Loki gets no uptime check | 25 min | No | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a CronJob that pushes to Loki on a schedule, and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share, prove files survive a restart, and see why Loki's own state must not go there | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Find Loki's log chunks in its storage bucket, add a second bucket mounted with GCS Fuse, and encrypt with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Read exactly which Redis variables the module injects, and why Loki keeps Redis off | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand Loki's "no database" configuration and the plan-time guards that keep it consistent | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See what the files backup does on Loki, why the import is not for a running site, and where Loki's real data and retention live | 10 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Switch on the Gateway API load balancer (only together with IAP), inspect its zero-config `nip.io` HTTPS certificate, move it to your own domain, and control its static IP | 40 min | Yes (global LB + IP) | **OAuth client (Lab 5)**; own domain optional (DNS record) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF and rate limit (only together with IAP), and see that it filters requests but does not decide who may push to Loki | 35 min + certificate | Yes (Armor policy, LB) | **OAuth client (Lab 5)** |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Loki from the RAD platform, push a log line to it and query it back, and locate every
  resource it provisions in the cluster and the project.
- Explain where Loki keeps its data (log chunks and index in a GCS bucket; write-ahead log and
  active index on local disk) and why it runs as exactly one replica.
- Decide how Loki should be reached — inside the VPC (the default), inside the cluster only, or from
  outside behind a Google sign-in — given that it has no authentication of its own.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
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
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Secret
  Manager, Cloud Storage and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` on your workstation (all verification uses Loki's HTTP API). Grafana is optional.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="loki"               # application_name (Group 3) — change if you chose another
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
export BUCKET="gcs-${SERVICE}-storage"     # Loki's chunk and index store
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  Bucket=$BUCKET"
```

Two small shell functions push a test line and read it back; every Verify step below uses them:

```bash
loki_push() {   # loki_push <base-url> <text>
  curl -s -o /dev/null -w "push %{http_code}\n" -X POST "$1/loki/api/v1/push" \
    -H "Content-Type: application/json" \
    --data-raw "{\"streams\":[{\"stream\":{\"job\":\"lab\"},\"values\":[[\"$(date +%s)000000000\",\"$2\"]]}]}"
}
loki_find() {   # loki_find <base-url> <text>   (searches the last hour)
  curl -s -G "$1/loki/api/v1/query_range" --data-urlencode 'query={job="lab"}' | grep -o "$2" | head -1
}
```

Run the derived-name block again after Task 1, once the namespace exists. Two more variables are set
in Task 1: `ILB` (Loki's internal address) and `URL` (your own `kubectl port-forward` to Loki, which
every lab below uses). A third, `HOST`, exists only in the labs that switch the Gateway on (5, 19
and 21).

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

What the defaults give you: one Loki pod (1 vCPU / 512 MiB) in a Deployment with the
`RollingUpdate` strategy, an HPA fixed at 1 replica (minimum 1, maximum 1 — the maximum is
hardcoded by the module), and a PodDisruptionBudget only if the maximum is above 1 (it is not, so
there is none); a Service of type `LoadBalancer` with an **internal** address
(`service_annotations` sets `networking.gke.io/load-balancer-type = "Internal"`); the bucket
`gcs-<service>-storage` holding Loki's chunks and index, with an `objectAdmin` grant for the
tenant's `gke-sa-…` service account; and `gcs-<service>-backups`, which the foundation always
creates. There is **no** Gateway, certificate or reserved IP address
(`enable_custom_domain = false`, `reserve_static_ip = false`), no Cloud SQL database, user or proxy
sidecar, no Redis, no NFS mount, no
persistent disk, no init job, no database-export CronJob and no Secret Manager secret of Loki's
own.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Loki (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. If a Loki already runs on the same tenant in this project, set `application_name` (Group 3) to something else, such as `loki-lab`, and update `APP` in your shell variables to match. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the Loki
   image with Cloud Build, creates the namespace, the Kubernetes service account bound to the
   tenant's `gke-sa-…` Google service account, the two buckets and the storage grant, the
   Deployment and the internal load balancer. There is no database job to wait for. A first deploy
   takes roughly **20–35 minutes**, most of it the image build.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites** so
   `NS`, `SERVICE`, `PREFIX` and `BUCKET` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a Deployment `$SERVICE` with one Ready pod, an HPA with `MINPODS 1` and `MAXPODS 1`,
   **no** PDB, **no** Jobs, the CronJob `$SERVICE-files-export` (the files backup, Lab 7; read from
   the code), a Service `$SERVICE` of type `LoadBalancer`, and **no** Gateway objects (the second
   command finds nothing).

4. Find the address, and open your own way in. The Service has an address inside the VPC; the
   deployment's **Outputs** show it as `api_url` (the first apply can still show the in-cluster name,
   because Google assigns the address a little later):

   ```bash
   export ILB=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   echo "http://$ILB"                                 # a private address, e.g. 10.x.x.x
   ```

   Your laptop and Cloud Shell are outside the VPC and cannot open that address. Use a port-forward
   through the cluster instead. In a **second terminal**, run the shell-variable block from
   **Prerequisites**, then leave this running:

   ```bash
   # kubectl stops when the pod is replaced; the loop starts it again
   while true; do kubectl port-forward -n "$NS" svc/"$SERVICE" 3100:80; sleep 2; done
   ```

   In the first terminal:

   ```bash
   export URL="http://localhost:3100"
   ```

   Many labs replace the pod. If a command that uses `$URL` fails just after that, wait a few seconds
   and repeat it.


Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** Loki answers `GET /ready` with `200` and the body `ready` once its components have
   started; the startup, liveness and readiness probes all request it on port 3100. Check it through
   the port-forward from Task 1, step 4:

   ```bash
   curl -s -w " %{http_code}\n" "$URL/ready"                          # ready 200
   ```

2. **Prove it works: push a line and read it back.** Loki has no UI and no sign-in; its API is the
   product. Using the functions from **Prerequisites**:

   ```bash
   loki_push "$URL" "hello-from-lab-$(date +%s)"     # push 204
   sleep 5
   loki_find "$URL" "hello-from-lab"                 # hello-from-lab-<timestamp>
   ```

   `204` on the push and your text in the query result is the whole verification. *Verified on
   Loki_GKE in the 2026-09-16 record (push 204, `query_range` returned the canary verbatim).*

   To browse logs, add Loki as a data source in a Grafana you run (no authentication). A Grafana in
   the same VPC and region uses `http://$ILB`, one in the same cluster
   `http://$SERVICE.$NS.svc.cluster.local`, and one on your workstation `$URL`. Grafana is not part of
   this module.

3. **Check who else can do that.** You did not authenticate in step 2: Loki's configuration sets
   `auth_enabled: false`, so it accepts every request as the single built-in tenant. What protects it
   is where it can be reached from. Confirm that the address is internal and does not answer you
   directly:

   ```bash
   kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.metadata.annotations.networking\.gke\.io/load-balancer-type}{"\n"}'   # Internal
   curl -s -m 5 "http://$ILB/ready" || echo "not reachable from here"      # you are outside the VPC
   ```

   Inside the VPC, **anyone who reaches the address can push and query**, including reading any
   secrets your applications log. Decide now which of these you need, and apply it before you ship
   real logs:

   | If your log sources and Grafana are… | Do this |
   |---|---|
   | in the same GKE cluster | use the in-cluster address `http://$SERVICE.$NS.svc.cluster.local`; set `service_type = "ClusterIP"` (Lab 6) if nothing else in the VPC needs Loki |
   | elsewhere in the same VPC and region (VMs, Cloud Run with VPC egress) | keep the default and use `http://$ILB` |
   | outside the VPC | for people in a browser, switch on the Gateway together with IAP (Lab 5); ordinary log shippers cannot pass that sign-in, so connect their network to the VPC (for example with a VPN) or put an authenticating proxy of your own in front of Loki |

   *Read from the module code (Loki's `auth_enabled: false`, the default Service annotation and the
   plan-time checks); the table's options are covered in the labs named.*

4. **See what the baseline provisioned.** The Loki image has no usable shell for `kubectl exec`
   (the 2026-09-16 record saw `sh: executable file not found in $PATH`), so read everything from the
   pod spec, the logs and the cloud resources:

   ```bash
   # Workload, autoscaler, update strategy
   kubectl get deploy,hpa,pdb -n "$NS"
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # RollingUpdate

   # One container, its user and its probes
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{" "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'   # /ready /ready

   # The bucket Loki was told to use, and the buckets that exist
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="LOKI_GCS_BUCKET")].value}{"\n"}'
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud storage buckets get-iam-policy "gs://$BUCKET" --format="table(bindings.role,bindings.members)" | grep objectAdmin

   # After a few minutes of running, Loki has written to the bucket
   gcloud storage ls "gs://$BUCKET/"

   # Loki's own log: the index shipper and table manager work in the background
   kubectl logs -n "$NS" "$WL" --tail=40
   ```

   Expected: one container; probe paths `/ready` and `/ready`; `LOKI_GCS_BUCKET` equal to
   `gcs-$SERVICE-storage`, which exists alongside `gcs-$SERVICE-backups`; the `gke-sa-…` account
   holding `roles/storage.objectAdmin` on the storage bucket; objects appearing in it once Loki
   flushes; and no application secrets. *The bucket match and the background index upload
   (`uploading tables` in the log) were recorded on 2026-09-16; the "no database" shape (no
   proxy, no jobs) was verified on Homepage_GKE (2026-11-18 representative run).*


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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `… - GKE Dashboard (…)` for this service. Google sends a verification email to new notification addresses. *Verified on `App_GKE`, Group 2; not re-run on Loki.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/ready" >/dev/null; done`) to see the CPU and network panels move.

#### Watch out for

- Labels must be lowercase keys/values (GCP label rules). An invalid label fails the apply on the first GCP resource that rejects it.
- `support_users` is for alerting only. Access to the app is controlled by IAP (Lab 5 on this module), not by this list.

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
| `application_name` | `"loki"` | **No** | Internal identifier for the application. (e.g., 'loki', 'loki-analytics') |
| `application_display_name` | `"Loki"` | Yes | Human-readable name for the application. (e.g., 'Loki', 'Loki Analytics') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Loki on GKE') |
| `application_version` | `"latest"` | Yes | Loki version to build. `latest` (the default) is pinned by the module to Loki **3.6.12**; any other value is used as the `grafana/loki` image tag (for example `3.6.12`). The form's older text asks for a "postgresql-prefixed tag" — that belongs to a different product and does not apply to Loki. |

#### Step 1 — Configure

```hcl
application_display_name = "Loki (lab)"                    # shows up in the dashboard title
application_description  = "Loki lab deployment"           # documentation only
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Loki (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Verified on `App_GKE`, Group 3; not re-run on Loki.*

#### Explore further

- **Version bump:** set `application_version` to another Loki release from its [release list](https://github.com/grafana/loki/releases), written without the `v` (like `3.6.12`). Watch **Cloud Build → History** for a new build, then confirm the new tag: `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. The pods use `imagePullPolicy: Always` for custom images, so a rebuilt image under a reused tag is still pulled.

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. If the build fails the workload keeps the previous image.
- The baseline uses the **RollingUpdate** strategy, so a version rollout briefly runs two Loki pods (Lab 6 explains why `Recreate` suits Loki better).
- `latest` is **not** a moving tag here: the module turns it into Loki `3.6.12`. To upgrade, set the exact version you want.

#### Revert

```hcl
application_display_name = "Loki"
application_description  = "Loki log aggregation system on GKE Autopilot"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size the Loki pod, see why it never scales beyond one replica, and learn which runtime settings take effect only when the workload is created.

**You will:** raise the memory limit and see the pod replaced · try to raise the replica ceiling and see it pinned at 1 · see the plan refuse a Cloud SQL proxy for a module with no database.
**Time:** 25 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false to provision supporting infrastructure only. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA). Recommended for GKE Autopilot clusters to reduce cost. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'custom' (default) to build a wrapper image via Cloud Build, or 'prebuilt' to deploy the official Loki image directly. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Sets the HPA minReplicas field. (e.g., 1, 2) |
| `max_instance_count` | `1` | **No** | Maximum number of pod replicas. **Pinned to 1 by this module**: Loki's compactor (retention and deletion) must be a single instance, so the Loki application configuration hardcodes the maximum to 1 and ignores this value for the autoscaler. (Setting it above 1 still makes the foundation create a PodDisruptionBudget — see Lab 9.) |
| `container_image` | `""` | Yes | Image URI deployed to GKE. (e.g., 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `3100` | Yes | TCP port that the application listens on inside the container. Loki defaults to 3100. |
| `container_resources` | see `variables.tf` | Yes | CPU/Mem limits for the Loki container. Example: &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds the Gateway's load balancer waits for a backend pod response. No effect without a Gateway, so none on the baseline. Valid range: 0–3600. (e.g., 300) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Dockerfile/Context for custom builds. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. Recommended to avoid registry rate limits. |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod for secure Unix socket connections to Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `service_annotations` | `{ "networking.gke.io/load-balancer-type" = "Internal" }` | Yes | Annotations on the Kubernetes Service. The default gives the load balancer an address inside the VPC only. Keep that entry when you add your own: without it the plan refuses `service_type = "LoadBalancer"`. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |
| `workload_type` | `"Deployment"` | **No** | Kubernetes workload controller: `Deployment` (the default for Loki — local state on ephemeral disk) or `StatefulSet` (required for the persistent disk at `/loki` in Lab 7). Not update-safe: changing it replaces the workload. |

#### Step 1 — Configure

```hcl
container_resources = {
  cpu_limit    = "1000m"
  memory_limit = "1Gi"          # Loki's query and ingest memory grows with volume
  cpu_request  = "500m"
  mem_request  = "1Gi"          # mem_request — a misspelt key is silently dropped
}
max_instance_count = 3          # try it: the autoscaler stays at 1
timeout_seconds    = 300        # used only with a Gateway (Labs 5, 19, 21): long LogQL queries need time
```

#### Step 2 — Apply

**Update**. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 1
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get pdb -n "$NS"                                              # a PDB appears (see Lab 9)
```

Expected: `MAXPODS` stays **1** — the Loki application configuration hardcodes the maximum, so
the form value never reaches the autoscaler. The resource columns show the sizes you set (`1` CPU /
`1Gi` limits, `500m` / `1Gi` requests; Autopilot can round a size up to one it allows): the pod is
replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`).* *The hardcoded
maximum is recorded in the 2026-09-16 Loki record.*

#### Explore further

- **Prove a plan guard:** set `enable_cloudsql_volume = true`. The plan fails, because
`database_type` is `"NONE"` and there is no instance for a proxy to reach.
- **Prebuilt image:** `container_image_source = "prebuilt"` skips the wrapper build — but the wrapper is what writes the bucket name into Loki's configuration, so a stock `grafana/loki` image would start with Loki's own default configuration and **not** use the module's bucket. Keep `custom`. *Code only.*

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running workload: green apply, no diff, no change.
- `max_instance_count` above 1 changes nothing for the autoscaler but **does** create a PodDisruptionBudget that can block node drains (Lab 9). Leave it at 1.
- `min_instance_count = 0` does not park Loki: the autoscaler never goes below 1.

#### Revert

```hcl
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
max_instance_count  = 1
timeout_seconds     = 300
```

---

### Lab 5 — Identity-Aware Proxy (Group 5)

> **Objective:** Give Loki a public address that requires a Google sign-in, limited to named users or groups — and understand what that does to the log shippers that push to it.

**On this module IAP is Group 5**, not Group 20 as on most GKE modules.

**You will:** create an OAuth client · see the plan refuse a Gateway without IAP · switch the Gateway and IAP on in one update · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min, plus 10–60 min for the certificate · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); `enable_cdn = false`. The baseline has no Gateway; this lab switches it on. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access Loki. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. (e.g., ['group:engineering@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. Required when enable_iap is true. |
| `iap_support_email` | `""` | Yes | Not shown in the form and not needed: this setting has no effect. The support email belongs to the consent screen you set up in Step 1. |

#### Step 1 — External setup (Console)

1. **APIs & Services → OAuth consent screen**: configure it (type *Internal* if your project is in an organisation, else *External*), with your support email.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**. Create it, then edit it and add the authorised redirect URI `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (substituting the new client ID).
3. Copy the client ID and secret.

#### Step 2 — Configure

```hcl
enable_custom_domain    = true                       # Group 19 field: Gateway with HTTPS
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

The Gateway and IAP must be switched on **in the same update**; this is the only way to give Loki a public address. Try the refusals first:

- `enable_custom_domain = true` without `enable_iap`: the plan fails with *"Loki has no authentication of its own: a public Gateway (enable_custom_domain/enable_cdn/enable_cloud_armor) … Set enable_iap = true, or keep the default internal LoadBalancer with no Gateway."*
- `enable_iap = true` without the client ID/secret: the plan fails with *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. …"*
- `enable_iap = true` without a user or group: the plan fails, because nobody could sign in.

Then fill everything in and **Update** (warning: `enable_custom_domain` is not update-safe). ~10 minutes, then up to an hour for the certificate. The internal address `$ILB` goes away: with the Gateway on, the Service is created as `ClusterIP`. Your port-forward (`$URL`) keeps working.

#### Step 3 — Verify

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"

GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.state)"             # wait for ACTIVE
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/ready` in a browser signed in as an authorised user: after the Google sign-in you see `ready`. A user not on the list sees an IAP access-denied page. *Verified on `App_GKE`, Group 20 (the plan-time guards and the redirect; the browser flow is [EXT]); not re-run on Loki.*

Now try the push from Task 2 against the public address:

```bash
loki_push "https://$HOST" "after-iap"   # not 204 — IAP redirects or refuses the unauthenticated request
loki_push "$URL" "after-iap"            # push 204 — the port-forward does not pass through the Gateway
```

**That is the catch.** IAP lets a person in a browser through. A log shipper (Promtail, Grafana
Alloy, Fluent Bit) or a Grafana data source would have to present a Google-signed identity token
for a principal on the allowlist on every request, which these clients do not do with their
ordinary configuration, so they cannot deliver through the Gateway. Agents that used the internal
address stop delivering too, because that address is gone; only callers inside the cluster still
reach Loki, at `http://$SERVICE.$NS.svc.cluster.local`. Use this lab's setup on Loki only if every
caller outside the cluster can send such a token; otherwise keep the default internal address
(Task 2, step 3).
*The shipper behaviour is not tested here.*

#### Explore further

- Try `enable_cdn = true` with IAP on: the plan fails — *"Cloud CDN and IAP cannot be enabled together."*

#### Watch out for

- IAP protects only the **Gateway** path. With the Gateway on, a `LoadBalancer` Service is created as `ClusterIP`, so there is no second address (see Lab 19 *Explore further*), but pods in the same cluster still reach the Service without a sign-in; `service_type = "NodePort"` is not converted and is not behind IAP — don't combine them.
- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps in the same project to the same people.
- An empty allowlist is refused at plan time rather than locking everyone out.

#### Revert

```hcl
enable_custom_domain    = false     # together with IAP: the plan refuses a Gateway without it
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

The Gateway, its certificate and the global IP are removed and the Service gets an internal address again, usually a new one: run Task 1, step 4 again to refresh `ILB`, then the annotation check in Task 2, step 3 (it must say `Internal`). Delete the OAuth client in the Console if you no longer need it.

---

### Lab 6 — GKE Backend & Cluster (Group 6)

> **Objective:** pass Loki configuration through environment variables and secrets, check that Loki is private to the VPC, restrict it to the cluster, and isolate its namespace with a NetworkPolicy.

**You will:** add a plain and a secret environment variable and read them from the pod spec · switch the rollout to `Recreate` · inspect the internal LoadBalancer, then restrict Loki to the cluster with `ClusterIP` · turn on network segmentation.
**Time:** 35 min · **Cost:** none · **Prerequisites / external setup:** one Secret Manager secret you create (Step 1). Multi-Cluster Services and service mesh are optional and not used here.

**On this module the environment-variable and secret settings are in Group 6**, together with the
cluster settings, not in Group 5 as on most GKE modules.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the pod at runtime. Use for non-sensitive Loki configuration (e.g., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. Valid range: 0–300. (e.g., 30) |
| `gke_cluster_name` | `""` | **No** | Name of the target GKE Autopilot cluster. Leave empty to auto-discover a Services_GCP-managed cluster. |
| `namespace_name` | `""` | **No** | Kubernetes namespace in which the Loki workload is deployed. Leave empty to auto-generate from application_name and tenant_id. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'NodePort', 'LoadBalancer') With the default `service_annotations` (Group 4) the load balancer is internal to the VPC. |
| `session_affinity` | `"None"` | Yes | Kubernetes Service session affinity. Use 'None' for stateless or 'ClientIP' to pin requests to the same pod. |
| `enable_multi_cluster_service` | `false` | Yes | Registers the service with GKE Multi Cluster Services for cross-cluster routing. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Injects Anthos Service Mesh (Istio) sidecar proxies into the pod. |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits for the pod to terminate before force-killing. (e.g., 30) |
| `deployment_timeout` | `1800` | Yes | Maximum seconds to wait for the GKE deployment to reach a healthy state before reporting failure. (e.g., 600) |
| `network_tags` | `[]` | Yes | GCE network tags. The foundation computes them but never applies them to nodes or pods, so this changes nothing. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_network_segmentation` | `false` | **No** | Applies Kubernetes NetworkPolicy rules to restrict pod-to-pod traffic within the namespace. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise — so RollingUpdate for Loki. **Forwarded to the foundation** — the form's older text said it was not referenced; that is no longer true. |

#### Step 1 — Configure

Create a secret to inject:

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

First update — variables, secrets and the update strategy:

```hcl
environment_variables = {
  LAB_GROUP     = "6"
  LAB_API_TOKEN = "not-really-secret"     # name ends in _TOKEN -> moved into a Kubernetes Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"          # env var name -> Secret Manager secret name
}
deployment_strategy              = "Recreate"   # never two Loki pods at once
termination_grace_period_seconds = 60           # time to flush in-memory chunks on shutdown
```

Loki ignores the `LAB_*` variables; they only show delivery. The Loki image reads its settings
from the configuration file the module ships, not from environment variables, so this group is
mainly useful for values a custom configuration would reference. *Not tested with a custom Loki
configuration.*

#### Step 2 — Apply

**Update**. A Kubernetes Secret is synced from Secret Manager and the pod is replaced — with
`Recreate`, the old Loki stops before the new one starts, so pushes fail for a minute or two.
~5 minutes.

#### Step 3 — Verify

```bash
# Names and sources, from the pod spec (this image has no shell for printenv)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep LAB_
# LAB_GROUP      6
# LAB_API_TOKEN  <PREFIX>-explicit-secrets      (moved out of the plain env)
# LAB_API_KEY    <a synced Kubernetes Secret>
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'          # Recreate
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'   # 60
```

*Verified on `App_GKE`, Group 5 (variable and secret delivery); not re-run on Loki.* *The `deployment_strategy` forward is read from `Loki_GKE/main.tf`; code only.*

**Why `Recreate` for Loki.** Loki keeps its ring in memory (`kvstore: inmemory`) and runs the
compactor in-process; the module pins one replica precisely because two compactors must not run at
once. A `RollingUpdate` starts the new pod before the old one stops, so for the overlap two Loki
processes write to the same bucket. The two records above updated Loki without visible damage,
but did not look for it; `Recreate` removes the question at the price of a short ingest gap.
*Not measured.*

**Loki is already private to the VPC.** The defaults ask GKE for an internal passthrough load
balancer; there is nothing to change:

```hcl
service_type        = "LoadBalancer"                                             # the default
service_annotations = { "networking.gke.io/load-balancer-type" = "Internal" }    # the default (Group 4 field)
```

```bash
kubectl get svc "$SERVICE" -n "$NS"     # TYPE LoadBalancer, EXTERNAL-IP a 10.x / RFC 1918 address
export ILB=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
```

From a VM or a Cloud Run service with VPC egress in the same network and region,
`http://$ILB/ready` answers and the push/query functions work against `http://$ILB`. Nothing on the
internet can reach it. Setting `service_annotations = {}` is refused at plan time.
**`service_annotations` is create-time only** on an existing Service. If the live Service does not
carry the annotation (check with the command in Task 2, step 3), delete the Service
(`kubectl delete svc "$SERVICE" -n "$NS"`) and apply again so it is recreated with it. *Code only for
Loki; the internal-LoadBalancer pattern is the documented platform fix for a GKE producer serving
Cloud Run consumers.*

Second update — **restrict Loki to the cluster**, for when every shipper and Grafana runs in it:

```hcl
service_type = "ClusterIP"
```

```bash
kubectl get svc "$SERVICE" -n "$NS"     # TYPE ClusterIP, EXTERNAL-IP <none>
loki_push "$URL" "lab6-clusterip"       # push 204: the port-forward does not need the load balancer
```

Callers in the cluster use `http://$SERVICE.$NS.svc.cluster.local`; the internal address is gone.
*Code only.*

Third update — **network segmentation** (keep `service_type = "ClusterIP"` from the second update):

```hcl
enable_network_segmentation = true
```

```bash
kubectl get networkpolicy -n "$NS"
kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- \
  curl -m 5 -s -o /dev/null -w '%{http_code}\n' "http://${SERVICE}.${NS}.svc.cluster.local/ready"   # times out
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges, and DNS. With `service_type = "LoadBalancer"` it also lets any IP address reach port 3100, so
that callers elsewhere in the VPC keep working; the internal address stays the limit there.
**With `ClusterIP` it blocks log shippers running in other namespaces of the same cluster** —
exactly the agents a cluster-wide Loki exists to serve — so on Loki you would normally leave it off
or extend it yourself. Loki's own egress to Cloud Storage must also keep working; push and query
once after the apply. *Verified on `Odoo_GKE`, Group 6 (policy shape); not re-run on Loki.*

#### Watch out for

- Changing `service_type` (or switching the Gateway on, Lab 5) changes the address everyone pushes to. Update every shipper and Grafana data source.
- `protect_sensitive_environment_variables` moves any plain variable whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN` or `KEY` into a Kubernetes Secret, which is why `LAB_API_TOKEN` moved.
- `secret_rotation_period` only schedules notifications; it rotates nothing.
- `network_tags` is computed by the foundation but never applied to anything.

#### Revert

```hcl
environment_variables            = {}
secret_environment_variables     = {}
deployment_strategy              = null
termination_grace_period_seconds = 30
service_type                     = "LoadBalancer"   # internal again; the address may be new: re-run Task 1, step 4
enable_network_segmentation      = false
```

Delete the secret you created: `gcloud secrets delete lab-gke-api-key --project="$PROJECT"`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** give Loki a persistent disk at `/loki` so the write-ahead log and active index survive a pod replacement, and **prove** it with push → delete pod → query.

**You will:** switch to a StatefulSet with a 10 GiB disk at `/loki`, owned by group 10001 · push a line, delete the pod, and query the line back · see what the two backup fields in this group do on a module with no database.
**Time:** 35 min · **Cost:** a 10 GiB persistent disk · **Prerequisites / external setup:** none.

**On this module the backup schedule and retention are in Group 7.**

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule of the backup. Loki has no database, so there is no database-export CronJob; the foundation creates the CronJob `<service>-files-export` for its files instead (see "The two backup fields" below). Empty: no CronJob. |
| `backup_retention_days` | `7` | Yes | Days the backup job keeps its archives: after a new one is complete it removes older ones and keeps the newest three. Not a bucket lifecycle rule. On the baseline (no disk) there is no archive and it has nothing to remove; with this lab's disk it applies to the archives of the disk. Loki's own log retention is the 30-day `retention_period` in its configuration. |
| `stateful_pvc_enabled` | `null` | **No** | Gives the pod a persistent disk (a block PVC, not gcsfuse) — requires `workload_type = "StatefulSet"` (Group 4). On Loki the disk should be mounted at `/loki`, where the write-ahead log, active index, compactor and rules live. (The form's older text describes an "ephemeral SQLite cache" and `/var/cache/loki`; neither exists in Loki.) |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Only used when stateful_pvc_enabled is true. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/loki"` | **No** | Filesystem path inside each pod container where the per-pod PVC is mounted. For Loki this must be /loki, its configured path_prefix: the tsdb index, index cache, compactor working directory and ruler directories all live there. Log chunks themselves go to GCS via Loki's native object store, so this volume holds working state rather than the primary copy. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service alongside the StatefulSet. |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created, updated, and deleted in the StatefulSet. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update Strategy for StatefulSet. 'RollingUpdate' vs 'OnDelete'. |
| `stateful_fs_group` | `10001` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context, so the PVC is writable by the container's non-root user. Loki runs as uid/gid 10001; leaving this at 0 (unset) makes Loki fail to start when the PVC is mounted at its data directory. |

Without this lab, everything under `/loki` is on the pod's ephemeral disk. Chunks that Loki has
already flushed to the bucket survive a pod replacement; lines still held by the ingester (in
memory, protected only by the write-ahead log under `/loki`) do not.

#### Step 1 — Configure

```hcl
workload_type              = "StatefulSet"   # Group 4 field — required, the plan refuses a PVC on a Deployment
stateful_pvc_enabled       = true
stateful_pvc_size          = "10Gi"
stateful_pvc_mount_path    = "/loki"         # the default; Loki's path_prefix
stateful_pvc_storage_class = "standard-rwo"  # or "rad-hdd-rwo" (HDD) to spare SSD quota
stateful_fs_group          = 10001           # the default; Loki runs as uid/gid 10001
```

Try it first **without** `workload_type`: the plan fails and names the missing setting.

#### Step 2 — Apply

**Update** (warning: `workload_type` and `stateful_pvc_enabled` are not update-safe). The
Deployment is replaced by a StatefulSet `$SERVICE` with pod `$SERVICE-0` and a PVC
`data-$SERVICE-0`. Expect a short ingest gap. ~8 minutes.

```bash
export WL="sts/$SERVICE"
```

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                                   # $SERVICE 1/1; data-$SERVICE-0 Bound 10Gi
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{" "}{.spec.containers[0].volumeMounts[?(@.mountPath=="/loki")].name}{"\n"}'   # 10001 data

# Push, replace the pod, query
loki_push "$URL" "lab7-persist"                                # push 204
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
until curl -sf "$URL/ready" >/dev/null; do sleep 3; done       # the port-forward reconnects to the new pod
loki_find "$URL" "lab7-persist"                                # lab7-persist
kubectl get pvc -n "$NS"                                       # the same data-$SERVICE-0, re-bound
```

*Verified on Loki_GKE in the 2026-09-09 record: the disk at `/loki` with every directory owned by 10001, `/ready` ready, push
and query working, and — after the pod was deleted and the same disk re-attached — the query
still returning the line.* The `fsGroup` default of `10001` is the fix from that record: without
it the disk is root-owned and Loki crash-loops with `mkdir /loki/rules: permission denied`.

**The two backup fields.** With `database_type = "NONE"` there is no database-export CronJob. A
site without a database gets the CronJob `$SERVICE-files-export` on `backup_schedule` instead.
On the baseline (no disk) it copies the bucket `gcs-$SERVICE-storage` into `files/storage/` of
`gcs-$SERVICE-backups`: one copy that every run brings up to date and in which nothing is ever
deleted, so chunks that Loki's compactor removes after 30 days stay in the copy. That about
doubles the storage of the logs and the copy keeps growing; set `backup_include_buckets = false`
if you do not want it. There is no archive then, and `backup_retention_days` has nothing to
remove. With the disk of this lab the scheduled pod also takes a snapshot of the disk
(`data-$SERVICE-0`), makes a temporary disk from it, and the job `$SERVICE-files-archive` writes
`backups/backup-<time>.tar.gz` from it; snapshot, temporary disk and job are removed afterwards.
After a new archive is complete the job removes its own archives older than
`backup_retention_days` and keeps the newest three. *Read from the foundation's code
(`App_GKE/files_backup.tf`, `export-files-backup.sh`); not run on Loki.*

#### Explore further

- Set `stateful_fs_group = 0` on a **new** StatefulSet (it is create-time only on an existing one) and watch the pod crash-loop with `permission denied` — the failure the 2026-09-09 record fixed.
- Compare `kubectl get pvc` before and after a version upgrade: the disk stays bound to `$SERVICE-0`.

#### Watch out for

- **Keep the mount at `/loki`.** Any other path gives you a healthy, empty disk while Loki's state stays on ephemeral storage.
- `stateful_fs_group` is create-time only on a StatefulSet.
- Do not move `/loki` to NFS (Lab 13) or a Fuse bucket: the write-ahead log and index need a real local filesystem.
- **PVCs are not deleted with the StatefulSet.** After reverting, delete them to stop paying: `kubectl delete pvc -n "$NS" -l app="$APP"`.

#### Revert

```hcl
workload_type        = "Deployment"
stateful_pvc_enabled = null
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`). Lines not yet flushed
to the bucket are lost with the switch; flushed chunks remain queryable.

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
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods in the namespace. Must use binary unit suffixes (e.g., '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods in the namespace. Must use binary unit suffixes (e.g., '8Gi', '16384Mi'). |

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

The quota also caps the namespace at 20 pods, 10 Services and 5 PVCs. Those are the foundation's
defaults; this module has no field for them.

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Expected: `Used` shows the running Loki pod (there is no proxy sidecar) well under `Hard`. Size the quota for at least **two** pods' worth of requests if you keep the `RollingUpdate` strategy, so the surge pod can be admitted. *Verified on `App_GKE`, Group 8; not re-run on Loki.*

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

> **Objective:** see what a PodDisruptionBudget does to a Loki that must run as exactly one replica, and see the custom-SQL feature refused because Loki has no database.

**You will:** read why the baseline has no PDB · see the PDB appear (and block drains) when the replica ceiling is raised · submit the custom-SQL feature and read the plan error.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

**On this module the custom-SQL settings are in Group 9**, alongside the reliability settings.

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

#### Step 1 — Configure

First update:

```hcl
enable_pod_disruption_budget = true    # the default
max_instance_count           = 2       # Group 4 field — only to show its effect on the PDB
enable_topology_spread       = true
topology_spread_strict       = false
```

#### Step 2 — Apply

**Update**. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                 # $PREFIX-pdb  MIN AVAILABLE 1  ALLOWED DISRUPTIONS 0
kubectl get hpa "$SERVICE" -n "$NS"      # still MAXPODS 1
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
```

The baseline has **no** PDB: the foundation skips it when `max_instance_count` is 1, because a
"one of one" budget would block every node drain. Raising the form value to 2 brings the PDB
back — but Loki still runs one pod (the maximum is hardcoded in the Loki configuration, Lab 4), so
the budget allows **zero** disruptions and a node drain or GKE upgrade waits on Loki. *Read from
`App_GKE/pdb.tf` and `Loki_Common`; code only.* Topology spread is recorded on the pod spec and
has nothing to spread with one pod. *Verified on `App_GKE`, Group 9 — spread constraints; not re-run on Loki.*

Second update — custom SQL:

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

The plan fails: *"enable_custom_sql_scripts = true requires database_type to be set to a valid
database engine (not "NONE")."* Nothing is changed; `custom_sql_scripts_use_root` is read only by
that job. *Verified on Homepage_GKE (2026-11-18 representative run), the reference for the "no database" configuration on GKE; not re-run on Loki.*

#### Watch out for

- Keep `max_instance_count = 1` on Loki. Above 1 it buys nothing and creates a PDB that blocks drains.
- For a single Loki pod, a node drain is a short outage either way; ingest resumes when the pod restarts elsewhere.

#### Revert

```hcl
max_instance_count        = 1          # removes the PDB again
enable_topology_spread    = false
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** tune Loki's probes, add an alert policy, and see why a private Loki gets no uptime check.

**You will:** change the probe timings and read them back from the pod · create a CPU alert · ask for an uptime check and see that it is skipped.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | **Live on this module.** The Loki wrapper passes this value to the Loki application configuration as its liveness probe, which drives the pod's liveness **and** readiness probes, and the Gateway health check when a Gateway is on. Default: HTTP `/ready`, initial delay 30 s, timeout 10 s, period 30 s, 3 failures. |
| `startup_probe_config` | see `variables.tf` | Yes | **Live on this module.** Passed to the Loki application configuration as its startup probe. Default: HTTP `/ready`, initial delay 30 s, timeout 10 s, period 10 s, 30 failures (up to ~5 minutes). |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime Check config. Google probes from the internet, so the module creates the check only for a public host; on the default internal address it is skipped. Example: &#123; enabled = true, path = "/ready", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**On Loki, `startup_probe_config` and `health_check_config` are the live probe settings.** On most
GKE modules these two fields are ignored and the probes come from separate `startup_probe` /
`liveness_probe` variables; the Loki wrapper instead maps `startup_probe_config` to the startup
probe and `health_check_config` to the liveness probe (read from `Loki_GKE/loki.tf`). Keep the path
`/ready`: it returns a literal `200` with the body `ready`, which is what a Gateway health check
needs too (Labs 5, 19 and 21).

#### Step 1 — Configure

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/ready"
  initial_delay_seconds = 15
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 30
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/ready"
  initial_delay_seconds = 30
  timeout_seconds       = 5
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true          # skipped on the internal address; see Step 3
  path           = "/ready"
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

**Update**. The probe change rolls the pod; the alert policy is created. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}'   # periodSeconds 20, failureThreshold 5
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe}{"\n"}'    # initialDelaySeconds 15
gcloud monitoring uptime list-configs --project="$PROJECT" --format="table(displayName,httpCheck.path,period)"
# no <SERVICE>-uptime-check: there is no public host to probe
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" --format="value(displayName)"
```

The update is green although no uptime check exists: the module creates one only behind a Gateway, or for a load balancer with a reserved external IP or a domain (*read from `App_GKE/monitoring.tf`; code only*). *Verified on `App_GKE`, Group 10; not re-run on Loki.* *That the Loki wrapper's mapping makes `health_check_config` live is read from the code; the `/ready` probe path was in use in both Loki records.*

#### Explore further

- With the Gateway and IAP on (Lab 5) the uptime check is created, but its requests carry no sign-in: they reach IAP, not Loki, so the check says nothing about Loki's health. The probes and an alert are the better signal here. *Code only.*
- Do not set `application_domains` (Group 19) without a Gateway: the uptime check would then be created for a host that cannot answer.
- A log-based alert is a natural Loki companion: alert when the pod logs `level=error` lines (`kubectl logs` shows Loki's own log format).

#### Watch out for

- A probe path that returns 3xx or 204 keeps kubelet happy but fails a Gateway health check (Labs 5, 19 and 21), which needs a literal 200. `/ready` returns 200; keep it.
- Too short a startup window can kill Loki while it replays its write-ahead log after a restart with a persistent disk (Lab 7). The default allows about five minutes.
- `uptime_check_config` uses `check_interval`, not `period`.

#### Revert

```hcl
startup_probe_config = { enabled = true, path = "/ready" }
health_check_config  = { enabled = true, path = "/ready" }
uptime_check_config  = { enabled = false, path = "/ready" }
alert_policies       = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** run ordered initialization Jobs, a CronJob that pushes to Loki on a schedule, and a sibling service the app reaches by injected URL.

**You will:** add two init Jobs where the second waits for the first · add a CronJob that pushes a heartbeat line to Loki through the in-cluster address · add an nginx sibling and read its injected URL from the pod spec.
**Time:** 30 min · **Cost:** small (one extra pod) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs to run alongside the deployment. **Loki supplies none.** (The form's older text mentions a `db-init` job that pre-creates a database and user — Loki has no database and no such job.) |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. (e.g., '0 2 * * *') |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services. Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # Loki has no default jobs to restate
    name             = "lab-base"
    image            = "busybox:1.36"
    command          = ["sh", "-c", "echo base done"]
    needs_db         = false          # there is no database on this module
    execute_on_apply = true
  },
  {
    name             = "lab-dependent"
    image            = "busybox:1.36"
    command          = ["sh", "-c", "echo dependent done"]
    needs_db         = false
    depends_on_jobs  = ["lab-base"]
    execute_on_apply = true
  }
]
cron_jobs = [{
  name     = "lab-heartbeat"
  schedule = "*/5 * * * *"
  image    = "curlimages/curl:8.10.1"
  command  = ["sh", "-c", "curl -sf -X POST http://<SERVICE>.<NS>.svc.cluster.local/loki/api/v1/push -H 'Content-Type: application/json' --data-raw '{\"streams\":[{\"stream\":{\"job\":\"heartbeat\"},\"values\":[[\"'$(date +%s)'000000000\",\"heartbeat\"]]}]}' && echo pushed"]
}]
additional_services = [{
  name  = "nginx"
  image = "nginx:1.27-alpine"
  port  = 80
}]
```

Replace `<SERVICE>` and `<NS>` with your values. The CronJob shows a real Loki use: an in-cluster
client pushing through the Service address, not your port-forward. Quoting JSON inside HCL inside a
shell command is error-prone — if the Job log does not say `pushed`, fix the quoting first.
*The CronJob body is not tested.*

#### Step 2 — Apply

**Update**. The two Jobs run in order, the CronJob is created, and the sibling's Deployment and
Service appear; adding a sibling changes the pod template, so Loki's pod is replaced. ~8 minutes.

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS"                                     # lab-base, lab-dependent  COMPLETIONS 1/1
kubectl logs -n "$NS" job/"$SERVICE"-lab-dependent            # dependent done
kubectl get cronjob -n "$NS"                                  # ...-lab-heartbeat  */5 * * * *
kubectl create job lab-hb-now --from=cronjob/"$SERVICE"-lab-heartbeat -n "$NS"
kubectl logs -n "$NS" job/lab-hb-now                          # pushed
curl -s -G "$URL/loki/api/v1/query_range" --data-urlencode 'query={job="heartbeat"}' | grep -o heartbeat | head -1
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="NGINX_URL")].value}{"\n"}'   # http://<SERVICE>-nginx:80
```

*Verified on `App_GKE`, Group 11 (job ordering, CronJob, injected sibling URL); not re-run on Loki.* Loki ignores `NGINX_URL`; the sibling only demonstrates the injection. Loki has no shell, so the sibling cannot be called from inside Loki's container.

#### Watch out for

- `depends_on_jobs` orders job **creation**, not completion, unless the earlier job has `execute_on_apply = true`.
- Jobs with `needs_db = true` (the foundation default) have no database to reach on this module.
- A Job with `execute_on_apply = false` is created but Terraform does not wait for it.
- Delete manual Jobs afterwards: `kubectl delete job lab-hb-now -n "$NS"`.

#### Revert

```hcl
initialization_jobs = []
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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger that automatically builds and deploys the application when code is pushed to the configured GitHub repository. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT) used to authenticate Cloud Build to the GitHub repository. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Preferred for organisation-level repositories. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. Only used when enable_cicd_trigger is true. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger to be true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Cloud Deploy Stages. Defines promotion pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | What the policy does: `ALWAYS_ALLOW` blocks nothing, `REQUIRE_ATTESTATION` admits signed images only, `ALWAYS_DENY` blocks every image. Used only with `enable_binary_authorization = true`, and only where Services_GCP has not set the policy. Applied once, when the project gets its first Binary Authorization setup: a later change has no effect. The policy counts for the whole project. |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
binauthz_evaluation_mode    = "ALWAYS_ALLOW"   # every image runs; nothing is blocked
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

*Verified on `App_GKE`, Group 12; not re-run on Loki.*

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster.

#### CI/CD walkthrough (read-only unless you have a repository)

With a repository and token you would set:

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Verify with `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, push a commit, and watch **Cloud Build → History** build and roll out a new image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). Cloud Deploy also needs a change of address: the plan refuses `enable_cloud_deploy = true` with the default `service_type = "LoadBalancer"`. Set `service_type = "ClusterIP"` (Group 6) in the same update, or use the Gateway with IAP (Lab 5). Adding `enable_cloud_deploy = true` with `service_type = "ClusterIP"` creates a delivery pipeline (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) and one namespace per stage; promotions to `prod` wait for approval.

#### Explore further

- A policy that requires attestations (`REQUIRE_ATTESTATION`, set in `Services_GCP`) refuses every image that has not been signed by each attestor in the policy, rollbacks included. `Services_GCP` has an attestor of its own, so this app's image is refused until that one has signed it too. Only try this in a throwaway project, and check `kubectl get events -n "$NS"` for `image policy webhook` denials.

#### Watch out for

- The Binary Authorization policy is a **project-wide singleton**: tightening it affects every workload in every namespace of the project, not just this app.
- Cloud Deploy without the CI/CD trigger is refused at plan time — releases come only from the pipeline.
- Under Cloud Deploy the base-namespace Service is not created; workloads run in per-stage namespaces.

#### Revert

```hcl
binauthz_evaluation_mode    = "ALWAYS_ALLOW"
enable_binary_authorization = false
# only if you tried the CI/CD walkthrough:
enable_cloud_deploy         = false
enable_cicd_trigger         = false
service_type                = "LoadBalancer"     # internal address again
```

---

### Lab 13 — NFS Storage (Group 13)

> **Objective:** mount the shared NFS share into the Loki pod, prove the share keeps files, and understand why Loki's own state does not belong on it.

**You will:** turn NFS on at a path of your choice · read the mount from the pod spec · prove persistence with two one-off Jobs (Loki's image has no shell) · see the update strategy change.
**Time:** 20 min · **Cost:** none (the NFS server is shared) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. The deployment ID is appended to ensure uniqueness. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

#### Step 1 — Configure

```hcl
enable_nfs      = true                # off by default for Loki
nfs_mount_path  = "/srv/shared"       # NOT /loki
nfs_volume_name = "lab-nfs-vol"
initialization_jobs = [
  { name = "lab-nfs-write", image = "busybox:1.36", mount_nfs = true, needs_db = false, execute_on_apply = true,
    command = ["sh", "-c", "echo lab13-marker > /srv/shared/marker.txt && echo written"] },
  { name = "lab-nfs-read",  image = "busybox:1.36", mount_nfs = true, needs_db = false, execute_on_apply = true,
    depends_on_jobs = ["lab-nfs-write"],
    command = ["sh", "-c", "cat /srv/shared/marker.txt"] }
]
```

#### Step 2 — Apply

**Update** (warning: `enable_nfs` is not update-safe). The pod template gains the NFS volume and,
because NFS is now mounted, the inferred update strategy switches to `Recreate`. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'   # /srv/shared  lab-nfs-vol
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'       # Recreate
kubectl logs -n "$NS" job/"$SERVICE"-lab-nfs-read                                      # lab13-marker
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Verified on `App_GKE`, Group 13 — mount and write–restart–read; not re-run on Loki.* Whether the init Jobs mount the share at the same path as the app is read from the foundation's job template; *the two-Job variant is not tested on Loki.*

#### Watch out for

- **Do not point Loki's state at NFS.** Loki's write-ahead log and TSDB index need a local filesystem with working file locking; network storage does not provide it reliably. For durable local state use the persistent disk (Lab 7), and remember the chunks themselves already live in the bucket.
- With NFS on, `enable_redis = true` (Lab 15) has a default host — the NFS server also runs Redis.

#### Revert

```hcl
enable_nfs          = false
nfs_mount_path      = "/mnt/nfs"
nfs_volume_name     = "nfs-data-volume"
initialization_jobs = []
```

The marker file stays on the share (`/share/<SERVICE>`); it is removed when the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** find Loki's log data in its bucket, add a second bucket mounted with the GCS Fuse driver, and encrypt the module's buckets with a customer-managed key.

**You will:** list the chunks and index Loki has written · add an `assets` bucket mounted at `/srv/gcs` · enable CMEK and read the key back.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Creates the module's buckets, **including Loki's own chunk store**. Leave `true`: with `false` there is no storage bucket for Loki to write to. |
| `storage_buckets` | `[]` | **No** | Extra buckets for this deployment. Loki's own bucket, `gcs-<service>-storage`, is supplied by the Loki application configuration and created in addition to these — Loki **does** require it: it holds every log chunk and the index. (The form's older text says Loki does not require file storage.) |
| `gcs_volumes` | `[]` | **No** | GCS Fuse Volumes. Mounts GCS buckets via CSI. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the Cloud KMS encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from Artifact Registry. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

**Loki already uses Cloud Storage — natively.** Loki writes chunks and the TSDB index to
`gs://$BUCKET` through its own GCS client, authenticated as the pod's Workload Identity; no Fuse
mount is involved. That is the right design for Loki and this lab does not change it.

```bash
gcloud storage ls "gs://$BUCKET/"                        # e.g. fake/ (chunks of the single tenant) and index/
gcloud storage du -s "gs://$BUCKET"                      # grows with ingest
```

*Read from Loki's configuration (`object_store: gcs`, `auth_enabled: false`, whose single tenant
is named `fake`); the bucket match was recorded on 2026-09-16. The prefix names are Loki's, not the
module's; check them against the listing you get.*

#### Step 1 — Configure

```hcl
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"              # never /loki
  readonly   = true                    # Loki does not write here; read-only is enough to inspect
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
gcloud storage buckets describe "gs://$BUCKET" --format="value(default_kms_key)"      # the same key
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
loki_push "$URL" "lab14-after-cmek"; sleep 5; loki_find "$URL" "lab14-after-cmek"     # Loki still writes
```

*Verified on `App_GKE`, Group 14 (bucket, Fuse mount, CMEK); not re-run on Loki.* The Loki image has no shell, so the
foundation's write-through-the-mount check cannot be run here; the last command proves Loki's own
writes still work under CMEK. *That last step is not tested on Loki.*

#### Watch out for

- **Never remove or rename Loki's `storage` bucket**, and never set `create_cloud_storage = false`: Loki's data and the module's storage grant both depend on it.
- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**.
- A Fuse mount over `/loki` would put Loki's write-ahead log on object storage — do not.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets; Loki's storage bucket stays
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** Read exactly which Redis variables the module injects, with and without a password, and why Loki keeps Redis off.

**You will:** change the Redis port · set `redis_auth` and see `REDIS_URL` disappear and `REDIS_AUTH` appear as a secret.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** Redis is **off** by default for Loki and should stay off; run this lab only to read the variables, and revert straight away. **Note:** with `enable_nfs = false` (the Loki default) and no `redis_host`, `enable_redis = true` is refused at plan, because the default Redis host is the NFS server — set `enable_nfs = true` (Lab 13) for the duration of the lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Injects `REDIS_HOST`, `REDIS_PORT` and (without a password) `REDIS_URL`. Requires a host: `redis_host`, or NFS (plan-time check). Set `false` for apps that do not use Redis. |
| `redis_host` | `""` | Yes | Redis host; empty = the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM). |
| `redis_port` | `"6379"` | Yes | Port; validated as a number at plan time. |
| `redis_auth` | `""` | Yes | Redis password. When set, `REDIS_AUTH` is injected from the Kubernetes Secret `<PREFIX>-explicit-secrets` and `REDIS_URL` is **no longer injected**. |

#### Step 1 — Configure

```hcl
enable_nfs   = true                        # the default Redis host is the NFS server
enable_redis = true                        # off by default for Loki
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Step 2 — Apply

**Update**. The explicit-secrets Secret is updated and the pod rolls (and, because NFS is now mounted, the inferred update strategy becomes `Recreate`). ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

With `enable_redis = true` and no password, `REDIS_URL=redis://<nfs-ip>:<port>` is present and `REDIS_AUTH` absent; the Loki baseline has none of these. *Verified on `App_GKE`, Group 15; not re-run on Loki.*

**Does Loki use it?** No. Loki's configuration keeps its ring in memory and nothing in it reads the `REDIS_*` variables; they would sit unread in the pod environment. *Read from the module code (`Loki_Common/scripts/loki-config.yaml`); not tested on Loki.*

#### Explore further

- Set `enable_redis = false`: all `REDIS_*` variables disappear. That is Loki's default.
- Point `redis_host` at a Memorystore instance's private IP (`gcloud redis instances list --region="$REGION"`) for a managed Redis — still to no effect on Loki.

#### Watch out for

- An app that reads `REDIS_URL` must build it itself once `redis_auth` is set, because the module stops composing a URL rather than embed the password in it.
- Pointing `redis_host` at a non-existent address deploys fine and fails only inside the app. With network segmentation (Lab 6) on, the NetworkPolicy allows egress to the configured Redis host.

#### Revert

```hcl
enable_redis = false
enable_nfs   = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand Loki's "no database" configuration and the guards that keep it consistent.

**You will:** confirm there is no Cloud SQL database, user or proxy · see the plan refuse rotation and the proxy · learn which fields in this group do nothing on Loki.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Database engine. Loki has no external database — chunks and index are durable in a native GCS bucket, not a SQL database. Defaults to NONE. (e.g., 'NONE') |
| `application_database_name` | `"loki"` | Yes | Name of the database to create within the Cloud SQL instance. (e.g., 'loki') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"loki"` | Yes | Username of the database user created for the application. (e.g., 'loki') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database. (e.g., ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Not applicable to Loki (PostgreSQL only). |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins. Not applicable to Loki (PostgreSQL only). |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of the database user password. |
| `rotation_propagation_delay_sec` | `90` | Yes | Time in seconds to wait after a new database password is written to Secret Manager before restarting GKE pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** `database_type = "NONE"` is set by the Loki application configuration: Loki stores everything in its bucket and on local disk and has no use for Cloud SQL. With `database_type = "NONE"` the foundation creates no
database, no user, no password secret, no proxy sidecar and no database jobs. So
`application_database_name`, `application_database_user` and `database_password_length` change
nothing; the `postgres_extensions` and `mysql_plugins` pairs have no database to act on; the
`db_*_env_var_name` aliases have no connection to alias; and `rotation_propagation_delay_sec` is
only read by rotation.

#### Step 1 — Configure

Submit, one at a time, each of these and read the plan error:

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

```hcl
enable_cloudsql_volume = true            # Group 4 field; refused: no instance for the proxy
```

#### Step 2 — Apply

**Update**. Each fails at plan with a message naming `database_type` `"NONE"`; nothing changes.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl get jobs,cronjobs -n "$NS"                                                                 # no db-* jobs
```

*Verified on Homepage_GKE (2026-11-18 representative run), the reference for the "no database" configuration on GKE; not re-run on Loki.* The two guards are in the foundation's validation (`App_GKE/validation.tf`).

#### Watch out for

- **Do not change `database_type`.** A Cloud SQL engine would create a database Loki never
  reads, add a proxy sidecar and database jobs, and enable rotation and backups for nothing.

#### Revert

```hcl
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see what the files backup does on Loki and why the import is not for a running site, and learn where Loki's real data and retention live.

**You will:** find the `files-export` CronJob and its copy · read how a restore works · read
Loki's own retention settings. **Time:** 10 min · **Cost:** none · **Prerequisites /
external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to import. |
| `backup_format` | `"sql"` | Yes | Backup file format. (e.g., 'sql', 'tar', 'gz', 'auto') |

On this module Group 17 holds only the import fields; the backup schedule and retention are in
Group 7 (Lab 7). Loki has no database, so the import is the restore of the files backup: with
`enable_backup_import = true` the pod gets a first step, `files-import`, that runs before Loki
starts. On the baseline it copies `files/storage/` of the backups bucket back into
`gcs-$SERVICE-storage`, only if that bucket is empty, and once. It is meant for a **new** site:
deploy it with `deploy_application = false`, copy the folder
(`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), then update with
`deploy_application = true` and `enable_backup_import = true` (`backup_file` stays at its default;
a site with only a bucket has no archive to name). A site with the disk of Lab 7 also names its
archive: `backup_file = "backups/backup-<time>.tar.gz"`. The restore reads the backups bucket
only, not Google Drive.

#### Step 1 — Configure

Nothing to change. **Leave `enable_backup_import = false` on this site**: its bucket holds files,
so the `files-import` step would stop with an error, the new pod would not start, and the update
would fail after its waiting time. **`backup_uri` is declared on this module's form (Group 0) but
never passed to the foundation** — it is inert whatever you enter.

#### Step 2 — Apply

Nothing to apply.

#### Step 3 — Verify

```bash
kubectl get cronjobs -n "$NS"                               # $SERVICE-files-export
gcloud storage ls "gs://gcs-$SERVICE-backups/files/storage/" | head   # the copy, after the first run
```

*Read from the foundation's code (`App_GKE/files_backup.tf`, `import-files-backup.sh`); not run on
Loki.*

**Protecting Loki data.** Loki's data is the bucket `gs://$BUCKET`. Its configuration keeps logs
for **30 days** (`retention_period: 720h`, enforced by the compactor) and refuses lines older than a
week. To keep logs longer, copy the bucket, or change the retention in
`Loki_Common/scripts/loki-config.yaml` — a code change, not a form setting. Remember that tearing
the deployment down deletes the bucket (Task 6).

#### Revert

Nothing to revert.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Serve Loki over HTTPS through the Gateway API global load balancer, behind a Google sign-in — with a zero-config `nip.io` certificate or your own domain — and control its static IP.

**You will:** switch the Gateway on together with IAP · watch the managed certificate become ACTIVE and browse `https://<a-b-c-d>.nip.io` · see the Gateway health check mirror your liveness probe · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** **[External setup required]** the OAuth client from Lab 5, Step 1; for your own hostname also a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_domain` | `false` | **No** | Puts a public Gateway with HTTPS in front of Loki, on your domain or a `nip.io` hostname. Requires `enable_iap = true` (plan-time check). |
| `application_domains` | `[]` | **No** | Custom domain names to associate with the application Ingress. Only used when enable_custom_domain is true. (e.g., ['analytics.example.com']) |
| `reserve_static_ip` | `false` | Yes | Reserves a static **external** IP for a `LoadBalancer` Service. Leave it `false`: an external address cannot back the default internal load balancer, and the Gateway reserves its own global IP whatever this says. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to automatically generate. |

#### Step 1 — Configure

```hcl
enable_custom_domain    = true      # Gateway + managed certificate
application_domains     = []        # empty -> zero-config <a-b-c-d>.nip.io host
enable_iap              = true      # Group 5 fields: required with a Gateway
iap_authorized_users    = ["user:<your-email>"]
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

**The baseline has no Gateway**, and the plan refuses one without IAP. If you kept Lab 5's settings, the Gateway is already on and this block changes nothing. To use your own domain, set `application_domains = ["loki.example.com"]` and, after the apply, create an `A` record pointing at the Gateway IP. IAP stays required.

#### Step 2 — Apply

**Update** (warning: `enable_custom_domain` is not update-safe). These objects are created: a global IP `$SERVICE-gateway-ip`, a Gateway `$PREFIX-gateway`, an HTTPRoute `$PREFIX-route`, a `HealthCheckPolicy`, a `GCPBackendPolicy`, and Certificate Manager objects `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. The Service becomes `ClusterIP`, so the internal address `$ILB` goes away. ~10 minutes, then up to an hour for the certificate.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors the liveness probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /ready

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/ready"   # 302 https://accounts.google.com/... (IAP)
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="GKE_SERVICE_URL")].value}{"\n"}'   # https://<a-b-c-d>.nip.io
```

In a browser, signed in as an authorised user, `https://$HOST/ready` shows `ready`. With your own domain, use that name instead of `$HOST`.

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. *Verified on `App_GKE`, Group 19; not re-run on Loki.*

#### Explore further

- **Compare with the private options.** Without the Gateway, Loki has an internal address only (the default), or none outside the cluster with `service_type = "ClusterIP"` (Lab 6). For log shippers either is the better choice, because they cannot pass the sign-in (Lab 5). *Code only.*
- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing outside the cluster reaches the pods around IAP or Cloud Armor. The internal address is released when you switch the Gateway on, and an internal address, usually a new one, is assigned when you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- With the Gateway active, `uptime_check_config = { enabled = true, path = "/ready" }` (Lab 10) probes `https://<a-b-c-d>.nip.io/ready`, but it reaches IAP, not Loki.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Everything that uses the public address must follow a new static IP (or the Gateway being switched off and on).

#### Watch out for

- Switching the Gateway on or off changes how Loki is reached: on, a public hostname behind IAP and no internal address; off, an internal address and no public one. Update shippers, Grafana data sources, DNS records and bookmarks accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain    = false
application_domains     = []
static_ip_name          = ""
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

This is the baseline: the Gateway, its certificate and the global IP are removed and the Service gets an internal address again. Re-run Task 1, step 4 to refresh `ILB`, then the annotation check in Task 2, step 3 (it must say `Internal`). Remove any DNS record you created.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see why Loki cannot use `enable_cdn`.

**You will:** switch on Cloud Armor together with IAP, which also creates the Gateway · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes get 403 · see the plan refuse CDN.
**Time:** 35 min (rule propagation ~5–10 min), plus 10–60 min for the certificate · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** **[External setup required]** the OAuth client from Lab 5, Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the Gateway's backend, and switches the Gateway on. Requires `enable_iap = true` (plan-time check). |
| `admin_ip_ranges` | `[]` | Yes | Admin CIDR ranges. IPs allowed for privileged access. (e.g., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | **Not usable on Loki.** It switches the Gateway on, which requires IAP, and IAP cannot be combined with Cloud CDN. The plan refuses it either way. |

#### Step 1 — Configure

```hcl
enable_cloud_armor      = true                   # also switches the Gateway on
admin_ip_ranges         = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_iap              = true                   # Group 5 fields: required with a Gateway
iap_authorized_users    = ["user:<your-email>"]
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

Cloud Armor without `enable_iap` is refused at plan time.

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). The Gateway, its `nip.io` certificate and the policy are created, and the policy is attached to the Gateway's backend service. The Service becomes `ClusterIP`, so the internal address goes away. ~10 minutes, then up to an hour for the certificate.

#### Step 3 — Verify

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1005 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
echo "Backend service: $BS"
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,iap.enabled)"
# securityPolicy: .../<SERVICE>-waf-policy   iap enabled: true

export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
# once the certificate is ACTIVE (Lab 19, Step 3):
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/ready"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/ready?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/ready?id=1%27%20OR%20%271%27=%271"
# normal 302 (Google sign-in); xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

*Verified on `Odoo_GKE`, Group 21 — XSS/SQLi 403 after ~7 min; not re-run on Loki.* Cloud Armor checks a request before IAP does, so a blocked probe gets 403 and never sees the sign-in; *that combination is not tested here.*

**No CDN on Loki.** `enable_cdn = true` without IAP is refused because it would switch on a Gateway without a sign-in; with IAP it is refused with *"Cloud CDN and IAP cannot be enabled together."* Log queries would gain nothing from a cache anyway.

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/ready"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 302 (the sign-in) instead of 403, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. Callers inside the cluster reach the Service directly and pass neither Armor nor IAP.
- **Armor does not decide who may push to Loki.** The policy's last rule allows everything the WAF and rate limit do not block, and `admin_ip_ranges` adds an *allow* rule that skips the WAF for those addresses — it does not deny anyone else. IAP is what decides who gets through (Lab 5), which is why the plan requires it.
- **Clients can be banned.** This applies to callers that can pass IAP and use the Gateway. The rate rule allows 500 requests per minute per client address and bans for 300 s beyond that; a busy client, or many clients behind one NAT address, can exceed it and get `429`. WAF rules can also match on log text that looks like SQL or script and return `403`. Add your clients' egress range to `admin_ip_ranges` to exempt them. *Code only.*

#### Revert

```hcl
enable_cloud_armor      = false
admin_ip_ranges         = []
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

The policy is detached and deleted, and the Gateway, its certificate and the global IP go with it. The Service gets an internal address again: re-run Task 1, step 4 to refresh `ILB`, then the annotation check in Task 2, step 3 (it must say `Internal`).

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

curl -s "$URL/ready" >/dev/null   # any request; data-access entries appear within a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Verified on `App_GKE`, Group 22; not re-run on Loki.*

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

2. **Scale** — on Loki there is nothing to scale out: the replica count is fixed at 1 (Lab 4). Size the single pod instead, by changing `container_resources` and clicking **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and the pod is replaced with a RollingUpdate (or `Recreate`, if you chose it in Lab 6). `latest` stays Loki 3.6.12; set an exact version to upgrade.

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # the files-export CronJob, plus any jobs you added (Lab 11)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Nothing to re-run on a database** — Loki has none. The useful Day-2 check is the one in
   Task 2, step 2: push a line and query it back.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Loki's own log (logfmt: level=, msg=)
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="gkeapp"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open the GKE dashboard for this service under **Monitoring → Dashboards**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert). A private Loki has no uptime check (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

3. **Load-balancer view** — the baseline's internal load balancer is listed under **Network services → Load balancing**. Only while the Gateway is on (Labs 5, 19 and 21), the same page shows request rate, latency and backend health, and Cloud Armor decisions appear in the load balancer's request logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques, plus the failure modes observed when this module was tested group by group on a live project.

- **The apply succeeded but there is no workload (no namespace, no pods).** The module discovers the cluster and reads its status by impersonating `resource_creator_identity`; if that impersonation is denied, the status read fails. Older versions treated that as "no cluster" and skipped every Kubernetes resource while reporting success. The module now **fails the plan** with *"Cluster '…' was discovered … but its status could not be read"* and the exact `gcloud … --impersonate-service-account` command to reproduce it. Fix the impersonation grant, or (outside the platform) use the caller identity.
- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path returns a literal 200 at the pod (Task 2, step 1).
- **Push returns `204` but queries are empty:** see the Loki-specific notes below (labels and timestamps).
- **Loki logs storage `403` errors:** the `gke-sa-…` account has lost `roles/storage.objectAdmin` on `gs://$BUCKET` (Task 2, step 4).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; raise the quota or use binary memory suffixes), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **`$URL` does not answer:** the port-forward in your second terminal has stopped, or the pod is being replaced (Task 1, step 4).
- **`http://$ILB` times out:** expected from your workstation or Cloud Shell. From a VM, check that it is in the same VPC and region as the cluster.
- **No address / `<pending>` on the Service:** `kubectl describe svc "$SERVICE" -n "$NS"` shows the reason, for example no free address in the cluster's subnet or a load-balancer quota that is exhausted. With `service_type = "ClusterIP"` or a Gateway, `EXTERNAL-IP <none>` is correct.
- **Gateway returns 503 / 404 / no TLS (only if you switched it on, Labs 5, 19 and 21):** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, test the health path at the pod — the Gateway health check needs a literal `200`, while kubelet accepts redirects. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), and misspelt object keys (dropped silently).
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug. Run **Update** again unchanged; in testing the second run completed both times.
- **Image build or mirror failed:** review **Cloud Build → History**; the workload keeps its previous image.
- **403 / permission errors from the app:** the pod runs as the Kubernetes SA bound by Workload Identity to `gke-sa-<PREFIX>`; each secret the app reads must grant that SA `secretAccessor` (the module does this for secrets it knows about — check with `gcloud secrets get-iam-policy`).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, GCS buckets — **including `gcs-<service>-storage` with every log chunk in it** —
Kubernetes Jobs, the internal load balancer, any Gateway, global IP and Cloud Armor policy you switched
on, and monitoring objects.
Resources owned by **Services_GCP** (the VPC, GKE cluster, NFS server, registry) are managed
separately and are not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Job `lab-hb-now` | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 19 | DNS `A` records for your own domain | Delete them at your DNS provider |
| Labs 5, 19, 21 | OAuth client and consent screen | **APIs & Services → Credentials** |
| Lab 12 | Binary Authorization attestor, note and signing key; project policy | Shared with other apps — leave unless the project is yours alone |

After deletion, confirm:

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

A static IP or VPC address can take 20–30 minutes to be released after its load balancer is deleted; if a delete fails on an address still in use, wait and retry.

---

### Loki-specific notes for Tasks 3–6

- **No shell in the container.** Every `kubectl exec` step in Tasks 3–5 fails on this image. Use
  the pod spec (`kubectl get … -o jsonpath`), `kubectl logs` and the HTTP API through a
  port-forward instead.
- **Upgrading Loki.** The default `application_version = "latest"` builds Loki **3.6.12**, not
  upstream's moving `latest`; set an exact Loki version to move (Lab 3). The update is a
  RollingUpdate, so for a short time two Loki pods run — see Lab 6 for why `Recreate` is the
  safer choice for a single-replica Loki.
- **Where logs go when the pod is replaced.** Chunks already flushed to the bucket survive. Lines
  still in the ingester (memory plus the write-ahead log under `/loki`) are lost with the pod's
  ephemeral disk unless Lab 7's persistent disk is in place.
- **Troubleshooting: pod Ready, queries return nothing.** Check that the push really returned 204,
  that the stream labels in your query match the labels you pushed, and that the timestamp is
  within the last week — the configuration rejects samples older than 168 hours
  (`reject_old_samples_max_age`).
- **Troubleshooting: crash-loop after enabling a persistent disk.** `permission denied` on
  `/loki/rules` means the disk is root-owned: `stateful_fs_group` must stay `10001` (Lab 7).
- **Troubleshooting: `302`, `403` or `429` for a log shipper.** It uses the public Gateway address.
  `302` is the IAP sign-in (Lab 5); `403` can also be IAP, or a Cloud Armor WAF rule that matched the
  log text; `429` means more than 500 requests per minute from one address (Lab 21). Shippers belong
  on the internal or in-cluster address (Task 2, step 3).
- **Tear-down deletes your logs.** Both buckets are created with `force_destroy`, so deleting the
  deployment deletes every log chunk in `gs://$BUCKET`. Copy anything you must keep first
  (`gcloud storage cp -r "gs://$BUCKET" <destination>`).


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
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, pin the Loki version, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size the Loki pod, see why it can never scale beyond one replica, and learn which runtime settings take effect only at creation |
| Lab 5 — Identity-Aware Proxy | Give Loki a public address behind a Google sign-in (Gateway and IAP, switched on together) — and see why that locks out log shippers |
| Lab 6 — GKE Backend & Cluster | Pass Loki configuration through environment variables and secrets, see that Loki is private to the VPC, restrict it to the cluster, and isolate its namespace with a NetworkPolicy |
| Lab 7 — StatefulSet / PVC | Give Loki a persistent disk at `/loki` so its write-ahead log and index survive a pod replacement, and **prove** it with push–delete pod–query |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | See what a PodDisruptionBudget does to a single-replica Loki, and see the custom-SQL feature refused for lack of a database |
| Lab 10 — Observability | Tune Loki's probes (on this module `startup_probe_config` / `health_check_config` are the live ones), add a custom alert, and see why a private Loki gets no uptime check |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a CronJob that pushes to Loki on a schedule, and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share, prove files survive a restart, and see why Loki's own state must not go there |
| Lab 14 — Cloud Storage | Find Loki's log chunks in its storage bucket, add a second bucket mounted with GCS Fuse, and encrypt with CMEK |
| Lab 15 — Redis Cache | Read exactly which Redis variables the module injects, and why Loki keeps Redis off |
| Lab 16 — Database Backend | Understand Loki's "no database" configuration and the plan-time guards that keep it consistent |
| Lab 17 — Backup & Maintenance | See what the files backup does on Loki, why the import is not for a running site, and where Loki's real data and retention live |
| Lab 19 — Access & Networking | Switch on the Gateway API load balancer (only together with IAP), inspect its zero-config `nip.io` HTTPS certificate, move it to your own domain, and control its static IP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF and rate limit (only together with IAP), and see that it filters requests but does not decide who may push to Loki |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
