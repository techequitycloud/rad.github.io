---
title: "SearXNG on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy SearXNG on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# SearXNG on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/SearXNG_GKE)**

## Overview


**Estimated time:** core path (Tasks 1–2) about 40–60 minutes, most of it waiting for the image
build, the first deploy and the Gateway certificate; each feature lab 10–40 minutes; every lab end
to end about 7–8 hours.

SearXNG is a self-hosted metasearch engine: it forwards a query to many public search engines and
returns the merged results without profiling the person searching. The **SearXNG on GKE Autopilot**
module runs it as a **Deployment** on the shared GKE Autopilot cluster, one container listening on
port 8080, published through a **Gateway** with a Google-managed certificate on a
`<a-b-c-d>.nip.io` HTTPS hostname (`enable_custom_domain = true`). It has **no database**
(`database_type = "NONE"`, enforced by a plan-time check), no Cloud SQL proxy sidecar and no
storage bucket of its own, and it creates exactly one secret, `SEARXNG_SECRET` — a 32-character
random key SearXNG uses to sign cookies and image-proxy URLs.

The image is always **built**, not pulled: a short Dockerfile `FROM searxng/searxng` adds a RAD
settings override (`settings.rad.yml`) and an entrypoint wrapper. At start-up the wrapper writes the
real secret into the settings file, turns on the **JSON and CSV output formats** next to the HTML
page, sets the bot-detection limiter from `enable_limiter` (off by default), points SearXNG at Redis
when one is configured, and hands over to the stock entrypoint. The JSON API is why the module
exists — internal callers such as an n8n workflow query it — and the stock image ships it disabled.
Everything else — networking, secrets, jobs, security and monitoring — comes from the App_GKE
foundation.

The wrapper fixes the replica floor: the module always asks for **at least one pod**
(`min_instance_count` is hard-set to 1 in the wrapper), and the HorizontalPodAutoscaler may add
pods up to `max_instance_count` (default 3).

This lab is about operating the **GKE module and the Google Cloud platform**, not SearXNG's
search-engine settings. It is many labs in one: everyone deploys and verifies a baseline, then you
pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including a
  search through the HTML page and through the JSON API. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Three groups (database, backup, custom SQL) have
  nothing to act on because there is no database; their labs explain why and show the guards.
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
| Task 1 | 1 | Deploy SearXNG with defaults, run a search through the HTML page and the JSON API, and find every resource it created | 40–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | See which identity fields reach the deployment, pin `application_version` to a SearXNG release, and learn which name must never change | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Raise the autoscaling ceiling, see why the floor stays at one pod, and learn which runtime settings take effect only at creation | 25 min | Only while extra pods run | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Lock the namespace down with a NetworkPolicy, prove SearXNG still reaches the search engines and serves through the Gateway, and tune shutdown and rollout timing | 25 min | No | Service mesh / multi-cluster need platform features (optional) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the Deployment to a StatefulSet with a per-pod disk, and see why a stateless app gains nothing from it | 35 min | One small disk until deleted | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Read the disruption budget a one-pod floor produces, and add zone-spread constraints | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune the `/healthz` probes that also drive the Gateway health check, add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob that queries the JSON API, and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share, prove files survive a restart, and see why SearXNG never writes there | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root SearXNG user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Connect SearXNG to Redis, read the endpoint the entrypoint writes into its settings, and switch on the bot-detection limiter | 20–30 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand SearXNG's "no database" configuration and the plan-time guards that keep it consistent | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See why the database backup has nothing to back up here, and what there is to keep instead | 10 min | No | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See why custom SQL scripts are refused on SearXNG, which has no SQL database | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway load balancer SearXNG is published through by default, its `nip.io` certificate and health check, and add your own domain | 40 min | Yes (global LB + IP, already in the baseline) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of SearXNG with IAP, and see what it does to API callers | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives


By the end of this lab you will be able to:

- Deploy SearXNG from the RAD platform, prove the RAD build is serving its JSON API, and locate
  every resource it provisions in the cluster and the project.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Explain which SearXNG settings are fixed by the wrapper, and why.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites


- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact Registry, and shared
  service accounts this module depends on). You do not need to deploy this yourself first — the
  platform automatically detects whether it already exists in the target project and provisions
  it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Secret
  Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="searxng"            # application_name (Group 3) — change if you chose another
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
export WL="deploy/$SERVICE"                # SearXNG runs as a Deployment
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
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

What the defaults give you: one SearXNG pod (500m CPU / 512 MiB limits) in a **Deployment**, with an
HPA allowing one to three pods; no database, no Cloud SQL proxy, no NFS and no Redis
(`database_type = "NONE"`, `enable_nfs = false`, `enable_redis = false`); a Gateway with a reserved
global IP, a Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); a PodDisruptionBudget; the `SEARXNG_SECRET` secret in Secret
Manager, synced into the namespace; and the foundation's backups bucket `gcs-<service>-backups`,
which SearXNG never uses.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **SearXNG (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the image
   with Cloud Build (`FROM searxng/searxng:2026.12.26-34c191342` plus the RAD override and entrypoint), creates
   the secret, the namespace and the Kubernetes Secret synced from Secret Manager, then the
   Deployment and the Gateway. There is no setup job. A first deploy takes roughly
   **25–40 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a Deployment `$SERVICE` with one pod `1/1` (no proxy sidecar), an HPA `1/3`, a PDB
   `$PREFIX-pdb`, no Jobs, and a Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the SearXNG Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]


1. **Health.** `/healthz` is the path of the startup, liveness and readiness probes and of the
   Gateway health check, which needs a literal `200`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthz"     # 200
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"            # 200 (the search page)
   ```

   *`/healthz` returning 200 on GKE was observed in the 2026-09-10 baseline.*

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:8080`, then
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/healthz`.

2. **Search through the HTML page and the JSON API.** Open `$URL` in a browser and search for
   anything. Then call the API the module exists to serve:

   ```bash
   curl -s "${URL}/search?q=kubernetes+autopilot&format=json" \
     | python3 -c "import json,sys; d=json.load(sys.stdin); print(len(d['results']), 'results'); print(d['results'][0]['url'])"
   curl -s -o /dev/null -w "csv: %{http_code}\n" "${URL}/search?q=test&format=csv"   # 200
   ```

   A number of results and a URL is the pass. A **403** on `format=json` means the pod is running
   the stock image, not the RAD build — see Lab 4. *JSON 200 with 29 parsed results and CSV 200
   were observed in the 2026-09-10 baseline.* There is no first-run account and no
   admin password: SearXNG has none, so anyone who can reach the URL can search. Put IAP in front
   (Lab 20) if that matters.

3. **Check what SearXNG was told** (names only for secrets):

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in SEARXNG_BIND_ADDRESS SEARXNG_LIMITER ENABLE_REDIS INSTANCE_NAME REDIS_URL DB_HOST GKE_SERVICE_URL; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -x SEARXNG_SECRET'
   kubectl exec -n "$NS" "$WL" -c "$APP" -- grep -A3 "^search:" /etc/searxng/settings.yml
   ```

   Expected: `SEARXNG_BIND_ADDRESS=0.0.0.0:8080`, `SEARXNG_LIMITER=false`, `ENABLE_REDIS=false`,
   `INSTANCE_NAME=SearXNG`, `REDIS_URL` and `DB_HOST` empty, `GKE_SERVICE_URL` the HTTPS nip.io
   URL, the name `SEARXNG_SECRET` present, and a `formats` list containing `json` and `csv`.

4. **See what the baseline provisioned:**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # just the SearXNG container
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # secret-<service>-searxng-key
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # the backups bucket only
   ```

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
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources. (e.g., &#123; environment = "dev", team = "platform" }) |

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a GKE dashboard. Its title starts with `GKE Application`, not `SearXNG Search`: the shared SearXNG configuration supplies no display name, so the foundation falls back to its default (Lab 3). Labels, channels, alerts and the dashboard are verified on App_GKE. Google sends a verification email to new notification addresses.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "${URL}/healthz" >/dev/null; done`) to see request and CPU panels move.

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

> **Objective:** see which identity fields actually reach the deployment, pin SearXNG to a known
> release, and know which name must never change.

**You will:** set a display name and description and look for them · pin `application_version` and
watch a new build and rollout · confirm the resource names did not move.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users`
makes the dashboard exist; a SearXNG image tag that exists on `searxng/searxng`.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"searxng"` | **No** | Internal identifier for the application. Used in Kubernetes deployment names, Artifact Registry, and Secret Manager. (e.g., 'searxng') |
| `application_display_name` | `"SearXNG Search"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'SearXNG Search') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'SearXNG privacy-respecting metasearch engine on GKE') |
| `application_version` | `"latest"` | Yes | SearXNG release to run, as an exact tag of its image. 'latest' means the tested release '2026.12.26-34c191342', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |

What the code does with each:

- `application_version` is the `searxng/searxng` tag the Dockerfile builds `FROM`, and changing it
  triggers a new Cloud Build and a rollout. Note that the Foundation also passes the same value to
  the build as `APP_VERSION`, which is exactly the build argument this Dockerfile reads.
- `application_display_name` and `application_description` are forwarded to the foundation, but
  App_GKE takes the dashboard name and description from the application's shared configuration,
  and the SearXNG configuration supplies neither. On this module they change nothing; the
  dashboard is titled from the foundation's default, `GKE Application`.

#### Step 1 — Configure

```hcl
application_display_name = "SearXNG (lab)"
application_version      = "<a-searxng-tag>"   # an exact tag published for searxng/searxng
```

#### Step 2 — Apply

**Update**. The version change runs Cloud Build (~3–5 min) and rolls the Deployment; with NFS off the
strategy is `RollingUpdate`, so the new pod is Ready before the old one stops. ~8 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # …/searxng:<your tag>
kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "GKE"
curl -s "${URL}/search?q=test&format=json" | python3 -c "import json,sys; print(len(json.load(sys.stdin)['results']))"
```

Expected: the image tag is yours, the rollout completes, the workload name is unchanged, the
dashboard title has **not** picked up `SearXNG (lab)`, and the JSON API still answers. Custom builds
and version-triggered rollouts are verified on App_GKE; not re-run on SearXNG.

#### Explore further

- With `application_version = "latest"` the image is tagged with the tested release
  `2026.12.26-34c191342`, and a rebuild reuses that tag. The pods use
  `imagePullPolicy: Always` for custom images, so a restart pulls the newest build; read the running
  digest with `kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].status.containerStatuses[0].imageID}'`.
  An earlier test recorded that a rebuild under the unchanged `latest` tag did not roll the Deployment by
  itself; `kubectl rollout restart "$WL" -n "$NS"` picks it up.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded in
  every resource name — namespace, Deployment, secret, Gateway IP — and a change creates a new
  deployment beside the old one.
- A SearXNG release can rename settings that `settings.rad.yml` sets; after a version change, run
  the JSON check in Task 2 again.

#### Revert

```hcl
application_display_name = "SearXNG Search"
application_version      = "latest"     # triggers another build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** control how far SearXNG scales and how big each pod is, and learn which runtime
> settings are applied only when the workload is created.

**You will:** raise the HPA ceiling and lengthen the load-balancer timeout · see why the floor stays
at one pod · change the size of the pod and see it replaced · see why the image source
must stay `custom`.
**Time:** 25 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills
requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false for infrastructure-only provisioning. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA) to automatically adjust CPU and memory requests. Recommended for GKE Autopilot to reduce cost. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. 'custom' (the default) builds from SearXNG_Common/scripts/Dockerfile, which is the ONLY delivery mechanism for settings.rad.yml -- the override that enables the JSON/CSV output formats, makes the limiter controllable from enable_limiter, and injects $SEARXNG_SECRET. 'prebuilt' deploys the stock searxng/searxng image, which ships json/csv DISABLED and the limiter unconditionally ON, so every API request returns HTTP 403 while the HTML UI keeps working, and enable_limiter/limiter_pass_ips have no effect; choose it only if you do not need the REST API. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Must be at least 1 for GKE. |
| `max_instance_count` | `3` | Yes | Maximum number of pod replicas. Acts as a cost ceiling. |
| `container_port` | `8080` | Yes | TCP port that SearXNG listens on inside the container. Defaults to 8080. |
| `container_resources` | see `variables.tf` | Yes | CPU and memory resource limits for the SearXNG container. SearXNG is lightweight; 500m CPU and 512Mi memory is sufficient for moderate traffic. |
| `timeout_seconds` | `60` | Yes | Maximum seconds the load balancer waits for a backend pod response. Valid range: 0–3600. (e.g., 60) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' or 'h2c'. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar. SearXNG does not use a database — leave false. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. Not used by SearXNG. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |

What is live here, read from the wrapper:

- `max_instance_count` reaches the HPA. **`min_instance_count` does not**: the wrapper hard-sets the
  module's minimum to `1`, and App_GKE uses the module's value, so the form field changes nothing.
- `container_resources` is fed into the shared configuration and sizes the pod; a change replaces it
  (see *Verify*).
- `container_image_source` must stay `custom`. The RAD Dockerfile is the only way the JSON/CSV
  formats, the limiter setting and the secret substitution reach SearXNG; with `prebuilt`, the
  stock image serves the HTML page and refuses `format=json` with 403.

#### Step 1 — Configure

```hcl
max_instance_count = 5          # HPA ceiling / cost cap
min_instance_count = 2          # try it: see Verify
timeout_seconds    = 120        # Gateway backend timeout for slow upstream engines
container_resources = {
  cpu_limit    = "1000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
}
```

#### Step 2 — Apply

**Update**. The HPA and backend timeout are updated in place, and the pod is replaced with the new size. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa "$SERVICE" -n "$NS"            # MINPODS 1  MAXPODS 5
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: the HPA shows `MAXPODS 5` but `MINPODS 1` — your `min_instance_count = 2` did not reach
it — and the pod's limits are the ones you set (`1` CPU / `1Gi`; Autopilot can round a size up to
one it allows), because the pod is replaced with the new size. *The new size and the fixed floor are
read from the code and were not measured.*

#### Explore further

- **Prove the image point (read-only):** `kubectl exec -n "$NS" "$WL" -c "$APP" -- ls /etc/searxng/`
  shows `settings.rad.yml`, which only the RAD build contains.
- `enable_vertical_pod_autoscaling = true` removes the HPA; with the fixed floor of 1 the plan's
  guard against a minimum above 1 does not fire.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a
  running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- The search engines SearXNG queries may rate-limit or block it under heavy use; more pods share
  the same Cloud NAT egress address, so scaling out does not spread that load.

#### Revert

```hcl
min_instance_count  = 1
max_instance_count  = 3
timeout_seconds     = 60
container_resources = { cpu_limit = "500m", memory_limit = "512Mi" }
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | see `variables.tf` | Yes | Static environment variables injected into the SearXNG container. (e.g., &#123; INSTANCE_NAME = "My SearXNG", AUTOCOMPLETE = "google" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. (e.g., 30) |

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
gcloud secrets describe "secret-$SERVICE-searxng-key" --project="$PROJECT" --format="yaml(rotation)"
```

Keep the module's own `INSTANCE_NAME` and `AUTOCOMPLETE` entries in `environment_variables` if you want them — your map replaces the default map. A pod that is `1/1 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting.

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.
- Verified on App_GKE (env vars, the `$(GKE_SERVICE_URL)` sentinel, the sync and the automatic move into a Secret); not re-run on SearXNG.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `secret_rotation_period` does not rotate anything — it only schedules notifications.
- Rotated values reach the Kubernetes Secret in ~2 minutes but reach the **pod** only on restart.

#### Revert

```hcl
environment_variables        = { INSTANCE_NAME = "SearXNG", AUTOCOMPLETE = "" }
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Then delete the lab secret: `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — GKE Backend & Cluster (Group 6)

> **Objective:** isolate the SearXNG namespace with a NetworkPolicy and tune shutdown and rollout
> timing, while keeping the Gateway path and the outbound search traffic working.

**You will:** enable network segmentation; prove SearXNG still reaches the public search engines and
still serves through the Gateway; tune grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** Multi-Cluster Services needs
a registered fleet; service mesh needs Cloud Service Mesh — both optional and not required for this
lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services by creating a ServiceExport. Requires the GKE Hub MCS feature. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. SearXNG is stateless; use 'Deployment'. |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating the container. Valid range: 0–3600. |
| `enable_network_segmentation` | `false` | **No** | Creates Kubernetes NetworkPolicy resources to restrict inter-pod traffic. Recommended for hardened deployments. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. |
| `namespace_name` | `""` | **No** | Kubernetes namespace for the application resources. Leave empty to auto-generate. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. SearXNG is stateless; use 'None' for even load distribution. |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes Deployment rollout to complete. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight searches finish
deployment_timeout               = 2400
```

#### Step 2 — Apply

Creates one NetworkPolicy; the pod template changes (grace period), so SearXNG rolls. 5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The Gateway path still works, and SearXNG can still reach the public engines
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthz"                          # 200
curl -s "${URL}/search?q=test&format=json" | python3 -c "import json,sys; print(len(json.load(sys.stdin)['results']), 'results')"
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

A non-zero result count is the egress proof: every result came from an outbound call to a public
search engine. If the count drops to zero with the policy on, read the egress rules for internet
access. The NetworkPolicy itself is verified on Odoo_GKE; the search check was not run on
SearXNG.

#### Explore further

- Start a throwaway pod in another namespace and try to reach SearXNG directly — it should time
  out: `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local:8080/healthz`.
  This matters for SearXNG: an n8n or other in-cluster caller in another namespace is blocked too.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- With NFS off, the inferred strategy is `RollingUpdate`, which suits a stateless app; check with
  `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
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
| `stateful_pvc_enabled` | `null` | **No** | Enables PVC templates in the StatefulSet. SearXNG is stateless — leave null. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each StatefulSet PVC. Only used when stateful_pvc_enabled is true. (e.g., '10Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Filesystem path for the per-pod PVC. Only used when stateful_pvc_enabled is true. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for StatefulSet PVCs. (e.g., 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service for the StatefulSet. Leave null to use module defaults. |
| `stateful_pod_management_policy` | `null` | Yes | Pod management policy for StatefulSet ('OrderedReady' or 'Parallel'). |
| `stateful_update_strategy` | `null` | Yes | Update strategy for StatefulSet ('RollingUpdate' or 'OnDelete'). |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave unset. |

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
stateful_fs_group              = 1000            # SearXNG runs as a non-root user; any non-zero GID makes the PVC writable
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
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthz"   # still serving
```

#### Explore further

- SearXNG writes nothing of its own to `/srv/appdata`; the marker you wrote is the only thing there. A per-pod disk buys a stateless app nothing, which is why the module defaults to a Deployment.
- With NFS on (Lab 13), try `stateful_pvc_mount_path = "/mnt/nfs"`: the plan fails — *"A container cannot mount two volumes at one path."*
- StatefulSet conversion, the headless Service and the write–replace–read are verified on App_GKE; not re-run on SearXNG.
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- When the HPA adds a second pod `$SERVICE-1`, it starts only after `-0` is Ready (`OrderedReady`) and gets its **own** PVC `data-$SERVICE-1` — per-pod storage is not shared storage. (`min_instance_count` cannot force this here; Lab 4 explains why.)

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
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the namespace to limit total resource consumption. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed across all pods in the namespace. Leave empty for no quota. (e.g., '4', '4000m') |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed across all pods. Leave empty for no quota. (e.g., '8', '8000m') |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods. Leave empty for no quota. Must use binary unit suffix (e.g., '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods. Leave empty for no quota. Must use binary unit suffix (e.g., '8Gi', '16384Mi'). |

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

Expected: `Used` shows the running SearXNG pod(s) — there is no proxy sidecar — well under `Hard`. Verified on App_GKE.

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

> **Objective:** understand the disruption budget SearXNG's one-pod floor produces, and spread
> replicas across failure domains when the HPA adds them.

**You will:** read the default PDB and its allowed disruptions · add topology spread constraints and
see them on the pod spec · learn which PDB values block drains forever.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates a PodDisruptionBudget to limit simultaneous pod unavailability during voluntary disruptions. |
| `pdb_min_available` | `"1"` | Yes | Minimum pods that must remain available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds TopologySpreadConstraints to distribute pods evenly across zones. Recommended for production with min_instance_count > 1. |
| `topology_spread_strict` | `false` | Yes | When true, uses 'DoNotSchedule' if spread constraint cannot be satisfied. Only used when enable_topology_spread is true. |

The baseline already has a PDB (`enable_pod_disruption_budget = true`, `pdb_min_available = "1"`,
and `max_instance_count` above 1). With the wrapper's fixed floor of one pod, the HPA usually runs
exactly one replica, so the budget allows **zero** voluntary disruptions most of the time.

#### Step 1 — Configure

```hcl
enable_pod_disruption_budget = true
pdb_min_available            = "1"
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Step 2 — Apply

**Update**. The pod template gains the spread constraints (a rollout). ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 0 (with one pod)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

`ALLOWED DISRUPTIONS 0` means a node drain (for example an Autopilot upgrade) has to wait on this
pod. PDB and spread constraints are verified on App_GKE; the zero-disruption reading follows
from the fixed floor and was not measured on SearXNG.

#### Explore further

- Generate load until the HPA adds a second pod (`kubectl get hpa -n "$NS" -w`); `ALLOWED
  DISRUPTIONS` becomes `1` while two pods run.
- Set `pdb_min_available = "5"` with `max_instance_count = 5`: the plan fails — a PDB requiring
  every replica would block node drains permanently.

#### Watch out for

- You cannot raise the floor to two replicas from the form (Lab 4), so the usual fix for a
  zero-disruption budget is not available. For a stateless app like SearXNG, consider
  `enable_pod_disruption_budget = false` so drains can proceed; the Deployment restarts the pod on
  another node.

#### Revert

```hcl
enable_pod_disruption_budget = true
pdb_min_available            = "1"
enable_topology_spread       = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** tune the probes that decide when the SearXNG pod is started, alive and ready — and
> which the Gateway's health check mirrors — and add synthetic and metric-based monitoring.

**You will:** set probe timings and see them on the live pod and in the HealthCheckPolicy · create an
uptime check against the `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:**
Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness probe configuration. Example: &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe configuration. Example: &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Example: &#123; enabled = false, path = "/healthz", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe passed to SearXNG_Common. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe passed to SearXNG_Common. |

Which probe fields are live, read from the wrapper: **`startup_probe` and `liveness_probe`**. They
go into the shared SearXNG configuration, which App_GKE turns into the startup, liveness and
readiness probes and copies into the Gateway's HealthCheckPolicy. `startup_probe_config` and
`health_check_config` are forwarded too, but the foundation uses the configuration's probes
instead. All default to `/healthz`, which SearXNG answers with 200 on GKE.

#### Step 1 — Configure

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 5, timeout_seconds = 4, period_seconds = 8, failure_threshold = 12
}
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"     # must return a literal 200 for the Gateway
  initial_delay_seconds = 20, timeout_seconds = 6, period_seconds = 20, failure_threshold = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/healthz"      # 200 on GKE; Cloud Run is the platform that intercepts it
  check_interval = "60s"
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

**Update**. The pod template changes (a rollout), the HealthCheckPolicy is updated, and an uptime
check and an alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /healthz
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Expected: liveness and readiness with `initialDelaySeconds 20`, `periodSeconds 20`,
`failureThreshold 5`; startup with `periodSeconds 8`, `failureThreshold 12`; the health check on
`/healthz`; an uptime check on the `nip.io` host; your policy. Probes driving the HealthCheckPolicy,
uptime checks and alert policies are verified on App_GKE; the `/healthz` 200 was observed on
SearXNG in an earlier test.

#### Explore further

- Edit `health_check_config` instead (say, `path = "/nope"`) and apply: the live probes do not
  change. That is how you tell a wired field from an inert one.
- Break the liveness probe on purpose (`liveness_probe.path = "/nope"`): SearXNG returns 404,
  kubelet restarts the container, and the Gateway marks the backend unhealthy. Revert promptly.

#### Watch out for

- The probe path must return a literal **200** for the Gateway health check; kubelet alone would
  also accept a redirect.
- An uptime check is created only when the endpoint has a stable public host — here the Gateway's
  `nip.io` host, present in the baseline.

#### Revert

Restore the default `startup_probe` (`initial_delay_seconds = 10`, `timeout_seconds = 5`,
`period_seconds = 10`, `failure_threshold = 6`) and `liveness_probe` (`initial_delay_seconds = 15`,
`timeout_seconds = 5`, `period_seconds = 30`, `failure_threshold = 3`), both on `/healthz`, then:

```hcl
uptime_check_config = { enabled = false, path = "/healthz" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** run one-off setup Jobs in a controlled order, a scheduled CronJob that uses
> SearXNG's JSON API, and a sibling service the app reaches by an injected URL.

**You will:** add an ordered pair of init Jobs · add a CronJob that queries SearXNG and run it on
demand · add an `nginx` sibling and call it from inside the SearXNG container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs to run before the application. SearXNG requires no initialisation jobs. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. (e.g., for periodic cache management) |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services. Removing an entry that has a persistent_volume deletes that disk with its data. |

SearXNG ships **no** init jobs, so there is no default to restate: whatever you list is the whole
set.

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
  name     = "lab-search"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["curl -s -o /dev/null -w 'json %{http_code}\\n' \"http://<SERVICE>.<NS>.svc.cluster.local:8080/search?q=test&format=json\""]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

Replace `<SERVICE>` and `<NS>` with your values (they are the same name). The CronJob calls
SearXNG inside the cluster, the way an n8n workflow in the cluster would.

#### Step 2 — Apply

**Update**. New Jobs, a CronJob, a Deployment + Service for `nginx`, and a rollout of SearXNG (it
gains `NGINX_URL`). The apply waits ~45 s for `lab-base`. ~8 minutes.

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
kubectl get cronjob "$SERVICE-lab-search" -n "$NS"                      # SCHEDULE 0 3 * * *
kubectl create job lab-search-manual --from=cronjob/"$SERVICE"-lab-search -n "$NS"
kubectl wait --for=condition=complete job/lab-search-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-search-manual                             # json 200

kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'        # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,urllib.request; r=urllib.request.urlopen(os.environ['NGINX_URL']); print(r.status)"
```

Expected: `lab-dependent` starts after `lab-base` completes, the manual run logs `json 200`, and
SearXNG reaches the sibling with 200 (SearXNG's image is Python, so `python3` is available).
Ordering, CronJobs and sibling services are verified on App_GKE; not re-run on SearXNG.

#### Explore further

- With Lab 6's network segmentation on, the CronJob still reaches SearXNG — it runs in the same
  namespace.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs are re-created only when their definition changes; an unchanged apply leaves completed Jobs
  alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-search-manual -n "$NS"`).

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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automated builds and deployments. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. Required when enable_cicd_trigger is true. |
| `github_token` | `""` | Yes | GitHub Personal Access Token. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Alternative to github_token. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced Trigger Config. Example: &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Build trigger", substitutions = &#123;} }. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Cloud Deploy promotion pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
```

The enforcement mode stays at the foundation's `ALWAYS_ALLOW`: this wrapper declares `binauthz_evaluation_mode` only as a hidden platform variable and does not forward it.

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

- A stricter policy (`REQUIRE_ATTESTATION`) is set in `Services_GCP`, not here. It counts for the whole project and refuses every image that has not been signed by each attestor in the policy, rollbacks included.
- Binary Authorization on the cluster is verified on App_GKE; the GitHub and Cloud Deploy paths need external setup and are *code only* for this module.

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
| `enable_nfs` | `false` | **No** | Mounts the shared NFS share (served by the `Services_GCP` NFS VM) into the pod. SearXNG is stateless and does not require NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path for NFS mount inside the container. Only used when enable_nfs is true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for inline NFS GCE VM when no existing server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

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

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# The NFS server IP the module injected (REDIS_HOST stays empty while enable_redis is false)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

SearXNG itself writes nothing to the share — the marker is the only file there. NFS mounting and the write–restart–read are verified on App_GKE.

#### Explore further

- Set `enable_nfs = false` while `enable_redis = true` and no `redis_host`: the plan fails, because the default Redis host **is** the NFS server. Equal `NFS_SERVER_IP` and `REDIS_HOST` values mean NFS is load-bearing even if the share is empty.
- With the share mounted the inferred strategy is `Recreate`; with `enable_nfs = false` (the SearXNG default) it is `RollingUpdate` — check `.spec.strategy.type` before and after.

#### Watch out for

- Mount the share where the app **actually writes**. A mount at the wrong path gives you a healthy, empty share while the data stays on the pod's ephemeral disk — only a write–restart–read proves it.
- Lock-based stores (SQLite, LevelDB, bbolt, LMDB) misbehave on NFS; use a per-pod disk (Lab 7) for those.

#### Revert

```hcl
enable_nfs                  = false
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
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
| `create_cloud_storage` | `false` | **No** | Controls whether the module provisions GCS buckets. SearXNG is stateless and typically requires no persistent storage. |
| `storage_buckets` | `[]` | **No** | Cloud Storage bucket configurations. Only used when create_cloud_storage is true. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse volumes to mount inside the container. |
| `manage_storage_kms_iam` | `false` | **No** | Creates CMEK KMS keyring and grants GCS service account encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | Creates an Artifact Registry KMS key and enables CMEK encryption of container images. |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. Set to 0 to disable. |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which images are eligible for deletion from Artifact Registry. Set to 0 to disable.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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
  # writable by SearXNG's non-root user. Read the ids first:
  #   kubectl exec -n "$NS" "$WL" -c "$APP" -- id
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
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

The write must reach the **bucket**, not just succeed in the container — the last command proves it. SearXNG does not use the bucket; it is yours. GCS Fuse mounts with ownership options and CMEK are verified on App_GKE.

#### Explore further

- Remove the `uid`/`gid`/mode options and write again. On a Deployment the mount is then owned by root and the non-root SearXNG process typically gets `Permission denied` — the GKE Fuse driver does not default to a writable owner for non-root users. (On a StatefulSet with `stateful_fs_group` set, the fsGroup makes it group-writable instead — that is how it worked in testing.)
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

> **Objective:** connect SearXNG to Redis, read the endpoint the entrypoint writes into its settings,
> and turn on the bot-detection limiter with an allowlist for trusted callers.

**You will:** enable Redis and read the injected variables · find the Valkey line in the
entrypoint's log · switch the limiter on and see the plan refuse it without Redis.
**Time:** 20–30 min · **Cost:** none (the shared NFS VM co-hosts Redis) · **Prerequisites /
external setup:** a `Services_GCP` NFS server in the project, or your own Redis host.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis for SearXNG rate limiting and bot detection. Recommended for public-facing deployments. When true and no redis_host is provided, defaults to 127.0.0.1 (sidecar). |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Leave blank to default to 127.0.0.1 when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if Redis does not require authentication. Treated as sensitive. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `enable_limiter` | `false` | Yes | Enables the SearXNG bot-detection limiter (rate limiting and abuse protection). Requires enable_redis. Leave false for a private, API-only instance: the limiter treats header-less server-to-server JSON calls as bots and blocks them. Set true on any instance reachable from the public internet, and exempt your callers with limiter_pass_ips. |
| `limiter_pass_ips` | `[]` | Yes | Source CIDR ranges exempt from the limiter's bot detection, for trusted server-to-server callers such as n8n. Only applies when enable_limiter is true; everything not listed stays rate-limited. (e.g., ['10.0.0.0/8']) |
| `limiter_trusted_proxies` | `[]` | Yes | Reverse-proxy CIDRs whose X-Forwarded-For header the bot detector should trust when resolving a client IP. Leave empty unless a proxy you control fronts the service: naming a wide range lets a caller spoof an allowlisted source address and bypass limiter_pass_ips entirely. (e.g., ['130.211.0.0/22']) |

How the pieces fit, read from the code:

- SearXNG reads its Redis (it calls it Valkey) endpoint **only** from its settings file. The
  entrypoint takes `REDIS_URL`, rewrites the scheme to `valkey://`, appends `/0` if no database
  number is given, and writes it into `settings.yml` at start-up.
- With `enable_redis = true` and no password, the foundation injects `REDIS_HOST`, `REDIS_PORT`
  and `REDIS_URL` pointing at `redis_host`, or at the shared NFS VM when `redis_host` is empty. The
  wrapper also sets a `REDIS_URL` with a `127.0.0.1` fallback, but the foundation's value is merged
  after it and wins whenever a host is known. **The variable descriptions' "defaults to 127.0.0.1
  (sidecar)" is not what happens:** there is no Redis sidecar, and the plan refuses
  `enable_redis = true` unless `redis_host` is set, `enable_nfs` is on, or an NFS server is
  discoverable.
- With `redis_auth` set, the foundation stops injecting `REDIS_URL`, and the shared SearXNG
  configuration delivers a password-bearing `REDIS_URL` as a Secret Manager reference. That URL is
  built from `redis_host` or `127.0.0.1` — **not** the NFS address — so a password needs an explicit
  `redis_host`.
- `enable_limiter` becomes `SEARXNG_LIMITER`; the entrypoint writes it into `settings.yml` and
  refuses to start if the limiter is on with no Redis. The wrapper additionally fails the **plan**
  when `enable_limiter = true` and `enable_redis = false`.
- With the limiter on, `limiter_pass_ips` and `limiter_trusted_proxies` are written into
  `limiter.toml` as `pass_ip` and `trusted_proxies`; `link_token` stays off so API clients are not
  forced through a browser round-trip.

#### Step 1 — Configure

First submit the limiter alone to see the guard:

```hcl
enable_limiter = true
enable_redis   = false
```

Then the working combination:

```hcl
enable_redis     = true
redis_host       = ""                 # empty: the shared NFS VM, which co-hosts Redis
enable_limiter   = true
limiter_pass_ips = ["10.0.0.0/8"]     # in-cluster and VPC callers, e.g. n8n
```

#### Step 2 — Apply

The first submission fails at **plan** with `enable_limiter = true requires enable_redis = true`;
nothing changes. The second rolls the pod (~5 min).

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{"\n"}{end}' \
  | grep -E "REDIS|SEARXNG_LIMITER"
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="value(networkInterfaces[0].networkIP)"
kubectl logs -n "$NS" "$WL" -c "$APP" | grep "searxng-rad-entrypoint"
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /etc/searxng/limiter.toml
```

Expected: `REDIS_HOST` equal to the NFS VM's IP, `REDIS_URL=redis://<that IP>:6379`,
`SEARXNG_LIMITER=true`, `SEARXNG_LIMITER_PASS_IPS=10.0.0.0/8`; entrypoint lines
`valkey url set to valkey://<that IP>:6379/0` and `limiter ON; …`; and a `limiter.toml` with your
`pass_ip`. The foundation's Redis injection is verified on App_GKE; **the limiter itself was
never exercised live** on this module, so treat its behaviour as what the code predicts.

#### Explore further

- **Who the limiter sees.** Through the Gateway, SearXNG's connection comes from Google's front end,
  and the real client address arrives in `X-Forwarded-For`, which the front end **appends** to. With
  `limiter_trusted_proxies` empty, SearXNG uses the connection address, so public callers look alike
  to it. Trusting the front-end ranges makes SearXNG read `X-Forwarded-For`; this repository's
  measurements found it takes the **leftmost** entry, which a caller can set. Calls from inside the
  cluster (the Lab 11 CronJob) arrive directly, so `limiter_pass_ips = ["10.0.0.0/8"]` is the part
  that is most likely to work as intended. None of this was measured on SearXNG.
- With a password: set `redis_auth` **and** an explicit `redis_host`, apply, and read `REDIS_URL`
  again — it is now a reference to a Kubernetes Secret.

#### Watch out for

- **Never set `limiter_trusted_proxies` to a wide range** such as `0.0.0.0/0`: it tells the bot
  detector to believe a caller-supplied `X-Forwarded-For`, so anyone can claim an allowlisted
  address.
- With the limiter on, header-less API calls are treated as bots unless their source matches
  `limiter_pass_ips`.

#### Revert

```hcl
enable_limiter          = false
limiter_pass_ips        = []
limiter_trusted_proxies = []
enable_redis            = false
redis_host              = ""
redis_auth              = ""
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand SearXNG's "no database" configuration and the plan-time guards that keep
> it consistent.

**You will:** confirm from the running pod that there is no database · watch the plan refuse a
database type, extensions and password rotation.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database type. SearXNG does not use a database — this must remain 'NONE'. |
| `application_database_name` | `"searxngdb"` | Yes | Database name. Not applicable to SearXNG. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"searxnguser"` | Yes | Database user. Not applicable to SearXNG. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not used by SearXNG. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables PostgreSQL extensions. Not applicable to SearXNG. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not applicable to SearXNG. |
| `enable_mysql_plugins` | `false` | Yes | Enables MySQL plugins. Not applicable to SearXNG. |
| `mysql_plugins` | `[]` | Yes | MySQL plugins to install. Not applicable to SearXNG. |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of secrets. Not applicable to SearXNG's session key. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a secret rotation before restarting pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

`database_type = "NONE"` is enforced by the module: its own plan-time check refuses any other value
("SearXNG does not use a database"), so the extension, plugin, rotation and alias settings in this
group have nothing to act on. `application_database_name` and `application_database_user` change
nothing on any module — the database would be named after the service.

#### Step 1 — Configure

Submit each of these on its own and read the plan error:

```hcl
database_type = "POSTGRES"                   # refused by SearXNG's own check
```

```hcl
enable_auto_password_rotation = true         # refused: requires a database
```

#### Step 2 — Apply

Each submission fails at **plan**; nothing changes.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "DB_HOST=[$DB_HOST] DB_NAME=[$DB_NAME]"'
```

Expected: only the SearXNG container, and empty or unused database variables. The no-database
configuration is verified on Homepage_GKE (2026-11-18 representative run).

#### Watch out for

- Nothing to revert: the refused submissions changed nothing.

#### Revert

Nothing to revert.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see why the database backup has nothing to back up here, and what there is to keep
> instead.

**You will:** watch the plan refuse a restore · identify what makes a SearXNG deployment
reproducible.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for backup jobs. SearXNG is stateless; this applies only if backups are configured. |
| `backup_retention_days` | `7` | Yes | Days to retain backup files in the GCS backup bucket. |
| `enable_backup_import` | `false` | **No** | Triggers a one-time import job during deployment. Not applicable to SearXNG. |
| `backup_source` | `"gcs"` | Yes | Backup source type. Not applicable to SearXNG. |
| `backup_format` | `"sql"` | Yes | Backup file format. Not applicable to SearXNG. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

SearXNG has no database, no disk of its own, no shared disk and no bucket, so the foundation
creates no backup job (neither `db-export` nor `files-export`): `backup_schedule` and
`backup_retention_days` have nothing to act on, and the backups bucket `gcs-$SERVICE-backups` stays
empty. `enable_backup_import = true` is refused at plan time, because there is nothing to restore
into.

#### Step 1 — Configure

```hcl
enable_backup_import = true
```

#### Step 2 — Apply

The plan fails with the message `enable_backup_import = true, but this site has no database, no disk
of its own, no shared disk and no bucket of its own: there is nothing to restore into`. Nothing
changes. *Read from the foundation's code (`App_GKE/validation.tf`, rule 6); not run on SearXNG.*

#### Step 3 — Verify

```bash
kubectl get cronjobs -n "$NS"                     # no …-db-export, no …-files-export
gcloud storage ls "gs://gcs-$SERVICE-backups/"
```

There is nothing of SearXNG's to restore. What makes a SearXNG deployment reproducible is its
configuration — the form values, `environment_variables`, and the `SEARXNG_SECRET` secret, which
you can read back with `gcloud secrets versions access latest --secret="secret-$SERVICE-searxng-key"`.

#### Watch out for

- Search history and preferences live in users' browsers (cookies), not on the server.

#### Revert

Set `enable_backup_import = false` if you changed it.

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** see why custom SQL scripts are refused on SearXNG, which has no SQL database.

**You will:** submit the settings and read the plan-time guard.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket. Not applicable to SearXNG (no database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket for SQL scripts. Not applicable to SearXNG. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix for SQL scripts in the GCS bucket. Not applicable to SearXNG. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root database user. Not applicable to SearXNG. |

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "any-bucket"
custom_sql_scripts_path   = "sql"
```

#### Step 2 — Apply

The plan fails with `enable_custom_sql_scripts = true requires database_type to be set to a valid
database engine (not "NONE")`. Nothing changes.

#### Step 3 — Verify

`kubectl get jobs -n "$NS"` shows no `custom-sql-scripts` Job.

#### Watch out for

- Nothing to revert.

#### Revert

`enable_custom_sql_scripts = false`.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** read back the Gateway API load balancer SearXNG is published through by default, its
> `nip.io` certificate and health check, and serve it on your own domain.

**You will:** inspect the Gateway, route, certificate and health check the baseline created · add a
domain of your own · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load
Balancer and a global static IP — already part of the baseline · **Prerequisites / external
setup:** a domain and the ability to create a DNS `A` record, if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods for VPC firewall rule targeting. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress for custom domain routing. Required for custom SSL termination. |
| `application_domains` | `[]` | **No** | Custom domain names for the application Ingress. Only used when enable_custom_domain is true. (e.g., ['search.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisions a global static external IP for the load balancer. Recommended for stable DNS mapping. |
| `static_ip_name` | `""` | **No** | Name for the static IP address resource. Leave empty to auto-generate. |

The baseline already has `enable_custom_domain = true`, `application_domains = []` and
`reserve_static_ip = true`, which give a Gateway on a reserved global IP with a certificate for
`<a-b-c-d>.nip.io`.

#### Step 1 — Configure

Read the baseline first (Step 3). Then, to use your own domain:

```hcl
application_domains = ["search.example.com"]
```

After the apply, create an `A` record for it pointing at the Gateway IP.

#### Step 2 — Apply

**Update**. A certificate for your domain is added to the certificate map. ~5 minutes, then up to an
hour for the certificate once DNS points at the Gateway.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # nip.io ACTIVE; your domain PROVISIONING -> ACTIVE
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /healthz
kubectl get svc "$SERVICE" -n "$NS"                            # ClusterIP, no external IP
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'
curl -s -o /dev/null -w "%{http_code}\n" "https://search.example.com/healthz"   # once ACTIVE
```

Expected: the Gateway objects, a nip.io certificate `ACTIVE`, a health check on `/healthz`, a
`ClusterIP` Service, and — once DNS and the certificate are ready — 200 on your domain. The Gateway
path, nip.io certificate and custom domain are verified on App_GKE; the default Gateway on
SearXNG was not separately measured.

#### Explore further

- **Turning the Gateway off (not update-safe):** `enable_custom_domain = false` deletes the Gateway
  and certificate and makes the Service a regional L4 `LoadBalancer` on `$SERVICE-lb-ip`, serving
  plain HTTP on port 8080's Service port. You lose HTTPS, IAP (Lab 20) and Cloud Armor (Lab 21).
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway —
  new IP, new `nip.io` host, new certificate.

#### Watch out for

- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no
  certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the
  Gateway IP.
- `network_tags` is described as targeting firewall rules; changing it has no visible effect on the
  pod or the nodes.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Remove any DNS record you created.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** require a Google sign-in, limited to named users or groups, before anyone reaches
> SearXNG.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request
redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup
required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation
is deprecated); the Gateway, which the baseline already has; `enable_cdn = false`. You can read this
lab without the external setup — Step 2's plan-time guard fires without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy to require Google identity authentication before accessing SearXNG. Recommended for internal deployments. |
| `iap_authorized_users` | `[]` | Yes | IAP User Allowlist. Grants access to users via IAP. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | IAP Group Allowlist. Grants access to groups via IAP. (e.g., ['group:devs@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP backend service. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. Required when enable_iap is true. |
| `iap_support_email` | `""` | Yes | Support email address displayed on the OAuth consent screen. Required when enable_iap is true. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

#### Step 1 — External setup (Console)

1. **APIs & Services → OAuth consent screen**: configure it (type *Internal* if your project is in
   an organisation, else *External*), with your support email.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web
   application**. Create it, then edit it and add the authorised redirect URI
   `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (substituting the new
   client ID).
3. Copy the client ID and secret.

#### Step 2 — Configure

```hcl
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Try it first **without** the client ID/secret: the plan fails with *"When enable_iap is true, both
iap_oauth_client_id and iap_oauth_client_secret must be provided."* Then fill them in and
**Update**. ~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "${URL}/search?q=test&format=json"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `$URL` in a browser signed in as an authorised user: after sign-in you see the SearXNG search
page. IAP on the Gateway is verified on App_GKE; not re-run on SearXNG.

#### Explore further

- Try `enable_cdn = true` with IAP on: the plan fails — *"Cloud CDN and IAP cannot be enabled
  together."*

#### Watch out for

- **IAP blocks API callers** that cannot sign in — an n8n workflow calling the JSON API through the
  public URL gets the sign-in redirect. Point in-cluster callers at the Service's cluster address
  (`http://$SERVICE.$NS.svc.cluster.local:8080`), which does not pass through IAP.
- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps
  in the same project to the same people.

#### Revert

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend for WAF and DDoS protection. |
| `admin_ip_ranges` | `[]` | Yes | Admin CIDR ranges permitted for privileged access. (e.g., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the GKE Ingress backend. Only applies when enable_custom_domain is true. |

#### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). The SearXNG baseline already has the Gateway. If you turned it off (Lab 19), it is created now with a `nip.io` certificate, and the regional LB IP is released. ~10 minutes, plus certificate time.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/search?q=test&format=json"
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

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthz"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- The WAF reads search queries like any other request: a legitimate search containing SQL- or script-like text can be refused with 403. Check the policy's logs before loosening a rule.
- Cloud Armor, the rate-based ban and the out-of-band CDN switch are verified on App_GKE; not re-run on SearXNG.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. A remaining external L4 IP on the Service (Lab 19 *Explore further*) is not protected.
- A CDN setting you add out-of-band is managed by GKE's Gateway controller, which may reset it when it reconciles the backend — re-check `enableCDN` after later updates.

#### Revert

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

The policy is detached and deleted; the Gateway stays, because `enable_custom_domain = true` keeps it.

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** Turn on detailed Cloud Audit Logs for the project, and understand how the module builds — or honestly declines to build — a VPC Service Controls perimeter.

**You will:** enable data-access audit logs and read them back · request a VPC-SC perimeter in dry-run and read the module's own report of whether it was created.
**Time:** 15 min · **Cost:** increased Cloud Logging volume · **Prerequisites / external setup:** **[External setup required for VPC-SC]** the project must belong to an **organisation**, the deployer needs Access Context Manager admin at organisation scope, `admin_ip_ranges` must be non-empty, and a folder-nested project needs `organization_id`. In a RAD-managed project the VPC-SC fields are hidden. Audit logging needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enforces VPC Service Controls perimeter enforcement for this deployment. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. Auto-discovered when empty. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC policy. Auto-discovered when empty. |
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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"     # a pod start reads SEARXNG_SECRET through the sync; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

If you also requested VPC-SC, the apply log contains a warning when the perimeter is skipped, and the platform's outputs report `vpc_sc_enabled = false` with no perimeter name — the module states what happened rather than what you asked for. Where it is created: `gcloud access-context-manager perimeters list --policy=<policy-id>` and dry-run violations under `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

Audit logging and the VPC-SC skip path are verified on App_GKE.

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


1. **Inspect the workload** — controller, pods, autoscaler and disruption budget:

   ```bash
   kubectl get deploy,pods,hpa,pdb -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory
   ```

2. **Scale** by changing `max_instance_count` and clicking **Update**; the floor stays at one pod
   (Lab 4). A manual `kubectl scale` is overridden by the HPA.

3. **Update SearXNG** by changing `application_version` via **Update**; a new image builds and the
   pods roll (`RollingUpdate`, no gap). Then repeat the JSON check from Task 2. If the version stays the same,
   a rebuild may need `kubectl rollout restart "$WL" -n "$NS"` to reach the pods (Lab 3).

4. **Restart pods** to pick up a rotated secret or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Inspect secrets and storage:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Mind the outbound reputation.** Every search leaves through the project's Cloud NAT. If an
   upstream engine starts refusing SearXNG, it shows as fewer results, not as an error in the pod's
   health.

---

## Task 4 — Observe: Logging & Monitoring [Manual]


1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # SearXNG's log, incl. upstream engine errors
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="searxng"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards** and the GKE
   dashboard the module created (titled `GKE Application …`, see Lab 3), and review **Alerting →
   Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10).

3. **Load-balancer view** — **Network services → Load balancing** shows request rate, latency and
   backend health for the Gateway, and Cloud Armor decisions appear in the load balancer's request
   logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Troubleshoot & debug [Manual]


Durable techniques, plus the failure modes most likely on this module.

- **`format=json` returns 403 while the HTML page works:** the pod is running the stock SearXNG
  image. Check `container_image_source` is `custom` and that `/etc/searxng/settings.rad.yml` exists
  in the pod (Lab 4). This was the defect fixed in an earlier test.
- **Searches return no results:** SearXNG is up but cannot reach the engines. Check egress — the
  NetworkPolicy (Lab 6) and Cloud NAT — and read the pod log for per-engine errors.
- **Pod not Ready / CrashLoopBackOff:**

  ```bash
  kubectl describe pod -n "$NS" <pod>
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  A log line `FATAL: the limiter is enabled but REDIS_URL is unset` means the limiter is on without
  Redis (Lab 15). `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory.
- **Redis configured but SearXNG cannot connect:** with `redis_auth` set and no `redis_host`, the
  password-bearing URL points at `127.0.0.1`, where nothing listens (Lab 15).
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for
  the certificate. If it persists, test `/healthz` at the pod — the Gateway needs a literal 200.
  `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP
  response through the LB.
- **A setting "applied" but nothing changed:** `min_instance_count`, `application_display_name`,
  `application_description`, `health_check_config`, `startup_probe_config` and
  `binauthz_evaluation_mode` do not reach the deployment on this module; `service_annotations` and
  `service_labels` are create-time only.
- **Image build failed:** review **Cloud Build → History**; the workload keeps its previous image.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]


On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload and namespace, the `SEARXNG_SECRET` secret, the backups bucket, the Gateway, certificate and static IP, any Cloud Armor policy, and monitoring objects. Resources owned by **Services_GCP** (the VPC, GKE cluster, NFS server, registry) are managed separately and are not removed here. SearXNG holds no user data, so there is nothing to back up first.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Job `lab-search-manual` | Removed with the namespace |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; destroy key versions in **Security → Key Management** if required |
| Lab 19 | DNS `A` records for your own domain | Delete them at your DNS provider |
| Lab 20 | OAuth client and consent screen | **APIs & Services → Credentials** |
| Lab 12 | Binary Authorization attestor, note and signing key; project policy | Shared with other apps — leave unless the project is yours alone |

After deletion, confirm:

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

A static IP can take 20–30 minutes to be released after its load balancer is deleted; if a delete fails on an address still in use, wait and retry.

---

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. |
| `module_documentation` | see `variables.tf` | **No** | The URL to the module documentation. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Specify the module services. |
| `credit_cost` | `40` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `container_image` | `""` | Yes | Container image URI. Leave blank to use the default SearXNG image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/searxng:latest') |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile/Context for custom builds. Not referenced — setting this variable has no effect on deployment in this application module. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `resource_creator_identity` | see `variables.tf` | Yes | Creator SA email used for IAM bindings. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target cluster. Not referenced — setting this variable has no effect on deployment in this application module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Binary Authorization enforcement mode. Not referenced — setting this variable has no effect on deployment in this application module. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | Path to the directory containing scripts. Defaults to the module's built-in scripts directory when blank. Not referenced — setting this variable has no effect on deployment in this application module. |
| `ingress_settings` | `"all"` | Yes | Ingress settings. Not referenced in GKE — setting this variable has no effect on deployment in this application module. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | VPC egress setting. Not referenced in GKE — setting this variable has no effect on deployment in this application module. |
| `display_name` | `"SearXNG Search"` | Yes | Human-readable name for the SearXNG deployment. Not referenced — setting this variable has no effect on deployment in this application module. |
| `description` | see `variables.tf` | Yes | Brief description of the SearXNG deployment. |
| `network_name` | `""` | Yes | Name of the VPC network to use. Leave empty to auto-discover. Not referenced — setting this variable has no effect on deployment in this application module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR for the inline GKE subnet when a VPC exists but no GKE cluster is present. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pods` | `""` | Yes | Maximum pods allowed in the namespace. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_services` | `""` | Yes | Maximum Kubernetes Services allowed in the namespace. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pvcs` | `""` | Yes | Maximum PVCs allowed in the namespace. Not referenced — setting this variable has no effect on deployment in this application module. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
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
| Lab 3 — Application Identity | See which identity fields reach the deployment, pin `application_version` to a SearXNG release, and learn which name must never change |
| Lab 4 — Runtime & Scaling | Raise the autoscaling ceiling, see why the floor stays at one pod, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend & Cluster | Lock the namespace down with a NetworkPolicy, prove SearXNG still reaches the search engines and serves through the Gateway, and tune shutdown and rollout timing |
| Lab 7 — StatefulSet / PVC | Convert the Deployment to a StatefulSet with a per-pod disk, and see why a stateless app gains nothing from it |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | Read the disruption budget a one-pod floor produces, and add zone-spread constraints |
| Lab 10 — Observability | Tune the `/healthz` probes that also drive the Gateway health check, add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob that queries the JSON API, and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share, prove files survive a restart, and see why SearXNG never writes there |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root SearXNG user, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Connect SearXNG to Redis, read the endpoint the entrypoint writes into its settings, and switch on the bot-detection limiter |
| Lab 16 — Database Backend | Understand SearXNG's "no database" configuration and the plan-time guards that keep it consistent |
| Lab 17 — Backup & Maintenance | See why the database backup has nothing to back up here, and what there is to keep instead |
| Lab 18 — Custom SQL Scripts | See why custom SQL scripts are refused on SearXNG, which has no SQL database |
| Lab 19 — Access & Networking | Read back the Gateway load balancer SearXNG is published through by default, its `nip.io` certificate and health check, and add your own domain |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of SearXNG with IAP, and see what it does to API callers |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
