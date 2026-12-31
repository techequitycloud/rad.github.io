---
title: "Homepage on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Homepage on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Homepage on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Homepage_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–45 minutes, most of it waiting for the first
deploy and the Gateway certificate; each feature lab 10–40 minutes; every lab end to end about
7 hours.

Homepage is a self-hosted application dashboard: a single landing page of links, bookmarks and
live status widgets for your other services, configured entirely through YAML files. The
**Homepage on GKE Autopilot** module runs the upstream image `ghcr.io/gethomepage/homepage`
(default tag `latest`) **as published — there is no build**: Cloud Build copies the image into
the shared Artifact Registry and the module runs it as a Kubernetes **Deployment** on the shared
GKE Autopilot cluster, serving HTTP on port 3000. There is **no database, no Redis and no
secret**. Homepage's whole state is the directory `/app/config` (`settings.yaml`,
`services.yaml`, `bookmarks.yaml`, `widgets.yaml`, `docker.yaml` and its logs), which the module
mounts from a Cloud Storage bucket, `gcs-<service>-storage`, through the GCS Fuse CSI driver
(a sidecar in the pod), owned by uid/gid 1000. On every boot the image's own entrypoint seeds any
missing file from its bundled defaults, so a fresh deployment shows Homepage's default dashboard
at once. It is published through a Gateway with a Google-managed certificate on a
`<a-b-c-d>.nip.io` hostname. It is a thin wrapper: the Homepage-specific pieces (the image, port,
the `/app/config` mount, `PUID`/`PGID = 1000` and `HOMEPAGE_ALLOWED_HOSTS`) come from the shared
Homepage application configuration, and everything else — networking, storage, jobs, security
and monitoring — comes from the App_GKE foundation.

> **Homepage has no login.** Anyone who can reach the URL sees the dashboard and every link and
> widget on it. Treat the default deployment as a demo, and do not list internal services on it
> until access is restricted (Lab 20 puts a Google sign-in in front of it).

This lab is about operating the **GKE module and the Google Cloud platform**, not about designing
dashboards. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including a
  configuration change made straight in the bucket. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Several groups (Redis, database, backup, custom
  SQL) have nothing to act on because Homepage has no cache or database; their labs explain why.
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
| Task 1 | 1 | Deploy Homepage with defaults, open the dashboard over HTTPS, change it by editing a YAML file in its bucket, and find every resource it created | 30–45 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see, restrict the hostnames Homepage answers API calls for, and pin a version of the prebuilt image | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Run more replicas with the HPA, learn which runtime settings take effect only at creation, and see where the prebuilt image comes from | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Tune affinity, grace period and rollout timeout, and lock the namespace down with a NetworkPolicy without breaking the dashboard | 25 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Move `/app/config` from the bucket to a per-pod persistent disk and **prove** persistence with a write–restart–read | 35 min | Yes (a disk per pod) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Switch on the namespace ResourceQuota and read the fixed limits it gets on this module | 10 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Keep Homepage available during node upgrades with two replicas and a PodDisruptionBudget | 15 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune Homepage's `/api/healthcheck` probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled health-check CronJob and a sibling service the dashboard can link to | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share at a new path, prove files survive a restart, and see why Homepage's own config stays on its bucket | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Add a bucket and a second GCS Fuse mount without losing the `/app/config` mount, and encrypt the buckets with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See why the Redis group does nothing on Homepage | 5 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand Homepage's "no database" configuration, and why the usual plan-time guards do not protect it on this module | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See how the files backup copies Homepage's configuration bucket, and keep a copy of your own | 15 min | No | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See why custom SQL scripts do not apply to Homepage, which has no database | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway Homepage is published through by default, move it to your own domain, and control its static IP | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require a Google sign-in, limited to named users or groups, before anyone reaches the dashboard | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Homepage from the RAD platform, open its dashboard over HTTPS, and locate every resource
  it provisions in the cluster and the project.
- Explain where Homepage keeps its configuration, and change it without redeploying.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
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
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Cloud
  Storage and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="homepage"           # application_name (Group 3) — change if you chose another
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
export WL="deploy/$SERVICE"                # Homepage runs as a Deployment by default
export BUCKET="gcs-$SERVICE-storage"       # Homepage's configuration bucket
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Run the derived-name block again after Task 1, once the namespace exists. Two more variables come
from the running deployment and are set in Task 1: `HOST` (the public HTTPS hostname) and `URL`.
The app container is named after `application_name`, so `-c "$APP"` selects it.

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

What the defaults give you: a **Deployment** with an HPA from one to three pods
(`min_instance_count = 1`, `max_instance_count = 3` — safe, because Homepage holds no
single-writer state), each pod running Homepage at `1000m` CPU / `512Mi` memory (Autopilot raises
the memory to 1 GiB, see Lab 4) plus the GCS Fuse sidecar; no database, no Cloud SQL proxy, no
NFS and no Redis; a PodDisruptionBudget (because more than one replica is allowed); a Gateway
with a reserved global IP, a Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS
hostname (`enable_custom_domain = true`); and two buckets — `gcs-<service>-storage`, mounted at
`/app/config`, and `gcs-<service>-backups`, into which the scheduled files backup copies the
first (Lab 17).

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Homepage (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then copies
   `ghcr.io/gethomepage/homepage:latest` into the shared Artifact Registry (a Cloud Build
   `crane copy`, no compile), creates the buckets, the namespace, the Deployment with the bucket
   mounted at `/app/config`, and the Gateway. There is no database and no initialization job.
   *A first-deploy duration was not recorded in the reference run.*

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources are
   > registered. The platform's create pipeline runs a second, Kubernetes-aware apply
   > automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE`, `PREFIX` and `BUCKET` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a Deployment `$SERVICE` with one pod `2/2`, an HPA `1–3`, a PDB, no Jobs, the CronJob
   `$SERVICE-files-export` (the files backup, Lab 17; read from the code), and a Gateway
   `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Homepage Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer` (*observed in the reference
   run*), so nothing reaches the pods around Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/api/healthcheck` is the path of the liveness and readiness probes and of the
   Gateway health check, which needs a literal `200`:

   ```bash
   curl -s -w "\n%{http_code}\n" "${URL}/api/healthcheck"                       # 200
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "${URL}/"          # 200 and the dashboard page
   ```

   *`https://<a-b-c-d>.nip.io/` → 200 and both probes on `/api/healthcheck` were observed on this
   module on 2026-11-18.*

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, then
   > `curl -s http://localhost:8080/api/healthcheck`.

2. Open `$URL` in a browser. **There is no setup wizard and no sign-in**: Homepage renders its
   default dashboard straight from the files its entrypoint seeded into `/app/config`.

3. See where the configuration actually lives — in the bucket, not in the pod:

   ```bash
   gcloud storage ls "gs://$BUCKET/"
   gcloud storage cat "gs://$BUCKET/settings.yaml"
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -l /app/config        # the same files, owned by 1000
   ```

4. Change the dashboard without redeploying. Download `services.yaml`, add a group, and upload
   it back:

   ```bash
   gcloud storage cp "gs://$BUCKET/services.yaml" ./services.yaml
   cat >> ./services.yaml <<'EOF'
   - Lab:
       - Google Cloud Console:
           href: https://console.cloud.google.com/
           description: Added from the lab
   EOF
   gcloud storage cp ./services.yaml "gs://$BUCKET/services.yaml"
   ```

   Reload the page: a **Lab** group with the new link appears. Homepage reads its YAML on each
   request, but the mount caches file metadata for 60 seconds (`stat-cache-ttl=60s`), so allow up
   to a minute. Every replica mounts the same bucket, so all pods see the change. *Product and
   mount behaviour from the code; not exercised in the reference run.*

5. Check what the module injected (read from the pod spec, so nothing runs in the container):

   ```bash
   kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' \
     | grep -E "^(HOMEPAGE_ALLOWED_HOSTS|PUID|PGID|DOMAIN|DB_HOST|DB_NAME|DB_PORT)="
   ```

   Expect `HOMEPAGE_ALLOWED_HOSTS=*`, `PUID=1000`, `PGID=1000` and `DOMAIN=<a-b-c-d>.nip.io`. The
   foundation also injects `DB_NAME`, `DB_PORT=0` and an empty `DB_HOST` even though there is no
   database; Homepage ignores them (known, without effect here).

6. **See what the baseline provisioned:**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.initContainers[*]}{.name}{"\n"}{end}{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # the Fuse sidecar and Homepage; no cloud-sql-proxy
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # .../shared-repo-.../homepage:latest
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Expect the two buckets listed above and an image reference in the shared registry, not
   `ghcr.io`. *The mirrored image and `imagePullPolicy: Always` were observed in the reference
   run.*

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `App_GKE Application - GKE Dashboard (…)`. Google sends a verification email to new notification addresses. *Verified on `App_GKE`, Group 2; not re-run on Homepage.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) to see request and CPU panels move.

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

> **Objective:** Change what operators see about the application without disturbing any resource name, restrict the hostnames Homepage serves API data for, and pin the prebuilt image.

**You will:** set a display name · restrict `homepage_allowed_hosts` to the Gateway host and see what breaks when it does not match · pin `application_version` and see the new tag mirrored.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"homepage"` | **No** | Application name used in resource naming. Must start with a letter and contain only lowercase letters, numbers, and hyphens (1-20 characters). (e.g., "homepage") |
| `application_version` | `"latest"` | Yes | Homepage Docker image version tag. Use 'latest' for the most recent stable release, or pin to a specific version for reproducible deployments. (e.g., 'latest', '6.5.5') |
| `homepage_allowed_hosts` | `"*"` | **No** | Value for the HOMEPAGE_ALLOWED_HOSTS env var — a comma-separated (no spaces) allowlist of hostnames Homepage will accept on the Host header for its /api/* widget-data calls (required since v1.0; an unset/mismatched value 400s every API-backed widget while the page shell still loads). Homepage has no authentication of its own, so this check is not the app's real access-control boundary — deploy behind IAP/VPN/a reverse proxy regardless. Defaults to '*' (upstream's own documented escape hatch) since exact hostname prediction is unreliable on this catalog; tighten to the real hostname(s) once known, e.g. the reserved static IP's .nip.io hostname or a custom domain. |
| `description` | see `variables.tf` | Yes | Brief description of the Homepage deployment's purpose. Populates the GKE workload description and platform documentation. (e.g., 'Homepage for AI applications') |
| `application_display_name` | `"Homepage"` | Yes | Human-readable application name for display purposes. (e.g., "Homepage") |

**What each field does on this module.**

- `application_name` names everything (namespace, Deployment, buckets, image path). It is not
  update-safe: changing it on a running deployment creates a new, empty Homepage beside the old
  one. Leave it.
- `application_display_name` reaches the monitoring dashboard title.
- `description` is passed to the Homepage application configuration as its description; on GKE
  nothing in the cluster displays it — it is catalogue and form text.
- `homepage_allowed_hosts` becomes the `HOMEPAGE_ALLOWED_HOSTS` env var. Homepage checks the
  request's `Host` header against it for its `/api/*` widget-data calls; `*` (the default)
  accepts any host.
- `application_version` is the tag of `ghcr.io/gethomepage/homepage` that is **mirrored** (not
  built) into the shared registry.

#### Step 1 — Configure

```hcl
application_display_name = "Homepage (lab)"     # shows up in the dashboard title
homepage_allowed_hosts   = "<a-b-c-d>.nip.io"   # your $HOST; comma-separated, no spaces
```

#### Step 2 — Apply

**Update**. The dashboard title is updated and the pod template's env changes, so the Deployment
rolls (RollingUpdate: a new pod becomes Ready before the old one stops). ~5 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Homepage (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' | grep HOMEPAGE_ALLOWED_HOSTS
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                    # 200: the page shell
```

Then browse to `$URL` — widgets load. Through a port-forward (`localhost:8080`) the page shell
still loads, but any API-backed widget fails, because `localhost` is not in the list. *The
dashboard title change is verified on `App_GKE`,
Group 3; the allowlist value reaching the pod was read back on this module in the reference run
(as `*`); the widget behaviour is Homepage product behaviour, not tested here.*

#### Explore further

- **Version pin:** set `application_version` to an exact tag listed on the project's GitHub
  releases page. The new tag is copied with `crane copy` (watch **Cloud Build → History**), then
  confirm `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`.
  The configuration in the bucket is untouched by an image change. *Not exercised on Homepage.*

#### Watch out for

- Keep `homepage_allowed_hosts` in step with **every** hostname you browse to: the `nip.io` host,
  your own domain (Lab 19), and a new host after a static-IP rename. A stale list leaves the page
  loading while every widget silently fails.
- `homepage_allowed_hosts` is not update-safe on this module's form, so it raises a warning; the
  change only rolls the pods.

#### Revert

```hcl
application_display_name = "Homepage"
homepage_allowed_hosts   = "*"
application_version      = "latest"     # only if you pinned it
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many Homepage pods run and how big they are, and learn which runtime settings are applied only when the workload is created.

**You will:** raise the HPA floor and see a second pod share the same configuration · lengthen the load-balancer timeout · change the size of the pod and see it replaced · read where the prebuilt image comes from.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created without deploying the actual GKE workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. VPA automatically optimizes resource requests. (e.g., false) |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas to keep running at all times. Homepage's config is read live from disk on each request and its first-boot config self-seed is idempotent, so 0 is safe if the platform supports scale-to-zero for GKE workloads; otherwise 1 keeps a warm pod. Must be less than or equal to max_instance_count. (e.g., 1) |
| `max_instance_count` | `3` | Yes | Maximum number of pod replicas allowed to run concurrently. Homepage has no single-writer state, so multiple replicas are safe (sticky sessions are recommended by upstream to avoid unnecessary widget re-renders, not for correctness). (e.g., 1, 3) |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). Maximum time a request can take. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod. Homepage does not use Cloud SQL — this should remain false unless you are running a custom sidecar alongside Homepage. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the Homepage container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `container_image_source` | `"prebuilt"` | **No** | Determines how the container image is sourced. Use 'prebuilt' to deploy the official ghcr.io/gethomepage/homepage image directly, or 'custom' to build the image from source. Defaults to 'prebuilt' — Homepage ships a genuinely prebuilt image with no build-time customization needed. |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave blank to use the default Homepage image (ghcr.io/gethomepage/homepage). |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Cloud SQL Auth Proxy image tag. Not applicable — Homepage has no Cloud SQL database. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to the Homepage container. Homepage is a lightweight Next.js standalone server; 1 vCPU is ample. (e.g., '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Memory limit allocated to the Homepage container. Homepage is lightweight; 512Mi is plenty for typical dashboards. (e.g., '512Mi', '1Gi') |

**How sizing reaches the pod on this module.** `cpu_limit` and `memory_limit` (defaults `1000m`
/ `512Mi`) are passed to the Homepage application configuration, which hands them to the
foundation as the container's resources. `container_resources` is not on this module's form and
is not forwarded, so use `cpu_limit` / `memory_limit`. Autopilot enforces a minimum memory per
vCPU: the reference run's pod ran with requests = limits = **1 vCPU / 1 GiB**, not 512 MiB.
`container_port` is fixed at 3000 by the application configuration (the form field is hidden and
not forwarded), and `enable_cloudsql_volume` / `cloud_sql_proxy_version` have nothing to act on.

#### Step 1 — Configure

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout on the Gateway
cpu_limit          = "2000m"    # the pod is replaced with this size (see Verify)
memory_limit       = "2Gi"
```

#### Step 2 — Apply

**Update**. The HPA is updated in place and scales the Deployment to 2 pods within a minute or two;
the pods are replaced with the new size. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Expected: two pods, both serving the **same** dashboard, because both mount the same bucket. The
resource columns show the sizes you set (`2` CPU / `2Gi`; Autopilot can round a size up to one it
allows): the pods are replaced with the new size. *The new size is read from the code
(`App_GKE/container_sizes.tf`); the rest is verified on `App_GKE`, Group 4; not re-run on Homepage.*

#### Explore further

- **The image path:** `container_image_source = "prebuilt"` with `container_image` empty uses the
  application configuration's `ghcr.io/gethomepage/homepage`. Setting `container_image` to
  another Homepage image overrides it; it is mirrored the same way. `custom` would need a
  Dockerfile, which this module does not ship. *Code only.*
- `enable_vertical_pod_autoscaling = true` with `min_instance_count = 2` fails the plan — the VPA
  replaces the HPA, which would silently ignore the floor.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only**
  on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**, and memory is rounded up to Autopilot's per-vCPU minimum.

#### Revert

```hcl
min_instance_count = 1
max_instance_count = 3
timeout_seconds    = 300
cpu_limit          = "1000m"
memory_limit       = "512Mi"
```

The HPA scales back to one pod.

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · see how Homepage can use such a variable in its YAML.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Static environment variables for the Homepage container as key-value pairs. (e.g., &#123; NODE_ENV = "production" }) |
| `secret_environment_variables` | `{}` | Yes | Environment variables from Secret Manager. Map environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created or updated before proceeding with dependent operations. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. (e.g., '2592000s' for 30 days) |

Homepage itself has **no secrets** — the baseline has no SecretSync at all (*observed in the
reference run*). This lab adds the first one.

#### Step 1 — Configure

Create the secret first (a reference to a missing secret fails the deployment). Pin the replica
to your region — RAD-managed projects refuse globally replicated secrets:

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Then in **Update**:

```hcl
environment_variables = {
  LAB_GROUP     = "5"                                     # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/healthcheck"    # placeholder replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"                     # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Step 2 — Apply

**Update**. A SecretSync and the Kubernetes Secrets are created and the pods roll. ~5 minutes.

#### Step 3 — Verify

```bash
# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/healthcheck
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

A pod that is `Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from
starting. Homepage ignores the `LAB_*` variables; they only demonstrate delivery. Homepage can read
`HOMEPAGE_VAR_*` environment variables into its YAML through `{{HOMEPAGE_VAR_…}}` placeholders,
which is how you would pass a widget's API key without writing it into the bucket — *Homepage
product behaviour, not tested here*. *Delivery verified on `App_GKE`, Group 5; not re-run on Homepage.*

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**; the **running** process keeps the old value until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Change `secret_rotation_period` to `"604800s"` and read `gcloud secrets describe lab-gke-api-key --project="$PROJECT" --format="yaml(rotation)"` — it schedules notifications only.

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

> **Objective:** Tune how Homepage's Service and rollout behave, and isolate the namespace with a NetworkPolicy while keeping the Gateway path working.

**You will:** switch session affinity · set the grace period and rollout timeout · enable network segmentation and prove the dashboard still serves.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** service mesh requires Cloud Service Mesh on the cluster and is not available in RAD-managed projects; the `prereq_*` CIDRs only apply to an inline cluster (not this lab's foundation path).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. Homepage is a browser-facing dashboard, so 'LoadBalancer' (external access) is the default; use 'ClusterIP' only if you intend to reach it exclusively via kubectl port-forward or an internal-only path. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Homepage has no SQLite/POSIX-locking storage need, so 'Deployment' (stateless, backed by the GCS FUSE config volume) is the default; use 'StatefulSet' only alongside stateful_pvc_enabled = true. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating. Increase to allow Homepage to flush in-flight writes. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation. (e.g., false) |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment. Leave empty to auto-generate from application_name and tenant_id. (e.g., 'homepage-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. (e.g., 'None' or 'ClientIP') |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target GKE cluster. (e.g., 'primary') Not shown in the form: this setting has no effect; the platform finds the cluster by itself. |
| `prereq_subnet_cidr_override` | `""` | **No** | Override for the inline VPC primary subnet CIDR. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Override for the inline GKE pod secondary range CIDR. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Override for the inline GKE service secondary range CIDR. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
session_affinity                 = "ClientIP"   # upstream suggests sticky sessions to avoid widget re-renders
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Step 2 — Apply

**Update**. The Service is updated in place, a NetworkPolicy is created, and the pod template
change triggers a rolling update. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.type}{" "}{.spec.sessionAffinity}{"\n"}'      # ClusterIP ClientIP
kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 RollingUpdate

# The policy did not cut off the Gateway
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/healthcheck"     # 200
```

The NetworkPolicy allows the load balancer and health-check ranges, DNS, HTTPS to Google APIs
(which the GCS Fuse sidecar needs to reach the bucket), the Cloud SQL private IP and the Redis
host. *Verified on `Odoo_GKE`, Group 6; not
re-run on Homepage.*

#### Explore further

- Homepage **widgets call the services you list** (from the pod, server-side). With segmentation
  on, a widget pointing at a host on a port other than 443 — or at another namespace — is
  blocked. Add a widget for such a service and watch it fail; that is the policy working.
- `service_type = "ClusterIP"` changes nothing visible while the Gateway is on (the Service is
  already `ClusterIP`).

#### Watch out for

- Enable segmentation only after mapping the services your widgets query.
- `extra_service_ports` and `enable_multi_cluster_service` are not on this module's form and are
  not forwarded.
- `deployment_strategy = "Recreate"` would add a short outage on every update; Homepage needs no
  single-writer protection, so the inferred `RollingUpdate` is right.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
session_affinity                 = "None"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Move Homepage's `/app/config` from the Cloud Storage bucket onto a per-pod persistent disk, and prove the data survives a pod replacement.

**You will:** turn on the PVC (which turns the bucket mount off) · see the entrypoint re-seed a fresh config onto the disk · write a marker, delete the pod, and read it back.
**Time:** 35 min · **Cost:** one persistent disk per replica (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `false` | **No** | Enable a block Persistent Volume Claim for the StatefulSet. Homepage's entire state is a handful of small YAML config files (no SQLite, no POSIX file-locking needs), so the default GCS FUSE volume (enable_gcs_storage_volume, gated off automatically when this is true) is sufficient and simpler. Set to true only if you specifically want block-storage semantics for the config directory. When true without explicit workload_type, automatically resolves to 'StatefulSet'. (e.g., false) |
| `stateful_pvc_size` | `"5Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet (only relevant when stateful_pvc_enabled = true). Homepage's YAML config plus logs is tiny; the platform floor is used rather than over-provisioning. (e.g., '5Gi') |
| `stateful_pvc_mount_path` | `"/app/config"` | **No** | Filesystem path inside the Homepage container where the per-pod PVC is mounted (only relevant when stateful_pvc_enabled = true) — Homepage's config directory, holding settings.yaml, services.yaml, bookmarks.yaml, widgets.yaml, docker.yaml and logs. (e.g., '/app/config') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for the StatefulSet PVCs. 'standard-rwo' (Balanced PD) is the default for GKE Autopilot. Use 'premium-rwo' for higher IOPS. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. (e.g., true) |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created and deleted. 'OrderedReady' is required for safe Homepage restarts. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Use 'RollingUpdate' for zero-downtime updates. (e.g., 'RollingUpdate' or 'OnDelete') |
| `stateful_fs_group` | `3000` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Homepage runs as UID 1000/GID 2000; fsGroup 3000 (Homepage Helm chart default) ensures the PVC is group-writable. Set to 0 to leave fsGroup unset. (e.g., 3000) |

**How this module wires the PVC.** `stateful_pvc_enabled = true` makes the workload a
StatefulSet (with `workload_type` left `null`) and mounts the disk at `stateful_pvc_mount_path`,
default `/app/config`. To avoid two volumes on one path, the module **drops the GCS Fuse mount of
the `storage` bucket** at the same time. The bucket and its files are kept but no longer used, so
the disk starts empty and Homepage's entrypoint seeds its **default** YAML onto it: edits you made
in the bucket (Task 2) do not appear. Copy them across if you want to keep them.

#### Step 1 — Configure

```hcl
stateful_pvc_enabled       = true
stateful_pvc_size          = "5Gi"
stateful_pvc_mount_path    = "/app/config"   # Homepage's config directory — leave it
stateful_pvc_storage_class = "rad-hdd-rwo"      # HDD: keeps the small SSD_TOTAL_GB quota free
stateful_headless_service  = true
```

#### Step 2 — Apply

The form warns: `stateful_pvc_enabled` is not update-safe. The Deployment `$SERVICE` is
**destroyed** and a StatefulSet `$SERVICE` is created, so expect a short outage. ~10 minutes. Then:

```bash
export WL="sts/$SERVICE"
```

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE; pvc data-$SERVICE-0 Bound rad-hdd-rwo
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 3000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /app/config     # a block device, not a gcsfuse mount
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /app/config        # freshly seeded defaults

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /app/config/lab7-marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /app/config/lab7-marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/healthcheck"                   # 200
```

*StatefulSet conversion and the write–restart–read are verified on `App_GKE`, Group 7; not re-run on Homepage. That the bucket
mount is dropped is read from the code (`Homepage_GKE/main.tf`, `enable_gcs_storage_volume`).*

#### Explore further

- Raise `min_instance_count` to 2: a second pod `$SERVICE-1` gets its **own** disk and its own
  freshly seeded config — two different dashboards behind one Gateway. That is why the bucket
  (shared by every replica) is the better default for Homepage.

#### Watch out for

- With the PVC, each replica has separate configuration; keep `max_instance_count = 1` or go back
  to the bucket.
- `stateful_fs_group` is create-time only on a StatefulSet.
- Scaling to zero **keeps** PVCs.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a provider bug). Run **Update** again unchanged.

#### Revert

```hcl
stateful_pvc_enabled       = false
stateful_pvc_size          = "5Gi"
stateful_pvc_storage_class = "standard-rwo"
stateful_headless_service  = null
```

The StatefulSet is replaced by a Deployment with the bucket mounted again (`export WL="deploy/$SERVICE"`), and the dashboard shows the bucket's configuration once more. **PVCs are not deleted with the StatefulSet** — remove them: `kubectl delete pvc data-$SERVICE-0 -n "$NS"`.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap what the namespace may use with a ResourceQuota, and know which limits you get on this module.

**You will:** switch the quota on · read the limits it was created with · check a rollout still fits.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |

**Only the switch is on the form.** The quota sizes (`quota_cpu_requests`, `quota_memory_*`,
`quota_max_*`) are hidden on this module and **not forwarded** by `Homepage_GKE/main.tf`, so the
foundation's defaults apply: 4 CPU requests, 4 CPU limits, 4 GiB memory requests, 8 GiB memory
limits, 20 pods, 10 Services, 5 PVCs. With Homepage at 1 vCPU / 1 GiB per pod, that admits about
three pods' worth of CPU requests — enough for the default HPA ceiling of three only if nothing
else (a Job, a sibling, a surge pod) needs CPU at the same time.

#### Step 1 — Configure

```hcl
enable_resource_quota = true
```

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Hard: requests.cpu 4, limits.cpu 4, requests.memory 4Gi, limits.memory 8Gi, pods 20, services 10, persistentvolumeclaims 5
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s   # the surge pod still fits
```

*The quota object is verified on `App_GKE`,
Group 8; the values above are the foundation defaults read from the code, not measured on
Homepage.*

#### Watch out for

- At `max_instance_count` above 3 the HPA can be refused by the 4-CPU request cap
  (`kubectl get events -n "$NS" | grep -i quota` shows `exceeded quota`), and nothing on this
  form can raise it.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** Keep Homepage serving through voluntary disruptions such as Autopilot node upgrades.

**You will:** run two replicas with a PDB that allows exactly one eviction · see which PDB values block drains.
**Time:** 15 min · **Cost:** a second pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1') |
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit pod unavailability during voluntary disruptions. |

Homepage is a good fit for this: every replica mounts the same bucket, so a second pod is a true
spare. The baseline already has a PDB (because `max_instance_count = 3`), but with one running
pod it allows no voluntary eviction. Topology spread is not on this module's form and not
forwarded.

#### Step 1 — Configure

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
```

#### Step 2 — Apply

**Update**. The HPA scales to 2; the PDB is unchanged. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                                   # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
```

*Verified on `App_GKE`, Group 9; not re-run on
Homepage.*

#### Explore further

- Set `min_instance_count = 1` again and re-read the PDB: `ALLOWED DISRUPTIONS 0` — a single pod
  cannot be evicted voluntarily, so a node drain waits.
- Set `pdb_min_available = "3"` with `max_instance_count = 3`: the plan fails — a PDB requiring
  every replica would block node drains permanently.

#### Watch out for

- A PDB whose minimum equals the replica count blocks every drain and GKE upgrade. Keep a margin.

#### Revert

```hcl
min_instance_count = 1
pdb_min_available  = "1"
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a Homepage pod is started, alive and ready, and add synthetic and metric-based monitoring.

**You will:** change probe timings and see them on the live pod and the Gateway health check · create an uptime check against the default `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe. Uses / (Homepage's dedicated liveness endpoint). Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe. Homepage exposes /. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. Homepage serves an unauthenticated 200 'up' at GET /api/healthcheck once ready (baked into the image's own HEALTHCHECK directive). Example: &#123; enabled = true, type = "HTTP", path = "/api/healthcheck", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Targets /api/healthcheck — Homepage's public, unauthenticated 200 'up' endpoint. Example: &#123; enabled = true, type = "HTTP", path = "/api/healthcheck", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Which probe fields are live on this module.** Homepage's probes come from `startup_probe` and
`liveness_probe`, which the Homepage application configuration hands to the foundation.
`liveness_probe` drives the liveness **and** readiness probes, and the Gateway's
`HealthCheckPolicy` mirrors it. `startup_probe_config` and `health_check_config` are declared
and forwarded but not read, so changing them applies green and changes nothing. The defaults:

- `startup_probe` — HTTP `GET /api/healthcheck`, 10 s initial delay, 5 s timeout, every 10 s, 10
  failures allowed.
- `liveness_probe` — HTTP `GET /api/healthcheck`, 30 s initial delay, 5 s timeout, every 30 s, 3
  failures. `/api/healthcheck` is public and returns a literal 200, which the Gateway needs.

#### Step 1 — Configure

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/healthcheck"   # keep it: a literal 200, no auth
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/healthcheck"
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
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}'
# httpGet /api/healthcheck :3000, initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/healthcheck

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

*Probes on `/api/healthcheck :3000` and the Gateway health check passing were observed on Homepage
in the reference run; probe tuning, the
uptime check and the alert policy are verified on `App_GKE`, Group 10.*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the pod's probes do not change — that is the inert field, demonstrated.
- Break the liveness probe on purpose (`liveness_probe.path = "/nope"`): kubelet restarts the container every `failure_threshold × period_seconds`, and the Gateway marks the backend unhealthy. Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host — the default Gateway with `enable_custom_domain = true` qualifies. On a ClusterIP-only service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error. Check spelling.
- Keep the probe on a path that returns a literal 200 without authentication. `/api/healthcheck` is the image's own health endpoint and the one the reference run used.

#### Revert

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/healthcheck",
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off Jobs in a controlled order, a scheduled CronJob, and a sibling service that the dashboard can link to.

**You will:** add an ordered chain of init jobs (Homepage has none of its own) · add a CronJob that checks Homepage's health endpoint and run it on demand · add an `nginx` sibling and link it from `services.yaml`.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. Homepage requires no default initialization; only provide jobs for custom data loading or migration tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy alongside Homepage (e.g., for collection snapshots or maintenance tasks). |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside Homepage (e.g., sidecars, helper services). Removing an entry that has a persistent_volume deletes that disk with its data. |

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
  name     = "lab-health"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["curl -fsS http://<SERVICE>/api/healthcheck"]   # your $SERVICE; the Service listens on 80
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

#### Step 2 — Apply

**Update**. New Jobs, a CronJob, a Deployment + Service for `nginx`, and a rollout of Homepage (it
gains `NGINX_URL`). The apply waits ~45 s for `lab-base`. ~8 minutes.

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE

kubectl create job lab-health-manual --from=cronjob/"$SERVICE"-lab-health -n "$NS"
kubectl wait --for=condition=complete job/lab-health-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-health-manual                              # Homepage's healthcheck body

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' | grep NGINX_URL
```

Homepage does not read `NGINX_URL`. To show the sibling on the dashboard, add a `services.yaml`
entry whose `siteMonitor` is the in-cluster URL — the check runs from the Homepage pod, so it
can reach `http://<SERVICE>-nginx`, while the link (`href`) would need a public address the
sibling does not have. *Job ordering, the CronJob and the sibling are verified on `App_GKE`, Group 11; not re-run on Homepage. The
`siteMonitor` behaviour is Homepage product behaviour, not tested here.*

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Homepage has **no default initialization job**, so nothing needs restating.
- Jobs are re-created only when their definition changes; an unchanged apply leaves completed Jobs alone.
- With network segmentation on (Lab 6), the CronJob's call to the Service stays inside the namespace and is allowed.
- Delete manual test Jobs you create (`kubectl delete job lab-health-manual -n "$NS"`).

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
| `enable_cicd_trigger` | `false` | Yes | Enable automated Cloud Build trigger for CI/CD. (e.g., false) |
| `github_repository_url` | `""` | Yes | GitHub repository URL for automated CI/CD (e.g., 'https://github.com/username/repo'). |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT). Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | GitHub App installation ID. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Cloud Build trigger configuration for automated CI/CD pipeline. Example: &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Automated build and deployment trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **No** | Enable Google Cloud Deploy for a managed Dev → Staging → Prod promotion pipeline. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of Cloud Deploy pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` is hidden on this module and not forwarded by `Homepage_GKE/main.tf`,
so the foundation's default (`ALWAYS_ALLOW`: every image runs) applies.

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

*Verified on `App_GKE`, Group 12; not re-run on Homepage.* Binary Authorization against a **mirrored prebuilt** image (Homepage's path) has not been exercised on any module, so treat that combination as *code only*.

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster.

#### CI/CD walkthrough (read-only unless you have a repository)

Homepage has no source to build here, so a CI/CD trigger only makes sense if you maintain your own Homepage image in a repository with a Dockerfile. With a repository and token you would set:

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

> **Objective:** Mount the shared NFS share at a new path, prove files written to it survive a pod replacement, and see why Homepage's own configuration stays on its bucket.

**You will:** turn NFS on at `/srv/shared` · write, restart, read · confirm `/app/config` is still the bucket.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** a running Services_GCP NFS server.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod as a shared persistent volume. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

Homepage does not need NFS: its configuration is on the bucket, shared by every replica. This lab
shows the mechanism only. Redis is hardwired off on this module, so the NFS server is not
providing Redis here either.

#### Step 1 — Configure

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # NOT /app/config — that is the bucket mount
nfs_volume_name = "lab-nfs-vol"
```

#### Step 2 — Apply

**Update** (warning: `enable_nfs` is not update-safe). With NFS mounted the inferred strategy
becomes `Recreate`, so the pod stops before the new one starts — a short outage. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'          # Recreate
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared /app/config      # an NFS share, and the gcsfuse mount
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt          # lab13-marker
```

*Verified on `App_GKE`, Group 13; not re-run on Homepage.*

#### Watch out for

- Never set `nfs_mount_path = "/app/config"`: it would collide with the bucket mount, and NFS
  gives the configuration nothing the bucket does not.
- `job_active_deadline_seconds` is hidden on this module and not forwarded.

#### Revert

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

The strategy returns to `RollingUpdate`. The marker stays on the share until the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an extra bucket and mount it beside Homepage's configuration — keeping the `/app/config` mount — and encrypt the buckets with a customer-managed key.

**You will:** create an `assets` bucket · mount it at `/app/public/images`, beside the `storage` mount · write a file from the pod and find it in the bucket · enable CMEK.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create in addition to the Homepage storage bucket. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. The Homepage storage bucket is automatically added; use this for additional volumes. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption of container images in Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Maximum number of recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically delete untagged container images from Artifact Registry. (e.g., true)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

> **Your `gcs_volumes` entries are added to Homepage's own mount**, matched by `name`. Only an entry
> named `storage` replaces the `/app/config` mount, so do not use that name: with another path, the
> dashboard reverts to defaults and every edit is lost at the next restart; without the `uid`/`gid`
> options, Homepage cannot write its files.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [
  {
    name          = "assets"           # matches name_suffix, so bucket_name is derived
    mount_path    = "/app/public/images"   # Homepage serves files placed here
    readonly      = false
    mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                     "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
  }
]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket
and possibly a KMS key are created, and the pods roll with both mounts. ~8 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"

kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /app/config /app/public/images; ls /app/config'   # both gcsfuse; your YAML still there
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo hello-gcs > /app/public/images/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves
it. *Bucket, mount and CMEK verified on `App_GKE`,
Group 14; not re-run on Homepage. That your entries are added to the module's own is read from the code
(`App_GKE/modules.tf`, `final_gcs_volumes_raw`). Serving files from `/app/public/images` is
Homepage product behaviour, not tested here.*

#### Explore further

- List the module's own bucket too: `gcloud storage ls "gs://gcs-$SERVICE-storage/"` shows the YAML
  files that `ls /app/config` shows in the pod.

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**. The `storage` bucket comes from the Homepage configuration, not from this list.
- `mount_options` replaces the default list — always restate `implicit-dirs`, the cache TTLs and `uid=1000,gid=1000`.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.

#### Revert

```hcl
gcs_volumes            = []           # back to the module's own /app/config mount
storage_buckets        = []           # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** See why the Redis group does nothing on Homepage.

**You will:** read the one field in this group and confirm no `REDIS_*` variable reaches the pod.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `redis_auth` | `""` | Yes | Redis authentication password. Not applicable to Homepage. Forwarded to foundation module for compatibility. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

Homepage uses no Redis. `Homepage_GKE/main.tf` passes `enable_redis = false` to the foundation
unconditionally, and `enable_redis`, `redis_host` and `redis_port` are hidden and not forwarded.
`redis_auth` is forwarded, but the foundation reads it only when Redis is enabled, so it changes
nothing here.

#### Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c REDIS   # 0
```

*Code only for the effect of `redis_auth` here; the Redis injection itself is verified on
`App_GKE`, Group 15.*

#### Revert

Nothing to revert. Leave `redis_auth` empty.

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** Understand Homepage's "no database" configuration, and why the usual plan-time guards do not protect it on this module.

**You will:** confirm there is no database, user or proxy · learn which fields in this group do nothing on Homepage.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — Homepage has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_mysql_plugins` | `false` | Yes | Enable MySQL plugins. Not referenced — Homepage has no SQL database. (e.g., false) |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not referenced — Homepage has no SQL database. |
| `enable_auto_password_rotation` | `false` | Yes | Enable automated database password rotation. Not applicable — Homepage has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation event. Not applicable — Homepage has no SQL database. |
| `db_password_env_var_name` | `""` | Yes | Additional env var to expose the database password. Not applicable — Homepage has no SQL database. |
| `db_name` | `"homepagedb"` | Yes | Not referenced — Homepage has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"homepageuser"` | Yes | Not referenced — Homepage has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** The Homepage application configuration fixes the database type to
`NONE`, so the foundation creates no database, no user, no password secret, no proxy sidecar and
no database jobs. `db_name` and `db_user` are forwarded as the database name and user but, with
no database, are never used; `database_password_length`, the `mysql_plugins` pair and the
`db_*_env_var_name` aliases have nothing to act on; and `rotation_propagation_delay_sec` is only
read by rotation.

**Do not enable rotation here.** Other no-database modules refuse `enable_auto_password_rotation
= true` at plan time. That guard reads the foundation's own `database_type` input, which this
wrapper does not forward, so on Homepage the foundation sees its default (`POSTGRES`) and the
guard cannot fire. What a rotation job would then do with no application database is untested —
*code only*. Leave it `false`.

#### Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl get jobs,cronjobs,secretsync -n "$NS"                                                            # only the CronJob $SERVICE-files-export
```

*No proxy, Jobs, CronJobs or SecretSync, and no database on the shared Cloud SQL instance, were
observed on this module on 2026-11-18.* The
`files-export` CronJob (Lab 17) was added to the foundation after that run; it is read from the
code, not observed.

#### Watch out for

- The injected `DB_NAME`, `DB_PORT=0` and empty `DB_HOST` (Task 2) are foundation defaults, not a
  database.

#### Revert

Nothing to revert.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** See how the foundation backs up a site without a database on Homepage (a copy of its configuration bucket), and keep a copy of your own.

**You will:** find the `files-export` CronJob · see that `backup_retention_days` has nothing
to remove here · copy the configuration bucket. **Time:** 15 min · **Cost:** negligible ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated backups (e.g., '0 2 * * *' for daily at 2am). Leave empty to disable. |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Enable automatic import of a backup during deployment. (e.g., false) |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"tar"` | Yes | Backup file format. (e.g., 'tar') |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`, a file name in the backups bucket. |

**What applies here.** Homepage has no SQL database, so no `db-export` CronJob is created. A site
without a database gets a backup of its files instead: the CronJob `$SERVICE-files-export`, on
`backup_schedule`. Homepage keeps everything in its bucket, so the job copies that bucket into
`files/storage/` of the backups bucket `gcs-$SERVICE-backups`: one copy that every run brings up to
date, in which a file you deleted in Homepage stays. There is no archive, so
`backup_retention_days` has nothing to remove here: it is not a bucket lifecycle rule but the age
after which the job removes its own archives, and the copy in `files/` is never pruned.
`backup_uri` is never passed to the foundation — it is inert.

**Restore** is into a **new** site: deploy it with `deploy_application = false`, copy the folder
(`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), then update with
`deploy_application = true` and `enable_backup_import = true` (`backup_file` stays at its default;
there is no archive to name). The pod gets a first step, `files-import`, that copies the files back
into the bucket only if the bucket is empty, and does so once. *Read from the foundation's code
(`App_GKE/files_backup.tf`, `import-files-backup.sh`); not run on Homepage.* Do not set
`enable_backup_import` on the site you are working on in this lab.

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # nothing to remove here: this site has no archives
```

#### Step 2 — Apply

**Update**. Only the retention value of the `files-export` CronJob changes; the workload is not
touched. ~2 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

**Protecting Homepage.** Its whole state is the YAML in `gs://$BUCKET`. The scheduled copy is in
the backups bucket, which is deleted with the deployment, so also copy the YAML somewhere that
outlives it:

```bash
gcloud storage rsync -r "gs://$BUCKET" ./homepage-config-backup
```

To restore, copy the files back into the bucket; the pods pick them up within a minute. *Code
only.*

#### Revert

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** See that custom SQL scripts need a database, which Homepage does not have.

**You will:** read why this group is left off.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. Not applicable to Homepage (no SQL database). (e.g., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts. Not applicable to Homepage. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. Not applicable to Homepage. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user. Not applicable to Homepage. (e.g., false) |

Custom SQL scripts run against the app's Cloud SQL database; Homepage has none. On no-database
modules that forward `database_type`, the plan refuses `enable_custom_sql_scripts = true`. This
wrapper does not forward it, so the guard cannot fire (Lab 16), and what the setting would do is
untested — *code only*. Leave `enable_custom_sql_scripts = false`.

#### Revert

Nothing to revert.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Understand the Gateway API global load balancer Homepage is published through by default — its `nip.io` certificate, health check and static IP — and move it to your own domain.

**You will:** read back the Gateway the baseline already created · see its health check mirror Homepage's liveness probe · add your own domain · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes. The 'nfsserver' tag is required when enable_nfs is true. (e.g., ['allow-ingress', 'nfsserver']) Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Enable custom domain configuration via Kubernetes Gateway API with SSL certificates. (e.g., false) |
| `application_domains` | `[]` | **No** | List of custom domains for the application (e.g., ['homepage.example.com']). |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP. Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate. |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only relevant when enable_cloud_deploy is true. (e.g., 'dev') |

#### Step 1 — Configure

The baseline already has the Gateway on (`enable_custom_domain = true`, `application_domains = []`,
`reserve_static_ip = true`), so start with Step 3 to read it back. To add your own domain:

```hcl
enable_custom_domain = true
application_domains  = ["home.example.com"]   # your domain
reserve_static_ip    = true
homepage_allowed_hosts = "*"                   # Group 3: or list both hosts, comma-separated
```

#### Step 2 — Apply

**Update**. A Certificate Manager certificate for your domain is added to the Gateway's
certificate map; the Gateway IP does not change. After the apply, create an `A` record for the
domain pointing at the Gateway IP and browse the new host once DNS resolves.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/healthcheck
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' | grep -E "^DOMAIN="
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"              # 200
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports
`PROGRAMMED`, and the certificate typically takes 10–60 minutes. *The Gateway
(`gke-l7-global-external-managed`, `PROGRAMMED=True`), the `nip.io` 200, `DOMAIN` and the
ClusterIP Service were observed on Homepage in the reference run; custom domains and static-IP renaming are
verified on `App_GKE` (Group 19).*

#### Explore further

- **Turn the Gateway off** (`enable_custom_domain = false`): the Gateway, certificate and global IP are deleted, a regional `$SERVICE-lb-ip` is reserved, and the Service becomes an L4 `LoadBalancer` on plain HTTP. Read the new address with `kubectl get svc "$SERVICE" -n "$NS"`, browse `http://<that-ip>/`, then turn it back on. *Code only on Homepage.*
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Update `homepage_allowed_hosts` if you narrowed it.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags).

#### Watch out for

- Switching the Gateway on or off changes the public address. Update DNS records, bookmarks and `homepage_allowed_hosts` accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

If you renamed the static IP, reverting re-addresses the Gateway again — re-read `HOST` and `URL`
(Task 1, step 4). Remove any DNS record you created.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, in front of a dashboard that has no login.

**You will:** create an OAuth client · enable IAP on the Gateway · see an anonymous request sent to the Google sign-in.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth
consent screen and an OAuth 2.0 client (Console only).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enable Identity-Aware Proxy (IAP) for authentication via Kubernetes Gateway. Requires enable_custom_domain or enable_cdn to be true. (e.g., false) |
| `iap_authorized_users` | `[]` | Yes | List of user emails authorized to access via IAP (e.g., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Yes | List of Google Groups authorized to access via IAP (e.g., ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Yes | OAuth client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth client secret for IAP. Required when enable_iap is true. |

**What IAP needs here.** The Gateway, which this module has by default, and an OAuth client of your
own. The support email belongs to the consent screen of that client, so there is no field for it in
the form.

#### Step 1 — External setup (Console)

1. **APIs & Services → OAuth consent screen**: configure it (type *Internal* if your project is in an
   organisation, else *External*), with your support email.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web
   application**. Create it, then edit it and add the authorised redirect URI
   `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (with the new client ID).
3. Copy the client ID and secret.

#### Step 2 — Configure

```hcl
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

Try it first **without** the client ID and secret: the plan fails with *"When enable_iap is true,
both iap_oauth_client_id and iap_oauth_client_secret must be provided …"*, and nothing is changed.
An empty list of users and groups is refused as well. Then fill everything in and **Update**.
~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$URL/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `$URL` in a browser as an authorised user: after the Google sign-in the dashboard opens. A user who is not on the list sees an
access-denied page.

*Verified on `App_GKE`, Group 20; not re-run on Homepage.*

#### Other ways to restrict access

- **No public address:** `enable_custom_domain = false` with `service_type = "ClusterIP"` removes
  every external entry point; reach Homepage with `kubectl port-forward` (and add `localhost` to
  `homepage_allowed_hosts`).
- **Cloud Armor** (Lab 21) filters attacks. It does not decide who may open the dashboard.

#### Watch out for

- The right to pass IAP is given at **project** level, so it also opens other IAP-protected apps in
  the same project to the same people.
- IAP protects only the **Gateway** path. `service_type = "NodePort"` is not behind it.

#### Revert

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor on the Gateway the baseline already has · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. Requires enable_custom_domain to be true or service_type to be 'LoadBalancer'. |
| `admin_ip_ranges` | `[]` | Yes | Admin CIDR ranges allowed for privileged access. (e.g., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enable Cloud CDN via GCPBackendPolicy. (e.g., false) |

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

*Verified on `Odoo_GKE`, Group 21 — XSS/SQLi 403 after ~7 min; not re-run on Homepage.* Cloud Armor is not an access restriction: `admin_ip_ranges` lets your range skip the WAF rules, and everyone else still reaches the dashboard unless a rule blocks them. Use IAP (Lab 20) to decide who may open it.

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
| `enable_vpc_sc` | `false` | Yes | Enable VPC Service Controls perimeter enforcement. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. |
| `enable_audit_logging` | `false` | **No** | Enable detailed Cloud Audit Logs for all supported GCP services. |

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

kubectl rollout restart "$WL" -n "$NS"   # a pod start makes the platform read secrets; or wait a few minutes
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

2. **Change the dashboard** by editing the YAML in `gs://$BUCKET` (Task 2, step 4). Nothing about
   the dashboard is in the image or the pod spec, so upgrades and rollouts keep it.

3. **Scale** by changing `min_instance_count` / `max_instance_count` and clicking **Update** — the
   module owns the workload spec and the HPA, so a manual `kubectl scale` is overridden. The HPA
   never scales below 1 replica; to free cluster capacity on a lab project, delete the deployment
   when you are done (Task 6).

4. **Update Homepage** by changing `application_version` (Lab 3); the new tag is mirrored, not
   built, and the pods roll one at a time (`RollingUpdate`).

5. **Restart pods** to pick up a re-pushed `latest` image or a rotated secret:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

   The pods use `imagePullPolicy: Always`, so a restart pulls the current digest of the mirrored tag.

6. **Storage and jobs:**

   ```bash
   gcloud storage ls "gs://$BUCKET/"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   kubectl get jobs,cronjobs -n "$NS"                       # only the jobs you added and $SERVICE-files-export
   ```

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl`, the bucket, or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Homepage's server log
   gcloud storage ls "gs://$BUCKET/logs/"                     # Homepage also writes logs into its config directory
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="homepage"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, and review **Alerting → Policies** and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

3. **Load-balancer view** — **Network services → Load balancing** shows request rate, latency and backend health for the Gateway, and Cloud Armor decisions appear in the load balancer's request logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

## Task 5 — Troubleshoot & debug [Manual]

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  A mount error on `/app/config` (`Permission denied`, or the entrypoint failing to seed files)
  points at the GCS Fuse mount options: they must keep `uid=1000,gid=1000` and must never be
  read-only — Homepage's entrypoint writes into `/app/config` on every boot.
- **The dashboard shows defaults again / my edits vanished:** a `gcs_volumes` entry of your
  own named `storage` (Lab 14), or `stateful_pvc_enabled = true` (Lab 7), moved `/app/config` off the
  bucket. Check with `kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /app/config`.
- **The page loads but widgets show errors:** `homepage_allowed_hosts` does not include the host
  you browsed to (Lab 3), or the NetworkPolicy blocks the widget's target (Lab 6).
- **A YAML edit shows an error page:** the file is not valid YAML; fix it in the bucket and wait
  up to a minute.
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour
  for the certificate. If it persists, check `/api/healthcheck` at the pod returns a literal 200
  (`kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`). `gcloud compute backend-services
  get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **Pending pod:** `kubectl describe pod` shows `exceeded quota` (Lab 8 — the fixed 4-CPU cap),
  `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU
  quota).
- **Image mirror failed:** review **Cloud Build → History** (the `crane copy` step); the workload
  keeps its previous image.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* —
  `stateful_fs_group`, `service_annotations` /
  `service_labels`, `health_check_config` / `startup_probe_config`, `redis_auth`, `network_tags`,
  `backup_uri`, `cloud_armor_policy_name`, the registry retention settings, and misspelt object
  keys (dropped silently).
- **IAP update fails at plan:** the client ID, the client secret or the list of users is missing (Lab 20).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, any Secret Manager secrets you added, the GCS buckets (including Homepage's configuration — copy it out first, Lab 17),
Kubernetes Jobs, the Gateway and static IPs, the Cloud Armor policy, and monitoring objects. Resources owned by **Services_GCP**
(the VPC, GKE cluster, shared Cloud SQL, NFS server, registry) are managed separately and are
not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Job `lab-health-manual` | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 17 | Your local copy of the configuration | Keep it, or delete it |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 19 | DNS `A` records for your own domain | Delete them at your DNS provider |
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

### Homepage-specific notes for Tasks 3–6

- **No login.** The dashboard is public through the Gateway until you enable IAP (Lab 20). Do not
  list internal services on it before.
- **Configuration is the bucket.** Every change is a YAML edit in `gs://$BUCKET`, shared by every
  replica; upgrades and rollouts keep it.
- **Keep the `storage` mount.** Do not name a `gcs_volumes` entry of your own `storage`: it
  replaces the mount at `/app/config` (Lab 14). Also, `stateful_pvc_enabled = true` replaces the bucket with an empty disk
  (Lab 7).
- **Host allowlist.** If you narrow `homepage_allowed_hosts`, keep it in step with every hostname
  you browse to.
- **Tear-down deletes the configuration** (`force_destroy` on the bucket). Copy it out first.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. Rows describing databases, Redis, quota sizes, topology spread or builds (`application_database_*`, `database_type`, `container_build_config`, `quota_*`, `enable_topology_spread`, `redis_*`, `sql_instance_*`, `iap_support_email`) are not forwarded by this module or have no effect on Homepage.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. (e.g., "Homepage GKE: Deploy the Homepage application dashboard/service-launcher on GKE Autopilot.") |
| `module_documentation` | see `variables.tf` | **No** | The URL to the module documentation. |
| `module_dependency` | `["Services_GCP"]` | **No** | Specify the names of the modules this module depends on in the order in which they should be deployed. (e.g., ["Services_GCP"]) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Specify the module services. |
| `credit_cost` | `40` | **No** | Specify the module cost. (e.g., 50) |
| `require_credit_purchases` | `false` | **No** | Set to true to require credit purchases to deploy this module. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Set to true to enable the module to be available to all platform users. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | The Service Account used by terraform to create resources in the destination project. (e.g., "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `application_description` | `"Homepage on GKE Autopilot"` | Yes | Brief description of the application's purpose. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_port` | `3000` | Yes | TCP port that the Homepage container listens on. For Homepage this is always 3000 (set via Homepage_Common); this variable is not forwarded to App_GKE and has no effect. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits for the Homepage container. When set, overrides cpu_limit and memory_limit. Example: &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Not referenced — setting this variable has no effect on deployment in this application module. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not referenced — Homepage has no Cloud SQL database. |
| `iap_support_email` | `""` | Yes | Support email for IAP OAuth consent screen. Not referenced — setting this variable has no effect on deployment in this application module. |
| `network_name` | `""` | Yes | Name of the VPC network to use. Leave empty to auto-discover. Not referenced — setting this variable has no effect on deployment in this application module. |
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) for the application. Not referenced — setting this variable has no effect. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests quota for the namespace. Not referenced — setting this variable has no effect. |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits quota for the namespace. Not referenced — setting this variable has no effect. |
| `quota_memory_requests` | `""` | Yes | Total memory requests quota for the namespace (e.g., '4Gi'). Not referenced — setting this variable has no effect. |
| `quota_memory_limits` | `""` | Yes | Total memory limits quota for the namespace (e.g., '8Gi'). Not referenced — setting this variable has no effect. |
| `quota_max_pods` | `""` | Yes | Maximum pods in the namespace. Not referenced — setting this variable has no effect. |
| `quota_max_services` | `""` | Yes | Maximum Services in the namespace. Not referenced — setting this variable has no effect. |
| `quota_max_pvcs` | `""` | Yes | Maximum PVCs in the namespace. Not referenced — setting this variable has no effect. |
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — Homepage has no SQL database; the database_type is fixed to NONE by Homepage_Common. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance. Not referenced — Homepage has no SQL database. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced — Homepage has no SQL database. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_database_name` | `"homepagedb"` | Yes | Database name for Cloud SQL. Not referenced — Homepage has no SQL database. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"homepageuser"` | Yes | Database user for Cloud SQL. Not referenced — Homepage has no SQL database. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `enable_postgres_extensions` | `false` | Yes | Enable PostgreSQL extensions. Not referenced — Homepage has no SQL database. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not referenced — Homepage has no SQL database. |
| `enable_topology_spread` | `false` | Yes | Adds Kubernetes TopologySpreadConstraints. Not referenced — setting this variable has no effect. |
| `topology_spread_strict` | `false` | Yes | Controls the whenUnsatisfiable behaviour of the topology spread constraint. Not referenced — setting this variable has no effect. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Binary Authorization enforcement mode. Not referenced — setting this variable has no effect on deployment in this application module. |
| `backup_file` | `"backup.tar"` | Yes | Name of the file to import, in the backups bucket. Read only when `enable_backup_import = true`. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | Path to initialisation scripts directory. Not referenced — setting this variable has no effect on deployment in this application module. |
| `enable_redis` | `false` | Yes | Injects `REDIS_HOST`, `REDIS_PORT` and (without a password) `REDIS_URL`. Requires a host: `redis_host`, or NFS (plan-time check). Set `false` for apps that do not use Redis. |
| `redis_host` | `""` | Yes | Redis host; empty = the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM). |
| `redis_port` | `"6379"` | Yes | Port; validated as a number at plan time. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see, restrict the hostnames Homepage answers API calls for, and pin a version of the prebuilt image |
| Lab 4 — Runtime & Scaling | Run more replicas with the HPA, learn which runtime settings take effect only at creation, and see where the prebuilt image comes from |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Tune affinity, grace period and rollout timeout, and lock the namespace down with a NetworkPolicy without breaking the dashboard |
| Lab 7 — StatefulSet / PVC | Move `/app/config` from the bucket to a per-pod persistent disk and **prove** persistence with a write–restart–read |
| Lab 8 — Resource Quota | Switch on the namespace ResourceQuota and read the fixed limits it gets on this module |
| Lab 9 — Reliability | Keep Homepage available during node upgrades with two replicas and a PodDisruptionBudget |
| Lab 10 — Observability | Tune Homepage's `/api/healthcheck` probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled health-check CronJob and a sibling service the dashboard can link to |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share at a new path, prove files survive a restart, and see why Homepage's own config stays on its bucket |
| Lab 14 — Cloud Storage | Add a bucket and a second GCS Fuse mount without losing the `/app/config` mount, and encrypt the buckets with CMEK |
| Lab 15 — Redis Cache | See why the Redis group does nothing on Homepage |
| Lab 16 — Database Backend | Understand Homepage's "no database" configuration, and why the usual plan-time guards do not protect it on this module |
| Lab 17 — Backup & Maintenance | See how the files backup copies Homepage's configuration bucket, and keep a copy of your own |
| Lab 18 — Custom SQL Scripts | See why custom SQL scripts do not apply to Homepage, which has no database |
| Lab 19 — Access & Networking | Read back the Gateway Homepage is published through by default, move it to your own domain, and control its static IP |
| Lab 20 — Identity-Aware Proxy | Require a Google sign-in, limited to named users or groups, before anyone reaches the dashboard |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
