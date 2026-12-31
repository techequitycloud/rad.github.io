---
title: "Kopia on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Kopia on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Kopia on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Kopia_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–60 minutes, most of it waiting for the first
deploy and the switch to the L4 load balancer; each feature lab 5–40 minutes; every lab end to end
about 6–7 hours.

Kopia is an open-source backup tool: clients take encrypted, deduplicated, compressed snapshots
of their files and store them in a *repository*. The **Kopia on GKE Autopilot** module runs Kopia
in **repository-server mode**: one Kopia server that owns a repository kept in Cloud Storage, so
remote `kopia` command-line clients on other machines can push snapshots to it and restore from
it. The module builds a thin wrapper image with Cloud Build (`FROM kopia/kopia:<version>`, where
`latest` maps to the pinned `0.23.1`) whose start-up script connects to — or, on first boot,
creates — the repository in the `gcs-<service>-storage` bucket under the `repository/` prefix,
using Kopia's own Cloud Storage client. It then provisions a repository user `admin@kopia`, turns
on Kopia's access-control list, and starts the server on port **51515** with **its own
self-signed TLS certificate**. The certificate is generated once and kept at
`/var/lib/kopia/tls/`, which is the same `storage` bucket mounted with GCS Fuse, so restarts reuse
it. Two generated secrets drive it: `ADMIN_PASSWORD` (the server's web UI and control API) and
`REPO_PASSWORD` (the repository's encryption password, which is also the password a client
session uses). There is **no Cloud SQL database** (`database_type = "NONE"`), no Redis (the wrapper
forces it off) and no NFS by default. Everything else — networking, secrets, jobs, security and
monitoring — comes from the App_GKE foundation.

**Why GKE only.** Kopia's client sessions are gRPC, which Kopia only speaks over its own TLS. A
Cloud Run variant was built and removed: Cloud Run's front end always terminates TLS itself, so
snapshot sessions failed while the REST API worked. On GKE the module publishes Kopia through a
plain **L4 LoadBalancer** Service that passes the TLS stream straight to the pod. **The module's
default `enable_custom_domain = true` does not do that** — it puts Kopia behind the Gateway, an
HTTPS load balancer — so Task 1 switches it off. See Lab 19.

This lab is about operating the **GKE module and the Google Cloud platform**, not about backup
strategy. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline, move it to the L4 load balancer, and verify it
  with a real `kopia` client and snapshot. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Two groups (database, custom SQL) have nothing to
  act on because there is no database, and three (Gateway, IAP, Cloud Armor) put an
  HTTPS proxy in front of Kopia that its clients cannot use; their labs explain why.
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
| Task 1 | 1 | Deploy Kopia, move it to the L4 load balancer, connect a `kopia` client and take a snapshot | 40–60 min | Baseline | The `kopia` CLI on your workstation |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see, pin the Kopia release, and learn which identity fields are immutable | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | See why Kopia runs exactly one pod, and which size settings reach a running pod | 20 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Stop two Kopia servers overlapping during a rollout, and add a NetworkPolicy without cutting off clients | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Move the TLS certificate onto a per-pod disk, see why that changes the fingerprint, and move it back | 35 min | Yes (a 10 GiB disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Create the namespace ResourceQuota and see which of its sizes this module lets you set | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-server Kopia gets no PodDisruptionBudget, and what a node upgrade does to it | 10 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune Kopia's TCP probes, see why an HTTP uptime check cannot work here, and add a custom alert | 20 min | Small | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run an ordered pair of init Jobs and a scheduled CronJob that checks the Kopia server is answering | 25 min | Small | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share, prove a file survives a restart, and see why Kopia does not need it | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Read the repository bucket, and add a bucket, an extra GCS mount and CMEK | 25 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Confirm the wrapper keeps Redis off whatever the form says | 5 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Confirm there is no database, and see which database fields do nothing here | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See why the foundation's database backup has nothing to do here, and protect the repository bucket instead | 15 min | Small | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See that custom SQL scripts have no database to run against | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Give the L4 load balancer a stable reserved IP, and understand why the Gateway cannot carry Kopia | 25 min | Yes (a regional static IP) | None |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | See why IAP cannot sit in front of Kopia, and the plan guard that fires without credentials | 10 min | No | None (read-through) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | See why Cloud Armor and CDN cannot protect Kopia, and what protects it instead | 10 min | No | None (read-through) |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Kopia's repository server from the RAD platform, publish it on an L4 load balancer, and
  connect a real `kopia` client with the right password and certificate fingerprint.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed Kubernetes object, bucket, secret or policy back.
- Tell apart the settings that apply to Kopia from those that are inert or harmful here.
- Operate, observe, troubleshoot and tear down the deployment without losing backup data.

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
  Manager, buckets and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- The **`kopia` CLI** on your workstation (the client), plus `curl` and `openssl`.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="kopia"              # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The workload, Service, namespace and buckets are named after the SERVICE NAME
# (application_name + tenant_id + an 8-character hash); the Kopia secrets use the TENANT prefix.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"
export PREFIX="${SERVICE#${APP}}"                 # tenant prefix, e.g. demo1a2b3c4d
export WL="deploy/$SERVICE"                       # a Deployment by default
export BUCKET="gcs-$SERVICE-storage"              # the Kopia repository bucket
SECRETS="$PREFIX"; [ "$APP" = "kopia" ] || SECRETS="$PREFIX-$APP"   # another name than kopia is part of the secrets' names
export ADMIN_SECRET="secret-$SECRETS-admin-password"
export REPO_SECRET="secret-$SECRETS-repo-password"
echo "Namespace=$NS  Service=$SERVICE  Prefix=$PREFIX  Bucket=$BUCKET"
```

Run the derived-name block again after Task 1, once the namespace exists. `LB_IP`, `FP` and the
two passwords are set in Task 2.

## How to change settings in the feature labs

- **The Update flow.** Open the deployment from the **Deployments** page, click **Update**, tick **Enable advanced mode** so every group is shown, change only the settings the lab names, then submit. The platform re-plans and applies the module against the same deployment. The HCL snippets in each lab show the values to enter; each line maps to one form field with the same name.
- **Update-safe vs not.** Each lab's settings table has an **Update-safe** column taken from the module's own metadata. A field flagged update-safe can be changed on a running deployment. A field **without** the flag shows a warning before you change it, because the change may destroy or replace a resource (a bucket, the workload, an IP address). When the deployment is set to **Enforce Update Safe**, unflagged fields are read-only — that is the platform protecting a production deployment, not a bug. In a lab project, read the warning, understand what will be replaced, then proceed.
- **Some fields are hidden in RAD-managed projects.** A few settings (VPC-SC, service mesh, `protect_sensitive_environment_variables`) are removed from the form when the project is RAD-managed and are reverted server-side on update. They are still documented below; run those parts in a bring-your-own project.
- **Plan-time validation is part of the lesson.** If a combination is invalid, the update fails at **plan** with an error naming the variables, and nothing is changed. Several labs deliberately show you one.
- **One lab at a time.** Apply one lab, verify it, then **Revert** (or keep it if a later lab says it builds on it). Mixing labs makes it hard to tell which change caused what.
- **Verify by reading back the deployed resource.** Every Verify step reads the live object — `kubectl get … -o jsonpath`, `gcloud … describe`, an env var inside the pod, a `curl` of the endpoint, or a write–restart–read for storage. When this module was tested group by group, several settings applied green while changing nothing (they are called out in each lab's *Watch out for*). A green apply is not proof.

---

## Task 1 — Deploy the baseline [Automated]

The baseline is the module's defaults plus **one change**: `enable_custom_domain = false`. Group 1
(`project_id`, `tenant_id`, `region`) is the only group you must set at create time.

What the defaults give you: one Kopia pod (1 vCPU / 1 GiB) running as a **Deployment** — on GKE
`min_instance_count = 0` still runs one pod, and `max_instance_count = 1` keeps it to one; TCP
startup and liveness probes on port 51515; the `storage` bucket mounted with GCS Fuse at
`/var/lib/kopia` (for the TLS certificate) and used directly by Kopia as the repository; secrets
`secret-<tenant-prefix>-admin-password` and `secret-<tenant-prefix>-repo-password` (for the default name `kopia`), synced into the
namespace; buckets `gcs-<service>-storage` and the foundation's `gcs-<service>-backups`; no
database, no Cloud SQL proxy, no NFS and no Redis. With `enable_custom_domain = true` (the
default) the module also creates a Gateway with a Google-managed `nip.io` certificate and turns
the Service into `ClusterIP`; with it set to `false` the Service is an **L4 LoadBalancer** that
listens on port **80** and forwards to Kopia's port 51515.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Kopia (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   wrapper image with Cloud Build, creates the two secrets, the buckets, the namespace and the
   Kubernetes Secrets synced from Secret Manager, then the Deployment and the Gateway. On its
   first start Kopia creates the repository and the TLS certificate. A first deploy takes roughly
   **20–35 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. **Switch to the L4 load balancer.** Open the deployment, click **Update**, tick **Enable
   advanced mode**, and in Group 19 set:

   ```hcl
   enable_custom_domain = false     # publish Kopia on an L4 LoadBalancer, not the Gateway
   ```

   The Gateway, its certificate and global IP are deleted and the Service becomes a
   `LoadBalancer` with a regional address (reserved, because `reserve_static_ip = true`). About
   10 minutes. Lab 19 explains why this is needed.

4. Re-run the derived-name block from **Prerequisites**, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway -n "$NS"                                   # none after step 3
   kubectl get svc "$SERVICE" -n "$NS" \
     -o jsonpath='{.spec.type}{"  "}{range .spec.ports[*]}{.port}->{.targetPort}{"\n"}{end}'
   # LoadBalancer  80->51515
   export LB_IP=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   echo "Kopia server: https://$LB_IP:80"
   ```

   Expect one Deployment `$SERVICE` with one pod, no database jobs, the CronJob
   `$SERVICE-files-export` (Lab 17), and a
   `LoadBalancer` Service on port 80. There is no `cloud-sql-proxy` container.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** Port 80 speaks TLS (Kopia's own certificate), not plain HTTP, and every Kopia
   endpoint requires authentication — so the healthy answer is **401**:

   ```bash
   curl -sk -o /dev/null -w "%{http_code}\n" "https://$LB_IP:80/"     # 401
   ```

   *The 401 on HTTPS port 80 is the healthy response recorded in the 2026-08-12 baseline.* A
   plain `http://` request to the same port is refused, and nothing listens on 443.

2. **Read the start-up log.** It shows each step of the start-up script:

   ```bash
   export POD=$(kubectl get pods -n "$NS" -o jsonpath='{.items[0].metadata.name}')
   kubectl logs -n "$NS" "$POD" -c "$APP" | grep cloud-entrypoint
   ```

   Expect `Creating a new repository at gs://…/repository/` on the very first boot (after a
   `Connect failed` line) and `Connected to existing repository.` afterwards; `Created repository
   user admin@kopia.` (or `…already existed — password refreshed.`); the ACL line; and
   `No persisted TLS certificate found — generating one now` on the first boot only, then
   `Reusing persisted TLS certificate`.

3. **Get the certificate fingerprint.** Every client pins it. Kopia prints it once, on the first
   boot; you can recompute it at any time from the certificate in the bucket:

   ```bash
   export FP=$(gcloud storage cat "gs://$BUCKET/tls/cert.pem" \
     | openssl x509 -noout -fingerprint -sha256 | cut -d= -f2 | tr -d : | tr 'A-F' 'a-f')
   echo "$FP"
   ```

4. **Get the two passwords.** They are **not interchangeable**:

   ```bash
   export ADMIN_PASSWORD=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT")
   export REPO_PASSWORD=$(gcloud secrets versions access latest --secret="$REPO_SECRET" --project="$PROJECT")
   ```

   `ADMIN_PASSWORD` signs in to the server's web UI and control API as `admin`. `REPO_PASSWORD`
   is the repository's encryption password **and** the password of the repository user
   `admin@kopia` that a client session authenticates as. **Never change `REPO_PASSWORD`**: it
   derives the key for every snapshot ever written.

5. **Connect a client and take a snapshot.** On your workstation:

   ```bash
   kopia repository connect server \
     --url="https://$LB_IP:80" \
     --server-cert-fingerprint="$FP" \
     --password="$REPO_PASSWORD" \
     --override-username=admin --override-hostname=kopia

   mkdir -p ./kopia-lab && echo "hello from the Kopia GKE lab" > ./kopia-lab/hello.txt
   kopia snapshot create ./kopia-lab
   kopia snapshot list
   ```

   A listed snapshot proves the gRPC session works end to end, not just the REST API. Connecting
   with `--password="$ADMIN_PASSWORD"` instead fails with `PermissionDenied: access denied` —
   *seen when the module was developed*.
   The 2026-08-12 baseline did not record a snapshot, so treat this step as your own proof.
   `--override-username=admin --override-hostname=kopia` makes the client present itself as
   `admin@kopia`, the user the server was given; Kopia's default ACL lets each `user@host` read and
   write its own hostname's snapshots.

6. **The web UI (optional).** Open `https://<LB_IP>:80/` in a browser, accept the self-signed
   certificate warning, and sign in as `admin` with `ADMIN_PASSWORD`. *Not recorded on any run.*

7. **See what the baseline provisioned:**

   ```bash
   gcloud storage ls "gs://$BUCKET/"                       # repository/ and tls/
   gcloud storage ls "gs://$BUCKET/repository/" | head     # Kopia's own pack and index blobs
   gcloud secrets list --project="$PROJECT" --filter="name~$PREFIX" --format="value(name)"
   kubectl get pod "$POD" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'
   ```

   The repository content is encrypted by Kopia before it reaches the bucket.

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
gcloud storage buckets describe "gs://$BUCKET" --format="yaml(labels)"

# Monitoring objects created by support_users
gcloud beta monitoring channels list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,type,labels.email_address)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,enabled)"                                      # cpu- and memory-utilization-alert
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
```

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a GKE dashboard for the deployment. Google sends a verification email to new notification addresses.

*Verified on `App_GKE`*, Group 2, which calls the same Foundation code; not re-run on Kopia.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and take a larger snapshot from your client to see the CPU panel move (Kopia hashes, compresses and encrypts on upload).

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
| `application_name` | `"kopia"` | **No** | Application name used in resource naming. Must start with a letter and contain only lowercase letters, numbers, and hyphens (1-20 characters). (e.g., "kopia") |
| `application_version` | `"latest"` | Yes | Kopia Docker image version tag. Use 'latest' for the most recent stable release, or pin to a specific version for reproducible deployments. (e.g., 'latest', 'v1.9.0') |
| `description` | see `variables.tf` | Yes | Brief description of the Kopia deployment's purpose. Populates the GKE workload description and platform documentation. (e.g., 'Backup repository server, Cloud Storage-backed') |
| `application_display_name` | `"Kopia"` | Yes | Human-readable application name for display purposes. (e.g., "Kopia") |

**What each setting really does in this module.**

- `application_version` selects the `kopia/kopia` tag the image is built from, through the
  `KOPIA_VERSION` build argument: `latest` (the default) builds the pinned **0.23.1**, any other
  value builds that tag. The module deliberately uses its own build argument, so the foundation's
  `APP_VERSION` cannot overwrite it. The form's example `v1.9.0` is not a Kopia tag format to
  copy — use a real release tag of `kopia/kopia`.
- `application_display_name` and `description` are passed to the foundation as the display name
  and description (dashboards and platform documentation). They do not change the workload.
- `application_name` is part of every resource name. Never change it after the first deploy.

#### Step 1 — Configure

```hcl
application_display_name = "Kopia (lab)"
description              = "Kopia repository server for the lab"
application_version      = "0.23.1"     # the version latest already maps to: same image, explicit pin
```

#### Step 2 — Apply

**Update**. The display fields update in place. Pinning to the version `latest` already builds may
still run a build, because the version string changed; either way the repository is untouched.
About 5 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "kopia"
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Verified on `App_GKE`*, Group 3, which calls the same Foundation code; not re-run on Kopia. The dashboard exists only when monitoring is on (Lab 2's `support_users`).

#### Explore further

- **Upgrade Kopia.** Set `application_version` to a newer `kopia/kopia` release, apply, then run
  `kopia snapshot list` from your client. The repository format is Kopia's to upgrade; read the
  Kopia release notes before a major jump, and take a bucket copy first (Lab 17).
- Read the pod's `imagePullPolicy` (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].imagePullPolicy}'`):
  `Always` for custom builds, so a rebuilt image under a reused tag is still pulled.

#### Watch out for

- A version bump rebuilds the image; if the build fails the workload keeps the previous image.
- The default strategy for this module is `RollingUpdate` (no NFS), so a version change briefly
  runs **two** Kopia servers on one repository. See Lab 6 before upgrading.
- **Never change `application_name` (or `tenant_id`) after the first deploy.** A new name means
  new buckets — a brand-new, empty repository — and the old one is orphaned or deleted.

#### Revert

```hcl
application_display_name = "Kopia"
description              = "Kopia — a fast, secure, open-source backup tool running in repository-server mode, backed by Cloud Storage"
application_version      = "latest"     # optional; triggers another build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** understand why Kopia runs exactly one pod, and which sizing settings reach a running pod.

**You will:** read the HPA and see `min_instance_count = 0` still run a pod · change CPU/memory and see the pod replaced.
**Time:** 20 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created without deploying the actual GKE workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. VPA automatically optimizes resource requests. (e.g., false) |
| `min_instance_count` | `0` | Yes | Minimum number of pod replicas to keep running at all times. Defaults to 0 (scale-to-zero) — Kopia's repository lives natively in Cloud Storage, not on an instance-local volume, so a cold start just reconnects and (on first boot only) regenerates its TLS certificate. Must be less than or equal to max_instance_count. (e.g., 0) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed to run concurrently. For Kopia without distributed mode, 1 is typical. Must be greater than or equal to min_instance_count. (e.g., 1, 3) |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). Maximum time a request can take. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod. Kopia does not use Cloud SQL — this should remain false unless you are running a custom sidecar alongside Kopia. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the Kopia container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Cloud SQL Auth Proxy image tag. Not applicable — Kopia has no Cloud SQL database. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to the Kopia container. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to the Kopia container. Kopia is a lightweight Go server; 256Mi is ample. (e.g., '256Mi', '512Mi') |

**What applies here.** A Kopia repository server assumes it is the **only** server for its
repository: maintenance (garbage collection, compaction) and the start-up user/ACL steps run
against the repository directly. Keep `max_instance_count = 1`. On GKE the module never runs fewer
than one pod: `min_instance_count = 0` becomes an HPA minimum of 1, so the form's "scale-to-zero"
wording does not apply here. `cpu_limit` and `memory_limit` are this module's live size fields
(`container_resources` is declared but not passed on; see the Appendix). `timeout_seconds` is the
Gateway backend timeout, and Kopia does not use the Gateway (Lab 19). `enable_cloudsql_volume` and
`cloud_sql_proxy_version` have no database to act on.

#### Step 1 — Configure

```hcl
cpu_limit    = "2000m"     # the pod is replaced with this size (see Verify)
memory_limit = "2Gi"
```

#### Step 2 — Apply

**Update**. The pod is replaced with the new size. The default `RollingUpdate` starts the new pod before the old one stops, so two servers overlap for a moment; `deployment_strategy = "Recreate"` (Lab 6) avoids that. About 3 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa -n "$NS"                                       # MINPODS 1  MAXPODS 1
kubectl get pods -n "$NS" -o custom-columns=\
"NAME:.metadata.name,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: one pod, and the limits show the size you set (`2` CPU / `2Gi`; Autopilot can round a size
up to one it allows): the pod is replaced with the new size. *Read from the code
(`App_GKE/container_sizes.tf`).*

#### Explore further

- Snapshot uploads are CPU-bound (hashing, compression, encryption). Watch
  `kubectl top pods -n "$NS" --containers` during a large snapshot to decide whether 1 vCPU is
  enough.
- `enable_vertical_pod_autoscaling = true` replaces the HPA with a VPA; with one pod and
  `min_instance_count` at 0 or 1 the plan accepts it. *Code only on Kopia.*

#### Watch out for

- **Do not raise `max_instance_count` above 1.** Two servers on one repository race each
  other's maintenance and start-up steps.
- On Autopilot you pay for **requests**; with no request set, requests equal the limits.

#### Revert

```hcl
cpu_limit    = "1000m"
memory_limit = "1Gi"
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Static environment variables for the Kopia container as key-value pairs. (e.g., &#123; FB_LOG_LEVEL = "info" }) |
| `secret_environment_variables` | `{}` | Yes | Environment variables from Secret Manager. Map environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created or updated before proceeding with dependent operations. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. (e.g., '2592000s' for 30 days) |

**Kopia's own variables.** The Kopia configuration always sets `ADMIN_USERNAME = "admin"`, and
your `environment_variables` are merged over it, so setting `ADMIN_USERNAME` here renames both the
web-UI user and the repository user (`<name>@kopia`) on the next start. The start-up script also
reads `ADMIN_PASSWORD`, `REPO_PASSWORD` and `KOPIA_GCS_BUCKET`; do not override those.

#### Step 1 — Configure

Create the secret first (a reference to a missing secret fails the deployment). Pin the replica
to your region — RAD-managed projects refuse globally replicated secrets:

```bash
printf 'lab-secret-value' | gcloud secrets create lab-kopia-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Then in **Update**:

```hcl
environment_variables = {
  LAB_GROUP     = "5"                     # plain config, visible in the pod spec
  LAB_API_TOKEN = "not-really-secret"     # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-kopia-key"           # env name -> Secret Manager secret name
}                                         # use single underscores: the sync rejects "__"
```

#### Step 2 — Apply

**Update**. The secret is added to the Secret Manager sync, the Kubernetes Secrets are updated and
the pod is rolled. About 5 minutes.

#### Step 3 — Verify

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_API_KEY LAB_API_TOKEN'
# 5 / lab-secret-value / not-really-secret
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^(LAB_|ADMIN_PASSWORD|REPO_PASSWORD|KOPIA_GCS_BUCKET)"
gcloud secrets describe "$ADMIN_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Expect `LAB_GROUP` and `KOPIA_GCS_BUCKET` as plain values, and `LAB_API_KEY`, `LAB_API_TOKEN`,
`ADMIN_PASSWORD` and `REPO_PASSWORD` as secret references. *Verified on `App_GKE`*, Group 5, which calls the same Foundation code; not re-run on Kopia. A pod that is
`Running` is itself evidence: an unresolvable secret reference keeps a pod from starting. Kopia
ignores the `LAB_*` variables. Re-run `kopia snapshot list` from your client to confirm the
restart lost nothing.

#### Explore further

- Add a new version to the secret and watch the Kubernetes Secret follow within about two
  minutes; the running process keeps the old value until `kubectl rollout restart "$WL" -n "$NS"`.

#### Watch out for

- **Never change `REPO_PASSWORD`.** It is the repository's encryption password; a different value
  cannot open the existing repository. `secret_rotation_period` only schedules notifications — it
  rotates nothing.
- `ADMIN_PASSWORD` is safe to change in Secret Manager (add a version, then restart the pod); it
  gates only the web UI and control API.

#### Revert

```hcl
environment_variables        = {}
secret_environment_variables = {}
```

Then delete the lab secret: `gcloud secrets delete lab-kopia-key --project="$PROJECT" --quiet`.

---

### Lab 6 — GKE Backend Config (Group 6)

> **Objective:** stop two Kopia servers overlapping during a rollout, and isolate the namespace with a NetworkPolicy without cutting off clients.

**You will:** set the rollout strategy to `Recreate` · set the grace period · enable network segmentation and prove a client still connects.
**Time:** 30 min · **Cost:** none · **Prerequisites / external setup:** service mesh requires Cloud Service Mesh on the cluster and is not available in RAD-managed projects; the `prereq_*` CIDRs only apply to an inline cluster.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. Kopia repository-server mode exists to accept connections from remote `kopia` CLI clients, so this defaults to 'LoadBalancer' for external reachability. Use 'ClusterIP' only if every client connecting to this repository already runs inside the same cluster/VPC. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Use 'StatefulSet' (recommended for Kopia) for stable pod identity and orderly restarts, or 'Deployment' for stateless operation with GCS-backed storage. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating. Increase to allow Kopia to flush in-flight writes. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation. (e.g., false) |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment. Leave empty to auto-generate from application_name and tenant_id. (e.g., 'kopia-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. (e.g., 'None' or 'ClientIP') |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target GKE cluster. (e.g., 'primary') Not shown in the form: this setting has no effect; the platform finds the cluster by itself. |
| `prereq_subnet_cidr_override` | `""` | **No** | Override for the inline VPC primary subnet CIDR. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Override for the inline GKE pod secondary range CIDR. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Override for the inline GKE service secondary range CIDR. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

**What applies here.** Kopia has no NFS share, so the foundation infers the `RollingUpdate`
strategy: during any rollout a new Kopia server starts against the repository before the old one
stops. `deployment_strategy` **is** passed to the foundation, although its form text says "Not
referenced"; set it to `Recreate` so only one server ever runs. Keep `service_type =
"LoadBalancer"` — clients outside the cluster need it — and `workload_type` unset (Lab 7).

#### Step 1 — Configure

```hcl
deployment_strategy              = "Recreate"   # one Kopia server at a time
termination_grace_period_seconds = 60           # time to finish in-flight client sessions
enable_network_segmentation      = true
```

#### Step 2 — Apply

**Update** (not update-safe: the form warns). The Deployment's strategy changes, a NetworkPolicy is
created and the pod is replaced once. About 5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{" "}{.spec.template.spec.terminationGracePeriodSeconds}{"\n"}'   # Recreate 60
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy -n "$NS" | head -60

# Clients still reach Kopia, and Kopia still reaches Cloud Storage
curl -sk -o /dev/null -w "%{http_code}\n" "https://$LB_IP:80/"     # 401
kopia snapshot create ./kopia-lab && kopia snapshot list
```

*Verified on `App_GKE`*, Group 6, which calls the same Foundation code; not re-run on Kopia. The NetworkPolicy allows the load balancer and health-check ranges, client
traffic on the container port (an L4 load balancer preserves the client IP), DNS and HTTPS to
Google APIs — which is how Kopia reaches its repository bucket. A successful snapshot after the
change is the proof.

#### Explore further

- Do a version bump (Lab 3) with `Recreate` and watch `kubectl get pods -n "$NS" -w`: the old pod
  terminates before the new one starts, and a client connected at that moment must reconnect.
- `session_affinity = "ClientIP"` changes nothing useful with one pod.

#### Watch out for

- `service_type = "ClusterIP"` removes the external address: every client outside the cluster
  loses access.
- The NetworkPolicy does **not** filter which client IPs may connect; the L4 load balancer is open
  to the internet. Kopia's own authentication (the repository user and password) is the gate.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with
  `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
enable_network_segmentation      = false
termination_grace_period_seconds = 60
# keep deployment_strategy = "Recreate" — it is the safer setting for Kopia
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** see what a per-pod disk would change for Kopia — and why the module recommends against it.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD disk at `/var/lib/kopia` · see a new TLS certificate generated and every client's pinned fingerprint go stale · prove the repository itself is untouched · switch back and get the old certificate back.
**Time:** 35 min · **Cost:** one 10 GiB standard disk while it exists · **Prerequisites / external setup:** a connected client (Task 2).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Enable a Persistent Volume Claim / StatefulSet instead of the default GCS FUSE mount. NOT recommended or needed for Kopia: its actual repository data lives natively in Cloud Storage (accessed via Kopia's own GCS API client, not a mounted filesystem), and the only thing mounted at /var/lib/kopia is a small persisted TLS certificate, which has no meaningful IOPS/locking need a block device would improve on. Leave false (the default) unless you have a specific reason to prefer a block device. When true without explicit workload_type, automatically resolves to 'StatefulSet'. (e.g., false) |
| `stateful_pvc_size` | `"20Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet, only relevant if stateful_pvc_enabled = true. Only the persisted TLS certificate lives here — a minimum-size PVC is ample. (e.g., '10Gi') |
| `stateful_pvc_mount_path` | `"/var/lib/kopia"` | **No** | Filesystem path inside the Kopia container where the per-pod PVC is mounted, only relevant if stateful_pvc_enabled = true. Must be /var/lib/kopia — the same path the default GCS FUSE mount uses to persist the self-signed TLS certificate. (e.g., '/var/lib/kopia') |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **No** | Kubernetes StorageClass for the StatefulSet PVCs, only relevant if stateful_pvc_enabled = true. Defaults to 'rad-hdd-rwo' (HDD pd-standard) — the persisted TLS certificate is a tiny file with no high-IOPS need, and HDD draws from the much larger DISKS_TOTAL_GB quota instead of the tight SSD_TOTAL_GB quota. (e.g., 'rad-hdd-rwo', 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. (e.g., true) |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created and deleted. 'OrderedReady' is required for safe Kopia restarts. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Use 'RollingUpdate' for zero-downtime updates. (e.g., 'RollingUpdate' or 'OnDelete') |
| `stateful_fs_group` | `3000` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Kopia runs as UID 1000/GID 2000; fsGroup 3000 (Kopia Helm chart default) ensures the PVC is group-writable. Set to 0 to leave fsGroup unset. (e.g., 3000) |

**What applies here.** Kopia's repository is in Cloud Storage, reached through Kopia's own client,
not through a mounted filesystem. The only thing on `/var/lib/kopia` is the TLS certificate. With
`stateful_pvc_enabled = true` the wrapper turns the `storage` GCS Fuse mount off and the per-pod
disk takes `/var/lib/kopia`; the disk starts empty, so Kopia **generates a new certificate** on the
next start. `workload_type` unset becomes `StatefulSet` automatically when the PVC is on. (The
`workload_type` form text calls a StatefulSet "recommended for Kopia"; `stateful_pvc_enabled`'s
says the opposite. The code follows the second.)

#### Step 1 — Configure

```hcl
stateful_pvc_enabled       = true
stateful_pvc_size          = "10Gi"        # the 20Gi default is far more than one certificate needs
stateful_pvc_mount_path    = "/var/lib/kopia"
stateful_pvc_storage_class = "rad-hdd-rwo"    # HDD: keeps the SSD quota free
```

#### Step 2 — Apply

**Update** (not update-safe). The Deployment is **destroyed** and a StatefulSet `$SERVICE` is
created with its own disk, so clients cannot connect for a few minutes. About 10 minutes. Then:

```bash
export WL="sts/$SERVICE"
```

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                                     # sts 1/1; pvc data-$SERVICE-0 Bound 10Gi
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /var/lib/kopia   # a block device, not gcsfuse
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep -E "TLS certificate|Connected to existing"
# "No persisted TLS certificate found — generating one now" and "Connected to existing repository."

kopia snapshot list          # FAILS: the server now presents a different certificate
```

Recompute the fingerprint from the new certificate, reconnect, and list the snapshots taken
before the change:

```bash
FP=$(kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /var/lib/kopia/tls/cert.pem \
  | openssl x509 -noout -fingerprint -sha256 | cut -d= -f2 | tr -d : | tr 'A-F' 'a-f')
kopia repository connect server \
  --url="https://$LB_IP:80" \
  --server-cert-fingerprint="$FP" \
  --password="$REPO_PASSWORD" \
  --override-username=admin --override-hostname=kopia
kopia snapshot list          # the earlier snapshots are still there
```

**Write–restart–read on the disk:**

```bash
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /var/lib/kopia/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /var/lib/kopia/marker.txt   # lab7-marker
```

*Verified on `App_GKE`*, Group 7, which calls the same Foundation code; not re-run on Kopia. The certificate behaviour is read from the start-up script and was not run on
Kopia: the script generates a certificate whenever none is present at `/var/lib/kopia/tls/`.

#### Explore further

- `stateful_fs_group` (default `3000`) does not matter here: Kopia runs as root.

#### Watch out for

- **Every client must re-pin the fingerprint** after this change, and again after reverting.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). Run **Update** again unchanged.
- PVCs are kept when the StatefulSet goes away; delete them yourself (Revert).

#### Revert

```hcl
stateful_pvc_enabled = null      # back to a Deployment with the GCS Fuse mount
stateful_pvc_size    = "20Gi"
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`). The `storage` bucket
still holds the **original** certificate under `tls/`, so the original fingerprint returns: set
`FP` again from the bucket (Task 2, step 3) and reconnect. Then delete the disk:
`kubectl delete pvc "data-$SERVICE-0" -n "$NS"`.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** create the namespace ResourceQuota and see which of its sizes this module lets you set.

**You will:** turn the quota on · read its hard limits and the live usage · learn why the sizes come from the foundation.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |

**What applies here.** Only `enable_resource_quota` is on the form. The seven `quota_*` size fields
are declared by this module but never passed to the foundation (Appendix), so the quota always
gets the foundation's defaults: 4 CPU requests, 4 CPU limits, 4Gi memory requests, 8Gi memory
limits, 20 pods, 10 Services and 5 PVCs.

#### Step 1 — Configure

```hcl
enable_resource_quota = true
```

#### Step 2 — Apply

**Update** (not update-safe). One ResourceQuota object is created; the pod is not touched. About
3 minutes.

#### Step 3 — Verify

```bash
kubectl get resourcequota -n "$NS"
kubectl describe resourcequota -n "$NS"
```

Expected: hard limits matching the foundation defaults above, and `Used` showing the one Kopia pod
(1 CPU / 1Gi) well inside them. *Verified on `App_GKE`*, Group 8, which calls the same Foundation code; not re-run on Kopia. The defaults leave room for a second pod during a
`RollingUpdate` and for the Jobs of Lab 11.

#### Watch out for

- Setting `quota_cpu_requests` and friends changes nothing on this module (Appendix).
- The quota counts every pod in the namespace, including Jobs and CronJobs.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** see why a single-server Kopia gets no PodDisruptionBudget, and what a node upgrade does to it.

**You will:** confirm no PDB exists at one replica · learn why the reliability answer for Kopia is a fast restart, not a second pod.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1') |
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit pod unavailability during voluntary disruptions. |

**What applies here.** `enable_pod_disruption_budget` defaults to `true`, but the foundation
skips the PDB when `max_instance_count` is 1 — a budget that keeps one of one pod would block
every node drain and GKE upgrade. Kopia must stay at one pod (Lab 4), so there is never a PDB,
and an Autopilot node upgrade restarts the pod: clients connected at that moment reconnect and
carry on. `enable_topology_spread` and `topology_spread_strict` are declared but not passed on
(Appendix).

#### Step 1 — Configure

Nothing to change. Optionally set `pdb_min_available = "1"` explicitly and apply: nothing is
created.

#### Step 2 — Apply

**Update** only if you changed something. No resource changes.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                            # No resources found
kubectl get pods -n "$NS" -o wide                   # one pod; note its node
```

*The PDB skip at one replica is read from the code (`App_GKE/pdb.tf`) — code only.* *Verified on `App_GKE`*, Group 9, which calls the same Foundation code; not re-run on Kopia.

#### Explore further

- Simulate a node event with `kubectl delete pod -n "$NS" "$POD"` and time how long until
  `curl -sk -o /dev/null -w "%{http_code}\n" "https://$LB_IP:80/"` returns 401 again.

#### Revert

Nothing to revert.

---

### Lab 10 — Observability (Group 10)

> **Objective:** tune Kopia's TCP probes, understand why an HTTP uptime check cannot work here, and add a metric alert.

**You will:** lengthen the liveness probe and read it on the pod · see why the uptime check stays off · add a CPU alert.
**Time:** 20 min · **Cost:** small · **Prerequisites / external setup:** Lab 2's `support_users` if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe. Uses / (Kopia's dedicated liveness endpoint). Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe. Kopia exposes /. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. Every Kopia server API endpoint requires authentication (confirmed against source — there is no unauthenticated health/ping route), so this is a TCP probe against the listening port rather than an HTTP path. Example: &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. TCP against the listening port, for the same reason as startup_probe — Kopia's server has no unauthenticated HTTP endpoint to target. Example: &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**What the probes are.** Every Kopia server endpoint requires authentication, so the module
probes **TCP** port 51515 rather than an HTTP path. `startup_probe` (first check after 15 s, every
10 s, 10 failures allowed) and `liveness_probe` (after 30 s, every 30 s, 3 failures) are this
module's **live** probe fields; they drive kubelet and, on the Gateway path, the Gateway health
check. `startup_probe_config` and `health_check_config` are not read for the probes.

**Leave `uptime_check_config` off.** On the L4 path the foundation's uptime check probes
`http://<reserved-ip>.nip.io:80/` with plain HTTP and expects a 2xx; Kopia answers only TLS and
then `401`, so the check would report a healthy server as down forever (read from the code).

#### Step 1 — Configure

```hcl
liveness_probe = {
  enabled = true, type = "TCP", path = "/"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 20, failure_threshold = 5
}
alert_policies = [{
  name               = "kopia-cpu-limit"
  metric_type        = "kubernetes.io/container/cpu/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

#### Step 2 — Apply

**Update**. The pod template changes (one restart) and the alert policy is created. About 5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# tcpSocket port 51515; liveness periodSeconds 20, failureThreshold 5
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~kopia-cpu-limit" \
  --format="table(displayName,enabled)"
```

*Verified on `App_GKE`*, Group 10, which calls the same Foundation code; not re-run on Kopia. The TCP probes themselves passed in the 2026-08-12 baseline.

#### Explore further

- For an external availability check, use a TCP uptime check you create yourself in **Monitoring
  → Uptime checks** against `$LB_IP` port 80; the module cannot create one.

#### Watch out for

- Do not switch the probes to HTTP: there is no unauthenticated path, so kubelet would restart a
  healthy server.

#### Revert

```hcl
liveness_probe = {
  enabled = true, type = "TCP", path = "/"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
alert_policies = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** run one-off Jobs in a controlled order, and a scheduled CronJob that checks the Kopia server answers.

**You will:** add two chained init Jobs · add a CronJob and run it on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. Kopia requires no default initialization; only provide jobs for custom data loading or migration tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy alongside Kopia (e.g., a Kopia repository maintenance/GC run — remote clients push their own snapshots on their own schedule and do not need a job here). |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside Kopia (e.g., sidecars, helper services). Removing an entry that has a persistent_volume deletes that disk with its data. |

**What applies here.** Kopia has **no default init job**: the start-up script does the
repository, user and ACL work itself on every boot. So `initialization_jobs` adds to nothing and
cannot drop anything. Repository maintenance is best run inside the server pod (Task 3), not from
a separate Job, because a Kopia repository expects one owner.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {
    name             = "lab-base"
    image            = "alpine:3.19"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 30; echo base done"]
    execute_on_apply = true            # Terraform WAITS for it
    needs_db         = false
    needs_secrets    = false
  },
  {
    name            = "lab-dependent"
    image           = "alpine:3.19"
    command         = ["sh", "-c"]
    args            = ["echo dependent start"]
    depends_on_jobs = ["lab-base"]
    needs_db        = false
    needs_secrets   = false
  }
]
cron_jobs = [{
  name     = "server-check"
  schedule = "0 3 * * *"               # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["curl -sk -D - -o /dev/null https://<service>:80/ | head -1"]
}]
```

Paste the value of `$SERVICE` in place of `<service>` (the Service's in-namespace name).

#### Step 2 — Apply

**Update**. Two Jobs and a CronJob are created; the apply waits about 30 s for `lab-base`. About
5 minutes.

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers
kubectl get cronjob "$SERVICE-server-check" -n "$NS"
kubectl create job lab-check-now --from=cronjob/"$SERVICE"-server-check -n "$NS"
kubectl wait --for=condition=complete job/lab-check-now -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-check-now            # HTTP/1.1 401 Unauthorized
```

*Verified on `App_GKE`*, Group 11, which calls the same Foundation code; not re-run on Kopia. The `401` line from inside the cluster is read from the baseline's healthy
response; the CronJob itself was not run on Kopia.

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and change its `args`: both Jobs now start in
  the same second. `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes
  Terraform wait for completion.
- `additional_services` adds a sibling Deployment and Service the Kopia pod can reach by an
  injected URL; Kopia has no use for one. *Code only on Kopia.*

#### Watch out for

- Delete manual Jobs you create (`kubectl delete job lab-check-now -n "$NS"`); the module does not
  manage them.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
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

*Verified on `App_GKE`*, Group 12, which calls the same Foundation code; not re-run on Kopia.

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

- A CI/CD pipeline builds from your repository's Dockerfile, replacing the module's Kopia wrapper; the repository must keep the start-up script (`entrypoint.sh`) or the server will not configure itself.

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

> **Objective:** mount the shared NFS share, prove a file survives a pod replacement, and see why Kopia does not need it.

**You will:** turn NFS on · write, restart, read · turn it off again.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** a Services_GCP NFS server.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod as a shared persistent volume. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**What applies here.** Kopia keeps nothing on a shared filesystem: its repository is in Cloud
Storage and its certificate on the `storage` mount. NFS is off by default and Redis is forced off
by the wrapper, so nothing depends on the NFS server. This lab only demonstrates the mount.
(`job_active_deadline_seconds`, which the reference lab sets here, is not passed on by this
module.)

#### Step 1 — Configure

```hcl
enable_nfs     = true
nfs_mount_path = "/mnt/nfs"
```

#### Step 2 — Apply

**Update** (not update-safe). The pod is recreated with the share mounted; with NFS on, the
inferred strategy becomes `Recreate`. About 5 minutes.

#### Step 3 — Verify

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /mnt/nfs
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /mnt/nfs/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /mnt/nfs/marker.txt     # lab13-marker
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo REDIS=$REDIS_HOST'   # empty: Redis is off
```

*Verified on `App_GKE`*, Group 13, which calls the same Foundation code; not re-run on Kopia.

#### Watch out for

- Do not point a Kopia client's repository at this share: the repository is the bucket.

#### Revert

```hcl
enable_nfs = false
```

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** understand the repository bucket, and add a bucket, customer-managed encryption and an extra GCS mount beside the module's own.

**You will:** read the `storage` bucket's layout · add a `scratch` bucket · enable CMEK · add an extra mount and read both mounts back.
**Time:** 25 min · **Cost:** small (a bucket, a KMS key) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create in addition to the Kopia storage bucket. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. The Kopia storage bucket is automatically added; use this for additional volumes. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption of container images in Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Maximum number of recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically delete untagged container images from Artifact Registry. (e.g., true)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

**What applies here.** `gcs-$SERVICE-storage` is both the Kopia repository (under `repository/`,
written by Kopia's own Cloud Storage client) and the GCS Fuse mount at `/var/lib/kopia` that holds
the certificate (`tls/`). Your `gcs_volumes` entries are added to that mount. Only an
entry named `storage` replaces it, so do not use that name: with another path, the certificate
would no longer be kept. *Read from the code.*

#### Step 1 — Configure

```hcl
create_cloud_storage   = true
storage_buckets        = [{ name_suffix = "scratch" }]   # -> gs://gcs-<service>-scratch
manage_storage_kms_iam = true                            # CMEK on the module's buckets
```

#### Step 2 — Apply

**Update** (not update-safe: `storage_buckets` and `manage_storage_kms_iam`). A bucket and possibly
a KMS key are created. About 5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# …-storage, …-backups, …-scratch
gcloud storage buckets describe "gs://gcs-$SERVICE-scratch" --format="yaml(default_kms_key,iamConfiguration.publicAccessPrevention)"
kubectl get pod -n "$NS" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls /var/lib/kopia/tls     # cert.pem key.pem
```

*Verified on `App_GKE`*, Group 14, which calls the same Foundation code; not re-run on Kopia. Kopia ignores the `scratch` bucket.

Now add an extra mount for the `scratch` bucket (keep the Step 1 settings) and choose **Update**:

```hcl
gcs_volumes = [{ name = "scratch", mount_path = "/mnt/scratch" }]
```

Read the mounts back:

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].volumeMounts[*]}{.name}{"  "}{.mountPath}{"\n"}{end}'
# storage  /var/lib/kopia   and   scratch  /mnt/scratch
```

*Code only:* that both mounts are present is read from the code, not tried on Kopia.

#### Explore further

- `gcloud storage du -s "gs://$BUCKET/repository/"` shows how much the repository holds;
  Kopia's deduplication keeps repeated snapshots small.

#### Watch out for

- **Never remove or rename the `storage` bucket**, and never delete objects under `repository/`
  or `tls/` by hand: the first is your backup data, the second your clients' pinned identity.
- `storage_buckets` entries are deleted with their contents when removed (`force_destroy`
  defaults to true).
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a
  Services_GCP foundation, whose shared registry owns its own policy.

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<service>-scratch
manage_storage_kms_iam = false
```

KMS keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** confirm that Kopia never gets Redis, whatever the form says.

**You will:** read the pod's environment for `REDIS_*` variables.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `redis_auth` | `""` | Yes | Redis authentication password. Not applicable to Kopia. Forwarded to foundation module for compatibility. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**What applies here.** The wrapper passes `enable_redis = false` to the foundation unconditionally,
and `redis_host` / `redis_port` are not passed on at all. Kopia has no use for Redis. `redis_auth`
is passed on but has nothing to act on with Redis off.

#### Step 1 — Configure

Nothing to change.

#### Step 3 — Verify

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv | grep -c "^REDIS_"'     # 0
```

*Read from the wrapper (`main.tf` sets `enable_redis = false`); code only on Kopia.*

#### Revert

Nothing to revert.

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** confirm there is no database, and see which database fields do nothing on Kopia.

**You will:** confirm there is no Cloud SQL database, user, proxy or database job · learn why this module's database guards do not fire.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — Kopia has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_mysql_plugins` | `false` | Yes | Enable MySQL plugins. Not referenced — Kopia has no SQL database. (e.g., false) |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not referenced — Kopia has no SQL database. |
| `enable_auto_password_rotation` | `false` | Yes | Enable automated database password rotation. Not applicable — Kopia has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation event. Not applicable — Kopia has no SQL database. |
| `db_password_env_var_name` | `""` | Yes | Additional env var to expose the database password. Not applicable — Kopia has no SQL database. |
| `db_name` | `"kopiadb"` | Yes | Not referenced — Kopia has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"kopiauser"` | Yes | Not referenced — Kopia has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** The Kopia configuration fixes `database_type = "NONE"`, so the foundation
creates no database, no user, no database password secret, no proxy sidecar and no database jobs.
`db_name`, `db_user`, `database_password_length` and the MySQL plugin fields have nothing to act
on; the `db_*_env_var_name` aliases would only copy the placeholder `DB_*` values the foundation
still injects. **The foundation's "needs a database" guards do not fire here:** they test the
foundation's own `database_type` input, which this wrapper does not pass (so it stays at the
foundation default `POSTGRES`), while the real engine comes from the Kopia configuration. Leave
`enable_auto_password_rotation` and `enable_cloudsql_volume` off rather than relying on a plan
error.

#### Step 1 — Configure

Nothing to change.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -o jsonpath='{.items[0].spec.containers[*].name}{"\n"}'   # no cloud-sql-proxy
kubectl get jobs,cronjobs -n "$NS"                                               # no db-* jobs
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv | grep -E "^DB_" | cut -d= -f1'
```

*Verified on Homepage_GKE (2026-11-18 representative run), the reference for a GKE module with no database; not re-run on Kopia.* There, too, the foundation still injected placeholder `DB_NAME`, `DB_USER`,
`DB_PORT=0` and empty `DB_HOST`/`DB_IP`; Kopia ignores them. That the guards do not fire is read
from the code (`App_GKE/validation.tf` tests `var.database_type`) — code only.

#### Watch out for

- **Do not change `database_type`**: the field is not passed on, and Kopia has no use for SQL.

#### Revert

Nothing to revert.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see how the foundation backs up a site without a database (here: a copy of the repository bucket), and keep a copy of the repository outside the deployment as well.

**You will:** confirm the `files-export` CronJob · see that the retention setting has nothing to remove here · copy the repository to a second bucket.
**Time:** 15 min · **Cost:** a second copy of the repository · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated backups (e.g., '0 2 * * *' for daily at 2am). Leave empty to disable. |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Enable automatic import of a backup during deployment. (e.g., false) |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"tar"` | Yes | Backup file format. (e.g., 'tar') |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`, a file name in the backups bucket. |

**What applies here.** With no database the foundation creates no `db-export` CronJob. A site
without one gets the CronJob `$SERVICE-files-export` instead, on `backup_schedule`. Kopia has no
disk of its own and no shared disk, only its `storage` bucket, so the job makes no archive: it
copies the bucket into `files/storage/` of `gcs-$SERVICE-backups`, one copy that each run brings
up to date and in which nothing is ever deleted. `backup_retention_days` has nothing to remove
here: the job removes old archives, and this site has none; the copy in `files/` is never pruned.
It is not a bucket lifecycle rule. `enable_backup_import = true` copies `files/storage/` back into
the `storage` bucket of a **new** site whose bucket is still empty (deploy it with
`deploy_application = false`, copy the folder `files/` into its backups bucket, then set
`deploy_application = true` and `enable_backup_import = true`); `backup_file` names no archive
here but must not be empty. `backup_uri` is not passed on. **Kopia's backups are the snapshots in
the `storage` bucket**, and the copy is in the same deployment: protect the bucket outside it.
*Read from the foundation's code (`App_GKE/files_backup.tf`); not run on Kopia.*

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # how long the backup job keeps archives (this site has none)
```

#### Step 2 — Apply

**Update**. Only the backup job's retention setting changes. About 2 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjobs -n "$NS"                                                        # …-files-export, no …-db-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

*Read from the foundation's code; not run on Kopia.*

**Protecting the repository.** Copy it to a bucket you own, outside the deployment, so deleting the
deployment cannot take it with it:

```bash
gcloud storage buckets create "gs://<your-copy-bucket>" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
gcloud storage rsync -r "gs://$BUCKET/repository" "gs://<your-copy-bucket>/repository"
```

The copy is Kopia-encrypted, so it is readable only with `REPO_PASSWORD`. Run Kopia's own
consistency check from your client before relying on it: `kopia snapshot verify`. *Code only.*

#### Watch out for

- The `storage` bucket — your backups — is **deleted with the deployment** (Task 6), and so is
  the backups bucket with its copy. Keep a copy outside it, and keep `REPO_PASSWORD` somewhere
  safe outside Secret Manager.

#### Revert

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** see that custom SQL scripts have no database to run against on Kopia.

**You will:** read why the feature does nothing here.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. Not applicable to Kopia (no SQL database). (e.g., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts. Not applicable to Kopia. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. Not applicable to Kopia. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user. Not applicable to Kopia. (e.g., false) |

Custom SQL scripts run against the app's Cloud SQL database, and Kopia has none. The foundation's
plan-time guard that would refuse this tests a `database_type` this wrapper does not pass (Lab 16),
so do not rely on it; and with no database the scripts Job is not created. Leave
`enable_custom_sql_scripts = false`. *Read from the code; not run.*

#### Revert

Nothing to revert.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** give Kopia's L4 load balancer a stable address, and understand why the Gateway cannot carry Kopia.

**You will:** confirm the reserved regional IP · rename it and see the address change · read what `enable_custom_domain = true` does to a Kopia client.
**Time:** 25 min · **Cost:** a regional static IP · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes. The 'nfsserver' tag is required when enable_nfs is true. (e.g., ['allow-ingress', 'nfsserver']) Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Enable custom domain configuration via Kubernetes Gateway API with SSL certificates. (e.g., false) |
| `application_domains` | `[]` | **No** | List of custom domains for the application (e.g., ['kopia.example.com']). |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP. Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate. |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only relevant when enable_cloud_deploy is true. (e.g., 'dev') |

**Two ways out of the cluster, and only one works for Kopia.**

- `enable_custom_domain = false` (what Task 1 set): the Service is an **L4 LoadBalancer**. It passes
  the TCP stream to the pod untouched, so the client's TLS session — and the gRPC inside it — ends
  at Kopia, which is what Kopia requires. With `reserve_static_ip = true` the address is a
  reserved regional IP that survives pod and Service changes.
- `enable_custom_domain = true` (the module default), and likewise `enable_cdn` or
  `enable_cloud_armor`: the foundation creates a **Gateway** — a global HTTPS load balancer with a
  Google-managed `nip.io` certificate — and turns the Service into `ClusterIP`. The Gateway ends
  TLS itself and sends plain HTTP/1.1 to the pod, while Kopia's port accepts only TLS. Read from
  the code, every client request through the Gateway fails, and there is no other external
  address. This is the same edge problem that ruled out a Cloud Run variant.

`application_domains` and `static_ip_name` (for the Gateway) and `gateway_backend_stage` (Cloud
Deploy) belong to the Gateway path. `network_tags` changes nothing on Autopilot.

#### Step 1 — Configure

```hcl
enable_custom_domain = false        # keep the L4 path
reserve_static_ip    = true         # the default: a reserved regional address
```

#### Step 2 — Apply

**Update** only if either value differs. About 3 minutes.

#### Step 3 — Verify

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.type}{" "}{.status.loadBalancer.ingress[0].ip}{"\n"}'
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,address,addressType,status)"        # a regional EXTERNAL address, IN_USE
curl -sk -o /dev/null -w "%{http_code}\n" "https://$LB_IP:80/"     # 401
```

*Verified on `App_GKE`*, Group 19, which calls the same Foundation code; not re-run on Kopia. The L4 path with Kopia's own TLS is the one recorded in the 2026-08-12 baseline.

#### Explore further

- **The Gateway, read-only.** If you switch `enable_custom_domain = true` on a deployment with no
  clients, the Service becomes `ClusterIP`, `LB_IP` stops answering, and a client pointed at the
  Gateway's `https://<a-b-c-d>.nip.io` cannot complete a session. The 2026-08-12 record lists
  Group 19 as PASS but does not record a client session through the Gateway. *Code only.* Switch
  back to `false` afterwards; the regional address is reserved again (a new IP), so update your
  clients' URL.

#### Watch out for

- `reserve_static_ip = false` gives an ephemeral address that can change when the Service is
  recreated; clients would need a new URL. The certificate fingerprint does not change with the
  address.

#### Revert

```hcl
enable_custom_domain = false
reserve_static_ip    = true
```

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** see why IAP cannot sit in front of Kopia, and the plan guard that fires without credentials.

**You will:** submit `enable_iap = true` without OAuth credentials and read the refusal.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none (read-through).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enable Identity-Aware Proxy (IAP) for authentication via Kubernetes Gateway. Requires enable_custom_domain or enable_cdn to be true. (e.g., false) |
| `iap_authorized_users` | `[]` | Yes | List of user emails authorized to access via IAP (e.g., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Yes | List of Google Groups authorized to access via IAP (e.g., ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Yes | OAuth client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth client secret for IAP. Required when enable_iap is true. |

**What applies here.** IAP works only on the Gateway path (Lab 19), which Kopia's clients cannot
use, and a `kopia` CLI client cannot perform a Google sign-in. Kopia's own access control — a
repository user per client with its own password, and the ACL the start-up enables — is the
authentication layer for this app. `iap_support_email` is declared but not passed on.

#### Step 1 — Configure

Submit, and read the plan error:

```hcl
enable_iap = true          # no client ID or secret
```

#### Step 2 — Apply

**Update**. The plan fails with *"When enable_iap is true, both iap_oauth_client_id and
iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the
application is exposed without authentication."* (this module's own `validation.tf`). Nothing
changes.

#### Step 3 — Verify

The deployment's last operation shows the plan failure, and Kopia still answers
`curl -sk -o /dev/null -w "%{http_code}\n" "https://$LB_IP:80/"` with 401. *Read from the code; the
2026-08-12 record lists Group 20 as PASS without detail.*

#### Revert

```hcl
enable_iap = false
```

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** see why Cloud Armor and CDN cannot protect Kopia, and what protects it instead.

**You will:** read what these settings would do to the Kopia path.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none (read-through).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. Requires enable_custom_domain to be true or service_type to be 'LoadBalancer'. |
| `admin_ip_ranges` | `[]` | Yes | Admin CIDR ranges allowed for privileged access. (e.g., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enable Cloud CDN via GCPBackendPolicy. (e.g., false) |

**What applies here.** Cloud Armor attaches to the Gateway's backend, and `enable_cloud_armor =
true` (or `enable_cdn = true`) switches the Gateway on — which moves Kopia off its working L4 path
(Lab 19). Its WAF rules inspect HTTP requests, and Kopia's traffic is TLS that only the pod can
decrypt. CDN would cache nothing useful. `admin_ip_ranges` only feeds the Armor policy;
`cloud_armor_policy_name` is not applied. Leave all four at their defaults.

What protects Kopia instead: the repository user and password per client (Task 3), the ACL the
start-up enables, the encryption of everything in the bucket with `REPO_PASSWORD`, and the
NetworkPolicy of Lab 6 for traffic inside the cluster.

#### Step 3 — Verify

```bash
kubectl get gcpbackendpolicy,gateway -n "$NS"      # none on the L4 path
```

*Read from the code; the 2026-08-12 record lists Group 21 as PASS without detail.* Cloud Armor
itself: *Verified on `Odoo_GKE`*, Group 21, which calls the same Foundation code; not re-run on Kopia.

#### Revert

Nothing to revert.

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

*Verified on `App_GKE`*, Group 22, which calls the same Foundation code; not re-run on Kopia.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # the restart reads the Kopia secrets again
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

1. **Inspect the workload:**

   ```bash
   kubectl get deploy,sts,pods,hpa,svc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers
   ```

2. **Give each backup source its own repository user.** Clients should not share `admin@kopia`.
   Add a user from inside the server pod (the pod is connected to the repository):

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- \
     kopia server users add "backup-host-1@kopia" --user-password="<a-strong-password-you-choose>"
   kubectl exec -n "$NS" "$WL" -c "$APP" -- kopia server users list
   ```

   The new client connects with that password and `--override-username=backup-host-1
   --override-hostname=kopia`. Kopia's default ACL gives each `user@host` access to its own
   hostname's snapshots. A running server picks up new users after a refresh delay; a pod restart
   applies them at once. *Code only.*

3. **Repository maintenance** runs from inside the server pod, which owns the repository:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- kopia maintenance info
   kubectl exec -n "$NS" "$WL" -c "$APP" -- kopia maintenance run
   ```

4. **Upgrade Kopia** with `application_version` (Lab 3). The start-up steps run again; the
   repository and the certificate are untouched, so clients keep their fingerprint. Use
   `deployment_strategy = "Recreate"` (Lab 6) so two servers never overlap.

5. **Restart** to pick up a changed `ADMIN_PASSWORD` or a re-pushed image:
   `kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — the start-up script's `[cloud-entrypoint]` lines, then Kopia's own server log:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter: `resource.type="k8s_container" AND resource.labels.namespace_name="<your-namespace>"`.

2. **Monitoring** — with `support_users` set (Lab 2), the GKE dashboard and the CPU and memory
   alerts appear. Snapshot uploads are CPU-bound; restarts show in **Kubernetes Engine →
   Workloads**. Do not enable the HTTP uptime check (Lab 10).

3. **Repository size** — `gcloud storage du -s "gs://$BUCKET/repository/"`.

---

## Task 5 — Troubleshoot & debug [Manual]

- **Pod not Ready / CrashLoopBackOff.** `kubectl describe pod -n "$NS" <pod>` and
  `kubectl logs -n "$NS" <pod> -c "$APP" --previous`. The start-up script exits if
  `ADMIN_PASSWORD`, `REPO_PASSWORD` or `KOPIA_GCS_BUCKET` is empty, and if creating the repository,
  the user or the ACL fails; the log names the step. A repository create that fails usually means
  the workload service account cannot write the bucket.
- **`PermissionDenied: access denied` from a client.** You connected with `ADMIN_PASSWORD`, or as a
  user/host the server does not know. Disconnect (`kopia repository disconnect`) and reconnect with
  `REPO_PASSWORD` and `--override-username=admin --override-hostname=kopia` (Task 2).
- **Client connection refused or times out.** Use `https://<LB_IP>:80` — port 80, HTTPS. Check the
  Service is a `LoadBalancer` (`kubectl get svc -n "$NS"`); if it is `ClusterIP`, the Gateway is on
  (Lab 19).
- **Certificate fingerprint mismatch.** The certificate changed: the `tls/` objects were deleted,
  the PVC was switched on or off (Lab 7), or you are pointing at another deployment. Recompute `FP`
  and re-pin every client.
- **Two servers at once during an update.** The default strategy is `RollingUpdate`; set
  `deployment_strategy = "Recreate"` (Lab 6).
- **A setting "applied" but nothing changed.** The `quota_*` sizes (Lab 8), and the fields in the
  Appendix's not-forwarded list.
- **Image build failed.** **Cloud Build → History**; the workload keeps its previous image.

---

## Task 6 — Tear down [Automated]

**Deleting the deployment deletes the `storage` bucket — your repository and every snapshot in
it.** Copy the repository out first (Lab 17) if you need it, and keep `REPO_PASSWORD`.

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete
runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a
deployment is stuck and the RAD platform can no longer manage it, use **Purge** instead (from the
same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the
cloud resources. Delete removes the Kubernetes workload and namespace, the two Kopia secrets, the
buckets, the static IP and the monitoring objects. Resources owned by **Services_GCP** (the VPC,
GKE cluster, registry, NFS server) are not removed.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-kopia-key` | `gcloud secrets delete lab-kopia-key --project="$PROJECT"` |
| Lab 7 | The PVC `data-$SERVICE-0` if you did not delete it | `kubectl delete pvc "data-$SERVICE-0" -n "$NS"`, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Job `lab-check-now` | Removed with the namespace |
| Lab 14 | KMS keyring and `storage-key` | Cannot be deleted; unused keys cost little |
| Lab 17 | Your repository copy bucket | Keep it, or `gcloud storage rm -r "gs://<your-copy-bucket>"` |
| Your workstation | The client's repository connection | `kopia repository disconnect` |

After deletion, confirm:

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

---


## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

**Declared but not forwarded by this wrapper.** `main.tf` never passes these on, so in this module
they have no effect whatever the row says: `application_description` (use `description`),
`container_image_source`, `container_image`, `container_port` (Kopia is fixed at 51515),
`container_resources` (use `cpu_limit` / `memory_limit`), `container_protocol`,
`container_build_config`, `cloudsql_volume_mount_path`, `iap_support_email`, `network_name`,
`enable_multi_cluster_service`, the seven `quota_*` sizes, `database_type`, `sql_instance_name`,
`sql_instance_base_name`, `prereq_gke_subnet_cidr`, `prereq_gke_master_cidr_override`,
`application_database_name`, `application_database_user`, `enable_postgres_extensions`,
`postgres_extensions`, `enable_topology_spread`, `topology_spread_strict`,
`binauthz_evaluation_mode`, `explicit_secret_values`, `scripts_dir`, `backup_uri`, `enable_redis`,
`redis_host`, `redis_port`, `job_execution_wait_timeout`, `extra_service_ports` and
`job_active_deadline_seconds`. Conversely `backup_file` **is** forwarded although its row says it
is not (it is read only by a database import).

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. (e.g., "Kopia GKE: Deploy a Kopia backup repository server on GKE Autopilot.") |
| `module_documentation` | see `variables.tf` | **No** | The URL to the module documentation. |
| `module_dependency` | `["Services_GCP"]` | **No** | Specify the names of the modules this module depends on in the order in which they should be deployed. (e.g., ["Services_GCP"]) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Specify the module services. |
| `credit_cost` | `75` | **No** | Specify the module cost. (e.g., 50) |
| `require_credit_purchases` | `false` | **No** | Set to true to require credit purchases to deploy this module. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Set to true to enable the module to be available to all platform users. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | The Service Account used by terraform to create resources in the destination project. (e.g., "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `application_description` | `"Kopia on GKE Autopilot"` | Yes | Brief description of the application's purpose. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. Use 'prebuilt' to deploy an existing image URI directly, or 'custom' to build the image from source. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image` | `""` | Yes | Image URI. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_port` | `51515` | Yes | TCP port that the Kopia container listens on. For Kopia this is always 51515 (Kopia's native server port, set via Kopia_Common); this variable is not forwarded to App_GKE and has no effect. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits for the Kopia container. When set, overrides cpu_limit and memory_limit. Example: &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Not referenced — setting this variable has no effect on deployment in this application module. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not referenced — Kopia has no Cloud SQL database. |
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
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — Kopia has no SQL database; the database_type is fixed to NONE by Kopia_Common. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance. Not referenced — Kopia has no SQL database. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced — Kopia has no SQL database. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_database_name` | `"kopiadb"` | Yes | Database name for Cloud SQL. Not referenced — Kopia has no SQL database. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"kopiauser"` | Yes | Database user for Cloud SQL. Not referenced — Kopia has no SQL database. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `enable_postgres_extensions` | `false` | Yes | Enable PostgreSQL extensions. Not referenced — Kopia has no SQL database. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not referenced — Kopia has no SQL database. |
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
| Lab 3 — Application Identity | Rename what operators see, pin the Kopia release, and learn which identity fields are immutable |
| Lab 4 — Runtime & Scaling | See why Kopia runs exactly one pod, and which size settings reach a running pod |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Stop two Kopia servers overlapping during a rollout, and add a NetworkPolicy without cutting off clients |
| Lab 7 — StatefulSet / PVC | Move the TLS certificate onto a per-pod disk, see why that changes the fingerprint, and move it back |
| Lab 8 — Resource Quota | Create the namespace ResourceQuota and see which of its sizes this module lets you set |
| Lab 9 — Reliability | See why a single-server Kopia gets no PodDisruptionBudget, and what a node upgrade does to it |
| Lab 10 — Observability | Tune Kopia's TCP probes, see why an HTTP uptime check cannot work here, and add a custom alert |
| Lab 11 — Workload Automation | Run an ordered pair of init Jobs and a scheduled CronJob that checks the Kopia server is answering |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share, prove a file survives a restart, and see why Kopia does not need it |
| Lab 14 — Cloud Storage | Read the repository bucket, and add a bucket, an extra GCS mount and CMEK |
| Lab 15 — Redis Cache | Confirm the wrapper keeps Redis off whatever the form says |
| Lab 16 — Database Backend | Confirm there is no database, and see which database fields do nothing here |
| Lab 17 — Backup & Maintenance | See why the foundation's database backup has nothing to do here, and protect the repository bucket instead |
| Lab 18 — Custom SQL Scripts | See that custom SQL scripts have no database to run against |
| Lab 19 — Access & Networking | Give the L4 load balancer a stable reserved IP, and understand why the Gateway cannot carry Kopia |
| Lab 20 — Identity-Aware Proxy | See why IAP cannot sit in front of Kopia, and the plan guard that fires without credentials |
| Lab 21 — Cloud Armor & CDN | See why Cloud Armor and CDN cannot protect Kopia, and what protects it instead |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
