---
title: "UrBackup on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy UrBackup on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# UrBackup on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/UrBackup_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the image
build, the first deploy, the load-balancer addresses and the Gateway certificate; each feature lab
5–40 minutes; every lab end to end about 7–8 hours.

UrBackup is an open-source client/server network backup system: UrBackup client agents on
Windows, Linux or macOS machines send file-level and disk-image backups to an UrBackup server,
which deduplicates them with hardlinks and offers a web management UI. The **UrBackup on GKE
Autopilot** module deploys the UrBackup **server** only. It builds a thin wrapper image with Cloud
Build (`FROM uroni/urbackup-server:<URBACKUP_VERSION>`; `application_version = "latest"` is mapped
to the tag `2.5.x`) whose only change is a patch to the upstream entrypoint so client backup data
is written to `/var/urbackup/backups` instead of the image's separate `/backups` volume. It runs as
a single-replica **StatefulSet** on the shared GKE Autopilot cluster with one **200 GiB HDD
persistent disk** (`rad-hdd-rwo` StorageClass) mounted at **`/var/urbackup`** — so the server's own
SQLite database *and* every client's backup data live on that one block disk. There is **no Cloud
SQL database** (`database_type = "NONE"`), no Cloud SQL proxy, no NFS and no Redis.

UrBackup's clients speak their own protocol on several ports, which the foundation's single-port
Service cannot express, so the module adds two Kubernetes `LoadBalancer` Services of its own next
to the foundation-managed one:

| Service | Type | Ports | Purpose (from the module code) |
|---|---|---|---|
| `<service>` (foundation) | `ClusterIP` | 80/TCP → container port 55414 | Backend of the Gateway (`https://<ip-with-dashes>.nip.io`) |
| `<service>-client-ports` | `LoadBalancer`, ephemeral IP | 55413/TCP, 55414/TCP, 55415/TCP | FastCGI backend, plain-HTTP web UI, internet-mode client transfer |
| `<service>-client-discovery` | `LoadBalancer`, ephemeral IP | 35622/UDP, 35623/UDP | LAN client discovery |

The TCP and UDP ports are split because one GCP L4 load balancer cannot mix protocols. The
UrBackup-specific pieces — the wrapper Dockerfile, the `PUID`/`PGID`/`TZ` environment, the probes
and the two extra Services — come from the module and its shared UrBackup application
configuration; everything else (networking, jobs, security and monitoring) comes from the App_GKE
foundation. UrBackup has **one secret**: the first password of the user `admin`, which the
container creates before the site is public.

This lab is about operating the **GKE module and the Google Cloud platform**, not UrBackup's own
backup policies. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as the UrBackup administrator and (optionally) connecting a real client. Everyone does
  this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Two groups (database, custom SQL) have
  nothing to act on because there is no database; their labs explain why and show the guards.
  Lab 23 covers the UrBackup-only settings (client-facing addresses, `PUID`/`PGID`, timezone).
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
| Task 1 | 1 | Deploy UrBackup with defaults, find every resource it created, including the two client-facing load balancers, and sign in as the administrator | 45–60 min | Baseline (200 GiB HDD disk, two L4 LBs, a Gateway) | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the UrBackup pod, see why it must stay at one replica, and learn which runtime settings take effect only at creation | 20 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Lock the namespace down with a NetworkPolicy, see what it means for the client-facing load balancers, and tune shutdown and rollout timing | 25 min | No | Service mesh / multi-cluster need platform features (optional) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Read the StatefulSet and `/var/urbackup` disk the baseline already has, and **prove** UrBackup's data survives a pod replacement | 25 min | No (the baseline disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota, and see which quota sizes this module lets you set | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica UrBackup gets no PodDisruptionBudget, and what the zone-spread settings do here | 10 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Read the TCP probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share, prove files survive a restart, and see why UrBackup must not keep its data there | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Mount UrBackup's optional bucket with GCS Fuse, write to it as the app user, and see why backups never go there | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See that Redis is switched off in this module whatever you set | 5 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand UrBackup's "no database" configuration, and why the plan-time guards that normally keep it consistent do not fire here | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See how the scheduled files backup covers this site without a database, and how to protect the `/var/urbackup` disk with a snapshot of your own | 15 min | No | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See why custom SQL scripts have nothing to run against on UrBackup, and why the plan does not refuse them | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway the web UI is published through by default, its `nip.io` certificate and health check, and add your own domain | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the Gateway with IAP — and see that the client load balancer still bypasses it | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF to the Gateway, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |
| [Lab 23](#lab-23--module-settings-group-23) | 23 | Pin the client-facing addresses to reserved static IPs, and set the `PUID`/`PGID` and timezone UrBackup runs with | 25 min | Yes (two regional static IPs while reserved) | None |

## Objectives

By the end of this lab you will be able to:

- Deploy UrBackup from the RAD platform, sign in as its administrator, and locate every resource it
  provisions in the cluster and the project — including the two client-facing load balancers.
- Explain which address a backup client uses, which ports it reaches, and why UrBackup's database
  and backup data both live on one block disk.
- Prove that UrBackup's data survives a pod replacement.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, Service, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact Registry, and shared
  service accounts this module depends on). You do not need to deploy this yourself first — the
  platform automatically detects whether it already exists in the target project and provisions
  it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**, regional `DISKS_TOTAL_GB` quota for one
  200 GiB HDD disk, and room in the `IN_USE_ADDRESSES` quota for the two client load
  balancers plus the Gateway address.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Compute
  Engine addresses and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation. Optional, for an end-to-end check: **a machine you
  can install the UrBackup client on** (Windows, Linux or macOS).

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="urbackup"           # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="sts/$SERVICE"                   # UrBackup runs as a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Run the derived-name block again after Task 1, once the namespace exists. More variables come
from the running deployment and are set in Task 1: `HOST` and `URL` (the Gateway's HTTPS
hostname) and `CLIENT_IP` / `DISCOVERY_IP` (the two client load balancers).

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

What the defaults give you: one UrBackup pod (1 vCPU / 1 GiB limits, `cpu_limit` and
`memory_limit`) and exactly one replica (`min_instance_count = max_instance_count = 1`); a
**StatefulSet** (because `stateful_pvc_enabled = true`) with a **200 GiB `rad-hdd-rwo` (HDD) disk at
`/var/urbackup`**; no database, no Cloud SQL proxy, no NFS and no Redis (`database_type = "NONE"`,
`enable_nfs = false`, Redis hard-wired off); the foundation Service as `ClusterIP`; the two
UrBackup client Services (`-client-ports`, `-client-discovery`) as `LoadBalancer`s with ephemeral
external IPs; a Gateway with a reserved global IP, a Google-managed certificate and a
`<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); a PodDisruptionBudget
setting (skipped at one replica, see Lab 9); and buckets `gcs-<service>-storage` (UrBackup's
optional bucket, **not mounted**) and `gcs-<service>-backups`. One Secret Manager secret holds
the first administrator password.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **UrBackup (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`. Review `stateful_pvc_size` (Lab 7): the 200 GiB default must hold every client's retained backups, and for a lab you may want it smaller — set it **now**, because a StatefulSet's disk size is fixed when the disk is created. Keep every other default and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   wrapper image with Cloud Build (`FROM uroni/urbackup-server:2.5.x` for the `latest` default),
   creates the namespace, the buckets and the first administrator password secret, then the StatefulSet (whose PVC is created with it), the
   Gateway, and the two client Services. UrBackup creates its SQLite database on first start;
   there is no setup job. The module does not wait for the client load balancers to get their
   addresses (`wait_for_load_balancer = false`), so the apply can finish while they still show
   `<pending>`.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources are
   > registered. The platform's create pipeline runs a second, Kubernetes-aware apply
   > automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy -n "$NS"
   ```

   Expect a StatefulSet `$SERVICE` with one pod `$SERVICE-0` (`1/1` — no proxy sidecar), a PVC
   of 200Gi with StorageClass `rad-hdd-rwo`, three Services (`$SERVICE` of type `ClusterIP`,
   `$SERVICE-client-ports` and `$SERVICE-client-discovery` of type `LoadBalancer`), and a Gateway
   `${PREFIX}-gateway`.

4. Find the addresses. The deployment's **Outputs** show `service_url` (the Gateway hostname);
   the client load balancers are read from their Services:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export CLIENT_IP=$(kubectl get svc "$SERVICE-client-ports" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   export DISCOVERY_IP=$(kubectl get svc "$SERVICE-client-discovery" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   echo "$URL  clients=$CLIENT_IP  discovery=$DISCOVERY_IP"
   ```

   If `CLIENT_IP` or `DISCOVERY_IP` is empty, the load balancer is still being created (or the
   project is out of address quota — check `kubectl describe svc` for events). Without pinned
   addresses (Lab 23) both IPs are ephemeral: they change if the Service is ever recreated, and
   every client configured with the old one stops reaching the server.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** UrBackup's probes are **TCP** checks on port 55414 (the module's comment says
   UrBackup's HTTP health semantics were not verified, so TCP is the conservative choice), and the
   Gateway health check mirrors them. A Ready pod therefore proves only that the web server
   accepts connections. Read the probe and check the web UI answers through both paths:

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.containers[0].livenessProbe}{"\n"}'   # tcpSocket port 55414
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                          # through the Gateway (HTTPS)
   curl -s -o /dev/null -w "%{http_code}\n" "http://${CLIENT_IP}:55414/"       # through the client load balancer (plain HTTP)
   ```

   Expect an HTTP status from each (the module records no measured status code, so none is
   quoted here). *Not measured on UrBackup: the 2026-08-12 baseline was parked before any
   endpoint reading.*

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers (recorded on UrBackup in our tests), and the
   > certificate up to an hour. Meanwhile reach the pod through a port-forward:
   > `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, then open `http://localhost:8080/`.

2. **Check what UrBackup was told and where it writes:**

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'for v in PUID PGID TZ DB_HOST REDIS_HOST NFS_SERVER_IP; do echo "$v=$(printenv $v)"; done'
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /var/urbackup/backupfolder     # /var/urbackup/backups
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -ln /var/urbackup              # backups/ owned by uid/gid 1000
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /var/urbackup               # the 200G block disk
   ```

   Expected: `PUID=1000`, `PGID=1000`, `TZ=Etc/UTC`, `REDIS_HOST` and `NFS_SERVER_IP` empty;
   `backupfolder` naming `/var/urbackup/backups` (written by the patched entrypoint on every boot);
   and `/var/urbackup` on its own block device. Per the Homepage_GKE "no database" coverage note,
   the foundation may still inject empty or placeholder `DB_*` variables; UrBackup ignores them.

3. **Sign in as the administrator.** At its start, before the site is public, the container creates
   the user `admin` with a generated password. The deployment's **Outputs** show
   `admin_password_secret`, the name of the Secret Manager secret that holds it:

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Open `$URL` in a browser and sign in as `admin` with that password. You can then change it in
   UrBackup. The client load balancer also publishes the web UI on `http://$CLIENT_IP:55414` with
   no IAP or Cloud Armor in front (see Lab 20).

4. **(Optional) Connect a real client.** Install the UrBackup client on a test machine and
   configure it as an *Internet client* pointing at `$CLIENT_IP` (port 55415 is the
   internet-mode transfer port this module exposes), using the client name and key the server's
   web UI gives you when you add an internet client. Run a backup and confirm it appears under
   **Backups**, then check it landed on the disk:

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- du -sh /var/urbackup/backups
   ```

   LAN discovery on 35622–35623/UDP relies on broadcast inside a local network; across the
   internet use the internet-client setting. *Code only: no client round trip has been recorded
   on this module.*

5. **See what the baseline provisioned:**

   ```bash
   kubectl get svc -n "$NS" -o wide                                             # three Services, ports as in the Overview table
   kubectl get pvc -n "$NS" -o custom-columns=NAME:.metadata.name,SIZE:.spec.resources.requests.storage,CLASS:.spec.storageClassName
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud compute forwarding-rules list --project="$PROJECT" --format="table(name,IPAddress,IPProtocol,portRange)" | grep -E "TCP|UDP"
   ```

   Expect the `storage` and `backups` buckets (neither is mounted), and two L4 forwarding rules
   for the client Services — one TCP, one UDP.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Identity (Group 2)

> **Objective:** Send monitoring alerts to named people and apply cost-attribution labels to every resource the module creates.

**You will:** add `support_users` and see the notification channels, default alerts and GKE dashboard appear · add `resource_labels` and confirm they land on an **already existing** namespace, StatefulSet and bucket.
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

Click **Update**. Expect notification channels, two alert policies and a dashboard to be **created**, and labels to be **updated in place** on the namespace, StatefulSet, Services and buckets. Nothing is replaced. ~5 minutes.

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `App_GKE Application - GKE Dashboard (…)`. Google sends a verification email to new notification addresses. *Verified on `App_GKE`, Group 2; not re-run on UrBackup.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) to see request and CPU panels move.

#### Watch out for

- Labels must be lowercase keys/values (GCP label rules). An invalid label fails the apply on the first GCP resource that rejects it.
- `support_users` is for alerting only. Access to the web UI is controlled by UrBackup's own admin account and, on the Gateway only, by IAP (Lab 20) — not by this list.
- The two UrBackup client Services carry the module's common labels (`application`, `tenant`, `module = urbackup-gke`, plus your `resource_labels`) from the module's own code; check them with `kubectl get svc "$SERVICE-client-ports" -n "$NS" --show-labels`. *Code only.*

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
| `application_name` | `"urbackup"` | **No** | Application name used in resource naming. Must start with a letter and contain only lowercase letters, numbers, and hyphens (1-20 characters). (e.g., "urbackup") |
| `application_version` | `"latest"` | Yes | UrBackup server Docker image version tag. Use 'latest' for the most recent stable release, or pin to a specific version (e.g. '2.5.x') for reproducible deployments. (e.g., 'latest', '2.5.x') |
| `description` | see `variables.tf` | Yes | Brief description of the UrBackup deployment's purpose. Populates the GKE workload description and platform documentation. (e.g., 'Network backup server, block-PVC-backed') |
| `application_display_name` | `"UrBackup"` | Yes | Human-readable application name for display purposes. (e.g., "UrBackup") |

#### Step 1 — Configure

```hcl
application_display_name = "UrBackup (lab)"                    # shows up in the dashboard title
description              = "UrBackup lab deployment"           # passed into the application config as its description
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "UrBackup (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Expected: the dashboard title contains `UrBackup (lab)`; the workload is still `$SERVICE`. *Verified on `App_GKE`, Group 3; not re-run on UrBackup.*

`description` (this module's name for the description field) is passed to the shared UrBackup
configuration as the application's `description`; it is documentation, and nothing in the
running pod changes. The 2026-08-12 baseline applied Group 3.

#### Explore further

- **Version bump:** set `application_version` to an exact tag of `uroni/urbackup-server`. It is passed to the wrapper build as `URBACKUP_VERSION` (not `APP_VERSION`, which the foundation sets itself); `latest` is mapped to `2.5.x`, so with the default you never actually get the upstream `latest` tag. Watch **Cloud Build → History** for the build, then confirm the new image: `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. The pod is replaced and UrBackup opens the database on `/var/urbackup` with the new version — snapshot the disk first (Lab 17).

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. A tag that does not exist fails the build and the workload keeps the previous image.
- UrBackup runs as a single-replica StatefulSet, so a version rollout has a brief outage while the old pod stops and releases the disk before the new one starts. Clients retry on their own schedule.
- The wrapper build fails on purpose if the upstream entrypoint no longer contains the two lines it patches (the Dockerfile `grep -q` checks); a new upstream tag can therefore fail the build rather than silently write backups off the disk.

#### Revert

```hcl
application_display_name = "UrBackup"
description              = "<the default shown in the settings table>"
application_version      = "latest"      # only if you bumped it; triggers another build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size the UrBackup pod, understand why it must stay at one replica, and learn which runtime settings are applied only when the workload is created.

**You will:** read the runtime settings back · lengthen the Gateway backend timeout · change `cpu_limit`/`memory_limit` and see the pod replaced · see why a second replica is ruled out.
**Time:** 20 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created without deploying the actual GKE workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. VPA automatically optimizes resource requests. (e.g., false) |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas to keep running at all times. Defaults to 1 (NOT scale-to-zero) — UrBackup's real clients are remote PCs that dial in on their OWN backup schedule (often unattended, at arbitrary times), so a scaled-to-zero server would silently miss check-ins rather than serving a slow cold-start page. Must be less than or equal to max_instance_count. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed to run concurrently. Hard-capped at 1 in practice — UrBackup's embedded SQLite database and hardlink-based deduplication do not support multiple concurrent server instances against the same data. Must be greater than or equal to min_instance_count. (e.g., 1) |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). Maximum time a request can take. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod. UrBackup does not use Cloud SQL — this should remain false unless you are running a custom sidecar alongside UrBackup. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the UrBackup container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Cloud SQL Auth Proxy image tag. Not applicable — UrBackup has no Cloud SQL database. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to the UrBackup container. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to the UrBackup container. (e.g., '512Mi', '1Gi') |

#### Step 1 — Configure

```hcl
timeout_seconds = 600           # Gateway backend timeout — long web-UI requests (browsing a big backup)
cpu_limit       = "2000m"       # the pod is replaced with this size (see Verify)
memory_limit    = "2Gi"
```

#### Step 2 — Apply

**Update**. The backend timeout is updated on the Gateway policy, and the pod is replaced with the
new size: the old pod stops before the new one starts, so expect a short gap. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Expected: the resource columns show the sizes you set (`2` CPU / `2Gi`; Autopilot can round a size
up to one it allows): the pod is replaced with the new size. *The new size is read from the code
(`App_GKE/container_sizes.tf`); the rest is verified on `App_GKE`, Group 4; not re-run on UrBackup.* The 2026-08-12
UrBackup baseline applied Group 4 but recorded no resource
reading.

**The UrBackup sizing.** `cpu_limit` (default `1000m`) and `memory_limit` (default `1Gi`) are
this module's own sizing inputs: the shared UrBackup configuration turns them into the container
limits and leaves the requests unset, so Autopilot sets requests equal to the limits. Changing them
replaces the pod; a backup that is running then is interrupted. The generic `container_resources`
object is declared in Group 0 but
not forwarded by this module. Image backups and many concurrent clients use more CPU and memory
than the defaults; size for your fleet, and measure with `kubectl top pod -n "$NS"`.

**One replica only.** `max_instance_count = 1` is not a cost cap here: UrBackup's SQLite database
and hardlink deduplication on the one disk do not support two server processes, and a
`ReadWriteOnce` disk can only be attached to one pod anyway. `min_instance_count = 1` keeps the
server up because clients connect on their own schedule.

#### Explore further

- `enable_vertical_pod_autoscaling = true` (with `min_instance_count = 1`) replaces the HPA with a
  VPA that resizes the pod by recreating it — read its recommendation with
  `kubectl get vpa -n "$NS"` before trusting it. *Code only on UrBackup.*
- `container_image_source` and `container_image` are declared in Group 0 but **not forwarded**:
  the shared UrBackup configuration always builds the wrapper image, which is required — without
  its entrypoint patch backups would be written to `/backups`, off the persistent disk.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- The container port is fixed at 55414 by the shared UrBackup configuration (the `container_port`
  variable is declared but not forwarded). Leave `enable_cloudsql_volume = false`: there is no
  database for the proxy. `cloud_sql_proxy_version` has nothing to act on.
- `max_instance_count` above 1 is not blocked by any plan-time check in this module. Do not try
  it: a second pod cannot attach the `ReadWriteOnce` disk.

#### Revert

```hcl
timeout_seconds = 300
cpu_limit       = "1000m"
memory_limit    = "1Gi"
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Static environment variables for the UrBackup container as key-value pairs. (e.g., &#123; URBACKUP_LOGLEVEL = "info" }) |
| `secret_environment_variables` | `{}` | Yes | Environment variables from Secret Manager. Map environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created or updated before proceeding with dependent operations. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. (e.g., '2592000s' for 30 days) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/"     # placeholder replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/ / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

A pod that is `Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. UrBackup ignores the `LAB_*` variables; they only demonstrate delivery. UrBackup's only module secret is `ADMIN_PASSWORD`, the first administrator password. Environment variables you add here are merged after `PUID`/`PGID`/`TZ`, so a `PUID` key here overrides Lab 23's `urbackup_puid`. *Verified on `App_GKE`, Group 5; not re-run on UrBackup.* The 2026-08-12 UrBackup baseline applied Group 5.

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

> **Objective:** isolate the UrBackup namespace with a NetworkPolicy, see what it does to the client-facing load balancers, and tune shutdown and rollout timing.

**You will:** enable network segmentation; prove the web UI still serves through the Gateway; check the client load balancer before and after; tune grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh — both optional and not required for this lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"ClusterIP"` | **No** | Kubernetes Service type for the Foundation-MANAGED Service (the single container_port=55414 web UI only). Defaults to 'ClusterIP' — UrBackup_GKE provisions its OWN dedicated multi-port LoadBalancer Service (urbackup.tf) covering the web UI plus the three additional raw backup-protocol ports (55413, 55415, 35622-35623/udp) that Cloud Run/App_GKE's standard single-port pattern cannot express, so that Service is the sole external entry point real clients need — leaving this one as ClusterIP avoids provisioning (and paying for) a second, redundant external IP. A ClusterIP backend still works fine as a Gateway API backendRef if enable_custom_domain is used for the web UI over a friendly hostname. Set to 'LoadBalancer' only if you want the web UI reachable on its OWN separate IP in addition to the multi-port Service. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Use 'StatefulSet' (recommended for UrBackup, and the automatic default once stateful_pvc_enabled = true) for stable pod identity and orderly restarts, or 'Deployment' for stateless operation. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating. Increase to allow UrBackup to finish flushing in-flight client backup transfers. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation. (e.g., false) |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment. Leave empty to auto-generate from application_name and tenant_id. (e.g., 'urbackup-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. (e.g., 'None' or 'ClientIP') |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target GKE cluster. (e.g., 'primary') Not shown in the form: this setting has no effect; the platform finds the cluster by itself. |
| `prereq_subnet_cidr_override` | `""` | **No** | Override for the inline VPC primary subnet CIDR. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Override for the inline GKE pod secondary range CIDR. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Override for the inline GKE service secondary range CIDR. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 120     # let an in-flight client transfer flush before SIGKILL
deployment_timeout               = 2400    # first boots and big images take time
```

Before applying, record that a client can reach the server today:

```bash
curl -s -m 10 -o /dev/null -w "%{http_code}\n" "http://${CLIENT_IP}:55414/"
```

#### Step 2 — Apply

Creates one NetworkPolicy; the pod template changes (grace period), so the UrBackup pod is replaced (its data stays on the PVC). 5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The web UI still serves through the Gateway: its traffic arrives from Google's proxy ranges
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 120

# ...but the client load balancer is an L4 load balancer that keeps the caller's own IP
curl -s -m 10 -o /dev/null -w "%{http_code}\n" "http://${CLIENT_IP}:55414/"
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges (`35.191.0.0/16`, `130.211.0.0/22`, `35.235.240.0/20`), DNS and Google APIs. It has a
"from anywhere" rule **only for the container port and only when the foundation Service is a
`LoadBalancer` or `NodePort`** (`App_GKE/network_policy.tf`, Rule 4). UrBackup's foundation Service
is `ClusterIP`, and the client ports live on the module's own Services, so **from the code, every
backup-client port (55413, 55414, 55415/TCP and 35622–35623/UDP) is dropped once segmentation is
on**, while the pod stays Ready and the web UI keeps working through the Gateway. Even with
`service_type = "LoadBalancer"` only 55414 would be allowed. The last `curl` above is how you see
it: compare it with the reading you took before applying. *Code only: not measured on any module.*
The policy itself, and the Gateway path surviving it, are *verified on `Odoo_GKE`, Group 6; not re-run on UrBackup.* The 2026-08-12
UrBackup baseline applied Group 6 with `service_type = "LoadBalancer"` but took no endpoint
reading.

#### Explore further

- Start a throwaway pod in another namespace and try to reach UrBackup directly — it should time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`.
- `service_type = "LoadBalancer"` gives the foundation Service its own external IP for the web UI
  (port 80 → 55414) in addition to `$CLIENT_IP`. The module defaults it to `ClusterIP` on purpose:
  the client load balancer already publishes the web UI on 55414, and a second address only costs
  quota. Check with `kubectl get svc "$SERVICE" -n "$NS"`.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- **Network segmentation cuts off backup clients** (see Verify). If you need it, put the clients
  on Cloud Armor or an internal load balancer instead; the policy in this module has no rule for
  the client Services.
- `deployment_strategy` applies to a Deployment only. UrBackup is a StatefulSet, which replaces its single pod in place (`stateful_update_strategy`, Lab 7): the old pod stops and releases the disk before the new one mounts it. Its description says "Not referenced", but this module does forward it; it simply has nothing to act on here.
- `extra_service_ports` and `enable_multi_cluster_service` are declared (Group 0) but **not
  forwarded** by this module. The extra client ports come from the module's own two Services, not
  from `extra_service_ports`.
- Turning on `configure_service_mesh` without Cloud Service Mesh on the cluster fails the apply or
  does nothing useful.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 60`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** read the StatefulSet and `/var/urbackup` disk the baseline already has, and prove UrBackup's database and backup data survive a pod replacement.

**You will:** read the StatefulSet, PVC and mount back · write a marker into the backup folder, delete the pod, and find it again with the admin account still in place · add a headless Service.
**Time:** 25 min · **Cost:** the baseline already pays for one 200 GiB HDD disk (kept until you delete it) · **Prerequisites / external setup:** the administrator password from Task 2.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Enable a Persistent Volume Claim / StatefulSet instead of the default GCS FUSE mount. Defaults to TRUE (and REQUIRED in practice) for UrBackup: its server SQLite database needs durable, single-writer block storage — gcsfuse is unsafe for a live SQLite database. Client backup data is ALSO redirected onto this same mounted path (see stateful_pvc_mount_path) so both persist together on the one volume App_GKE's StatefulSet mechanism supports. When true without explicit workload_type, automatically resolves to 'StatefulSet'. (e.g., true) |
| `stateful_pvc_size` | `"200Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet, only relevant if stateful_pvc_enabled = true. This holds BOTH UrBackup's server database and the full client backup data tree — capacity-plan this for real: it must comfortably fit every registered client's retained backup history (file + optional image backups) at your configured retention settings, not just the app's own footprint. The 200Gi default is a starting point for a small pilot fleet only; resize upward (or use a dedicated Filestore/NFS-backed approach outside this module) for production client counts. (e.g., '200Gi', '1000Gi') |
| `stateful_pvc_mount_path` | `"/var/urbackup"` | **No** | Filesystem path inside the UrBackup container where the per-pod PVC is mounted, only relevant if stateful_pvc_enabled = true. Must be /var/urbackup — the server's own database directory (its location is fixed by the base image's system user, confirmed against its .deb package's postinst script). The custom image (UrBackup_Common/scripts/Dockerfile) patches the upstream entrypoint so client backup data is ALSO stored under this same mounted path (in a backups/ subdirectory), rather than the separate /backups path the base image otherwise defaults to — verified live via a local docker build+run: the patched entrypoint correctly redirects backup storage and the server boots to a working web UI. (e.g., '/var/urbackup') |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **No** | Kubernetes StorageClass for the StatefulSet PVCs, only relevant if stateful_pvc_enabled = true. Defaults to 'rad-hdd-rwo' (HDD pd-standard; a class the module makes, because a disk of GKE's own 'standard' class cannot take the snapshot the backup needs) — backup data is written sequentially and read rarely (mostly on restore), so it does not need SSD IOPS, and HDD draws from the much larger DISKS_TOTAL_GB quota instead of the tight SSD_TOTAL_GB quota (roughly 500GB on some Qwiklabs tiers) that a large backup-capacity PVC would otherwise strain. (e.g., 'rad-hdd-rwo', 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. (e.g., true) |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created and deleted. 'OrderedReady' is fine given UrBackup only ever runs a single replica (max_instance_count is hard-capped at 1). (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Use 'RollingUpdate' for zero-downtime updates. (e.g., 'RollingUpdate' or 'OnDelete') |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Left disabled (0) by default for UrBackup: the container starts as root and its own entrypoint already does a conditional, idempotent chown of /var/urbackup (the mounted PVC) to the puid/pgid variables — an ADDITIONAL Kubernetes-level fsGroup recursive chown on a large, many-file backup volume risks the same slow-startup class of issue documented elsewhere in this catalogue for a large recursive permission sweep (OpenEMR). Set non-zero only if you have a specific reason to need group-writability beyond what the entrypoint already provides. (e.g., 0) |

#### Step 1 — Configure

Start with Step 3 to read the baseline back. Then, optionally, add a headless Service and pin the
storage class for any future disk:

```hcl
stateful_headless_service = true
```

Leave `stateful_pvc_enabled`, `stateful_pvc_mount_path` and `stateful_pvc_size` as they are.

#### Step 2 — Apply

**Update**. A headless Service is added; the existing PVC is unchanged. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; one PVC Bound 200Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None (after the apply)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /var/urbackup                  # a real block device, ~200G
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /var/urbackup                     # backupfolder, backups/, the server's database files

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /var/urbackup/backups/lab7-marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /var/urbackup/backups/lab7-marker.txt   # lab7-marker
```

Then open `$URL` again: the password you use for `admin` still signs in and your settings are
still there, which shows UrBackup's own database survived too. *Write–restart–read on a
StatefulSet PVC is verified on `Odoo_GKE`,
Group 7, and the headless Service on `App_GKE`,
Group 7; not re-run on UrBackup.*

**Why one block disk.** UrBackup keeps its server database (SQLite) under `/var/urbackup` — the
`urbackup` user's home directory in the image — and the upstream image writes client backups to a
separate `/backups` volume. The foundation mounts one PVC per pod, so the wrapper image patches the
entrypoint to write `/var/urbackup/backups` into `/var/urbackup/backupfolder` on every boot and to
`chown` that subdirectory to the `PUID`/`PGID` user. Both therefore land on the one disk. GCS Fuse
is avoided on purpose (the module's comments: no hardlinks for deduplication, unsafe locking for
a live SQLite database), and the disk is HDD (`rad-hdd-rwo`) because backups are written sequentially
and read rarely, and HDD draws on the larger `DISKS_TOTAL_GB` quota rather than `SSD_TOTAL_GB`.

#### Explore further

- Set `workload_type = "Deployment"` with the PVC still on: the plan fails rather than silently
  dropping the disk.
- Watch disk use grow as clients back up: `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- du -sh /var/urbackup/backups`.

#### Watch out for

- **Never set `stateful_pvc_enabled = false` or change `stateful_pvc_mount_path`** on a running
  UrBackup: the new pod has no database and nowhere durable to put backups. With the PVC off,
  `/var/urbackup` is container-local and **every backup is lost on the next pod replacement**. The
  old disk is kept but no longer mounted.
- `stateful_pvc_size` is the size of **new** disks. The form allows a larger value later, but
  growing the existing PVC is not something this module does; check `kubectl get pvc` after any
  change. Size it for every client's retained history before the first deploy.
- `stateful_pvc_storage_class` likewise applies to new disks only.
- `stateful_fs_group` (default `0`, unset) is create-time only on a StatefulSet and is left off on
  purpose: the entrypoint already `chown`s `/var/urbackup` and `backups/`, and a recursive fsGroup
  change on a large backup tree would slow every start.
- `stateful_pod_management_policy` and `stateful_update_strategy` only matter with more than one
  replica or a staged rollout; UrBackup runs one.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). The change has usually landed: run **Update** again unchanged.

#### Revert

```hcl
stateful_headless_service = null
```

Delete the marker: `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /var/urbackup/backups/lab7-marker.txt`.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, sized so normal rollouts still fit.

**You will:** create a ResourceQuota · read live usage against it · see that this module only lets you switch the quota on, not size it.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |

#### Step 1 — Configure

```hcl
enable_resource_quota = true
```

That is the only quota setting on the form. All seven sizing variables (`quota_cpu_requests`,
`quota_cpu_limits`, `quota_memory_requests`, `quota_memory_limits`, `quota_max_pods`,
`quota_max_services`, `quota_max_pvcs`) are declared on this module in Group 0, described as
"Not referenced", and **not forwarded** by `UrBackup_GKE/main.tf`. The quota is therefore always
created with the foundation's defaults: `requests.cpu` 4, `limits.cpu` 4, `requests.memory` 4Gi,
`limits.memory` 8Gi, 20 pods, 10 Services, 5 PVCs.

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Expected: `Hard` shows the foundation defaults listed above; `Used` shows the one UrBackup pod
(1 vCPU / 1 GiB at the defaults, no proxy sidecar), 3 Services and 1 PVC. The defaults leave
room for a replacement pod. If you raise `cpu_limit` above 2 vCPU or `memory_limit` above 4 GiB, the
quota no longer has room for the pod plus a Job, and you cannot raise
it from this module. *The quota object is verified on `App_GKE`, Group 8; not re-run on UrBackup. That the sizing
variables are not forwarded is read from `UrBackup_GKE/main.tf` — code only.*

#### Explore further

- Set `quota_cpu_requests = "1"` (Group 0, if your form shows it) and apply: `kubectl describe resourcequota app-quota -n "$NS"` still shows `requests.cpu` 4. That is the unforwarded variable, demonstrated.

#### Watch out for

- The quota counts **every** pod in the namespace, including init Jobs, CronJobs and additional services (Lab 11), and **every Service** — UrBackup already uses 3 of the 10 allowed.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** understand what the reliability settings can and cannot do for a single-replica UrBackup.

**You will:** see that no PodDisruptionBudget exists at one replica · learn why the zone-spread settings do nothing on this module · learn why a second replica is not an availability option here.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1') |
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit pod unavailability during voluntary disruptions. |

#### Step 1 — Configure

Nothing to change: keep `enable_pod_disruption_budget = true` and `pdb_min_available = "1"`. The
zone-spread settings (`enable_topology_spread`, `topology_spread_strict`) are declared on this
module in Group 0 but **not forwarded** by `UrBackup_GKE/main.tf`, so they cannot be switched on
here.

#### Step 2 — Apply

No apply needed — this lab reads the baseline.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.topologySpreadConstraints}{"\n"}'   # empty
```

The PDB skip at one replica is read from the code (`App_GKE/pdb.tf`) — *code only*. The PDB and
spread mechanics themselves are *verified on `App_GKE`,
Group 9; not re-run on UrBackup.* A voluntary disruption (a node upgrade) therefore stops the
UrBackup pod with no budget to hold it; clients that try to connect during the gap retry later.

#### Watch out for

- `pdb_min_available` is read only when a PDB is created, which needs more than one replica.
- A zonal persistent disk pins the pod to the disk's zone; even if spread constraints were
  forwarded, they could not move it.

#### Revert

Nothing to revert.

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a pod is started, alive and ready, and add synthetic and metric-based monitoring.

**You will:** read the TCP probes on the live pod and the Gateway health check · create an uptime check against the default `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe (foundation-level; UrBackup_Common's own liveness_probe variable, wired as a TCP probe, is what actually applies to the web UI container). |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe (foundation-level; UrBackup_Common's own startup_probe variable, wired as a TCP probe, is what actually applies to the web UI container). |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. Uses a TCP probe against the web UI port (55414) rather than an HTTP path — UrBackup's own health/readiness semantics were not live-verified for this module (see UrBackup_Common's startup_probe variable), so TCP is the conservative choice. Example: &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. TCP against the web UI port, for the same reason as startup_probe. Example: &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

#### Step 1 — Configure

**Which probe fields are live on this module.** UrBackup's probes come from `startup_probe` and
`liveness_probe`, which the shared UrBackup configuration hands to the foundation.
`liveness_probe` drives the liveness **and** readiness probes, and the Gateway's
`HealthCheckPolicy` mirrors it. `startup_probe_config` and `health_check_config` are declared and
forwarded but the foundation does not read them while the application configuration supplies
probes, so changing them applies green and changes nothing on the pod. The defaults are both
**TCP** connects to port 55414 (the `path = "/"` in each is ignored for TCP):

- `startup_probe` — 15 s initial delay, 5 s timeout, every 10 s, 10 failures allowed (about
  2 minutes after the delay).
- `liveness_probe` — 30 s initial delay, 5 s timeout, every 30 s, 3 failures.

Because the liveness probe is TCP, the Gateway health check is TCP too, so a 3xx or 204 on `/` can
never make the Gateway serve 503 — but neither probe checks that UrBackup answers HTTP correctly.
The module's own comment says UrBackup's HTTP health behaviour was not verified, which is why it
chose TCP.

Add monitoring:

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/"           # the web UI root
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
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: tcpSocket 55414, initialDelaySeconds 30, timeoutSeconds 5, periodSeconds 30, failureThreshold 3
# startup:            tcpSocket 55414, initialDelaySeconds 15, periodSeconds 10, failureThreshold 10
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # type TCP

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows whether the check passes. The uptime
check is an HTTP request, so unlike the probes it does depend on the status `/` returns; UrBackup's
status for `/` was never recorded, so read it first with `curl -s -o /dev/null -w "%{http_code}\n" "$URL/"`
and expect the check to fail if that is not a 2xx. *The probe wiring, the TCP health-check policy,
the uptime check and the alert policy are verified on `App_GKE`, Group 10; not re-run on UrBackup.*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the pod's probes do not change — read them back as above. That is the inert field, demonstrated.
- Switch the liveness probe to HTTP (`liveness_probe = { enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }`) only after confirming at the pod that `/` returns a literal 200: the Gateway health check then becomes HTTP and needs exactly 200. *Code only on UrBackup.*

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails an HTTP Gateway health check (which needs a literal 200). This only matters if you switch the probes to HTTP.
- The probes and the Gateway check cover port 55414 only. Nothing checks the client ports (55413, 55415) or the UDP discovery ports; a client-side failure there does not show up as an unhealthy pod.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (UrBackup has none of its own) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. UrBackup requires no default initialization; only provide jobs for custom data loading or migration tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy alongside UrBackup (e.g., an off-box export/report task — remote clients push their own backups on their own schedule and do not need a job here). |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside UrBackup (e.g., sidecars, helper services). Removing an entry that has a persistent_volume deletes that disk with its data. |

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

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
NGINX_URL=$(kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $NGINX_URL'); echo "$NGINX_URL"   # http://<SERVICE>-nginx:80
kubectl run lab11-curl -n "$NS" --rm -it --image=curlimages/curl:8.11.1 --restart=Never -- \
  curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"
# 200
```

*Verified on `App_GKE`, Group 11; not re-run on UrBackup.* Adding `additional_services` changes the pod template, so the UrBackup pod is replaced; its data stays on the PVC. The call is made from a throwaway `curl` pod because the UrBackup image's tooling was never inventoried.

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- UrBackup has **no default initialization job**: it creates its SQLite database on first start, and the container creates the administrator before the server starts. Jobs run in their own pods and **cannot mount the UrBackup disk** — it is `ReadWriteOnce` and attached to the UrBackup pod — so a job that needs the backups (an off-box export, as the `cron_jobs` description suggests) has to fetch them over the network, not read the disk.
- UrBackup ignores `NGINX_URL`; the sibling only demonstrates the injected URL.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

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

`binauthz_evaluation_mode` is declared on this module but **not forwarded** by
`UrBackup_GKE/main.tf`, so the foundation's default (`ALWAYS_ALLOW`: every image runs) applies whatever you set.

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

*Verified on `App_GKE`, Group 12; not re-run on UrBackup.*

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster.

#### CI/CD walkthrough (read-only unless you have a repository)

UrBackup is already built from a Dockerfile (the wrapper in the shared UrBackup configuration, which patches the upstream entrypoint), so a repository holding that Dockerfile is enough for a trigger to build it — keep the patch, or backups stop landing on the disk. Every build replaces the pod. With a repository and token you would set:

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

> **Objective:** Mount the shared NFS share, prove files written to it survive a pod replacement, and see why UrBackup's database and backups must not move there.

**You will:** turn NFS on at a new path · write, restart, read · confirm UrBackup's own data stays on `/var/urbackup` · turn NFS off again.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod as a shared persistent volume. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

#### Step 1 — Configure

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
```

(`job_active_deadline_seconds` is declared on this module but not forwarded by
`UrBackup_GKE/main.tf`, so the foundation's default Job deadline applies whatever you set.)

#### Step 2 — Apply

**Update**. The pod template changes and the StatefulSet replaces its pod (the PVC stays). ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# UrBackup does not write here: the share holds only your marker; its data is still on /var/urbackup
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -A /srv/shared; cat /var/urbackup/backupfolder; du -sh /var/urbackup'
# NFS is not carrying Redis here: this module hard-wires enable_redis = false, so REDIS_HOST stays empty
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Verified on `App_GKE`, Group 13 — mount moved and write–restart–read proven; not re-run on UrBackup.* NFS is off by default for UrBackup and nothing in the module writes to the share.

#### Explore further

- Check that the share and the disk are separate mounts: `kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /srv/shared /var/urbackup'`.

#### Watch out for

- **Do not set `nfs_mount_path = "/var/urbackup"`** to "move UrBackup to NFS": the PVC already mounts there and a container cannot mount two volumes at one path, and UrBackup's SQLite database is a lock-based store that misbehaves on NFS. Keep the database and backups on the per-pod disk (Lab 7).
- The `stateful_pvc_size` description mentions a "dedicated Filestore/NFS-backed approach outside this module" for large fleets; nothing in this module redirects backups to the share.

#### Revert

```hcl
enable_nfs                  = false
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
```

The marker file stays on the share (`/share/<SERVICE>`); it is removed when the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Mount UrBackup's optional bucket into the pod with the GCS Fuse CSI driver, write to it, encrypt the buckets with a customer-managed key, and understand why UrBackup's backups never go to a bucket.

**You will:** switch on `enable_gcs_storage_volume` and find the bucket at `/mnt/urbackup-gcs` · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `enable_gcs_storage_volume` | `false` | **No** | Mount UrBackup's optional escape-hatch storage bucket as a GCS FUSE volume at /mnt/urbackup-gcs. This is NOT where UrBackup's server database or client backup data lives (that is the stateful block PVC — see stateful_pvc_enabled); leave false unless you have a specific use for the extra bucket (e.g. exported reports). |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create in addition to UrBackup's optional escape-hatch storage bucket (unmounted by default — see enable_gcs_storage_volume). |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. UrBackup's actual persistent data (server database + client backup data) lives on the stateful block PVC, NOT a GCS FUSE mount — gcsfuse does not support the hardlinks UrBackup's deduplication needs (within the backup-data tree) and is unsafe for its live SQLite database. Use this only for genuinely separate, non-primary volumes. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption of container images in Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Maximum number of recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically delete untagged container images from Artifact Registry. (e.g., true)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

#### Step 1 — Configure

```hcl
enable_gcs_storage_volume = true      # mounts gs://gcs-<SERVICE>-storage at /mnt/urbackup-gcs
manage_storage_kms_iam    = true      # CMEK on the module's buckets
```

`enable_gcs_storage_volume` is this module's own switch. The shared UrBackup configuration always
asks for one bucket, `gcs-<SERVICE>-storage` (created whenever `create_cloud_storage = true`), and
this setting adds a GCS Fuse volume named `storage` at the fixed path `/mnt/urbackup-gcs`. The
module calls it an "escape hatch" for extra files such as exported reports. It is **not** where
UrBackup keeps anything.

#### Step 2 — Apply

**Update** (warning: `manage_storage_kms_iam` is not update-safe). Possibly a KMS key is created,
and the pod is recreated with the Fuse sidecar; the PVC stays. ~8 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" \
  --format="yaml(default_kms_key,iamConfiguration.publicAccessPrevention)"
# a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /mnt/urbackup-gcs; echo hello-gcs > /mnt/urbackup-gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-storage/probe.txt"                                  # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves
it. `kubectl exec` runs as the container's user (the image starts as root and its entrypoint
drops the UrBackup server to the `PUID` user), so a root write succeeding does not prove the
UrBackup process could write there. *Verified on `App_GKE`, Group 14 (as uid 999); not re-run on UrBackup.*

**Why backups never go to a bucket.** The module's comments give two reasons: GCS Fuse does not
support the hardlinks UrBackup's deduplication relies on, and its file-locking semantics are unsafe
for UrBackup's live SQLite database. So `/var/urbackup` stays on the block disk (Lab 7), and the
module provides no setting that redirects backups to `/mnt/urbackup-gcs`. **Do not add a
`gcs_volumes` entry at `/var/urbackup`** — a GCS mount path must not equal the PVC mount path, and
the plan refuses it.

#### Explore further

- For a mount the UrBackup user (uid `1000`) can write, use `gcs_volumes` instead, with ownership options: `gcs_volumes = [{ name = "storage", mount_path = "/srv/gcs", readonly = false, mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s", "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"] }]`. The GKE Fuse driver does not default to a writable owner for non-root users. *Code only on UrBackup.*
- Upload a file from your shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-storage/"`) and list it from the pod after the stat cache expires (60 s).
- `storage_buckets` adds buckets beyond `storage`; it defaults to empty here. The backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless.

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**. The `storage` bucket is also `force_destroy = true`.
- `mount_options` (on `gcs_volumes`) replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.
- A GCS mount path must not equal the PVC mount path (plan-time check).

#### Revert

```hcl
enable_gcs_storage_volume = false
gcs_volumes               = []
manage_storage_kms_iam    = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** See that Redis is switched off in this module whatever you set, and what `redis_auth` would change on a module that uses Redis.

**You will:** read the pod's environment for `REDIS_*` variables · set `redis_auth` and confirm nothing is injected.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none. UrBackup does not use Redis.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `redis_auth` | `""` | Yes | Redis authentication password. Not applicable to UrBackup. Forwarded to foundation module for compatibility. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

`UrBackup_GKE/main.tf` passes `enable_redis = false` to the foundation as a literal. The
`enable_redis`, `redis_host` and `redis_port` variables are declared in Group 0 and **not
forwarded**; only `redis_auth` is on the form and forwarded. Set it to see that it has no effect:

```hcl
redis_auth = "lab-redis-password"
```

#### Step 2 — Apply

**Update**. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep REDIS
# (nothing)
```

The foundation injects `REDIS_URL`, or `REDIS_AUTH` as a secret, only when Redis is enabled
(`App_GKE/main.tf`), so with Redis hard-wired off `redis_auth` changes nothing in the pod. *The
`REDIS_URL` → `REDIS_AUTH` switch on a Redis-enabled module is verified on `App_GKE`, Group 15; the "nothing injected" result here is
read from the code — code only on UrBackup.*

#### Watch out for

- The `redis_auth` description says "Not applicable to UrBackup", which is accurate; the rest of
  that description explains the foundation's behaviour on modules that do use Redis.

#### Revert

```hcl
redis_auth = ""
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand UrBackup's "no database" configuration, and why the guards that normally keep it consistent do not fire on this module.

**You will:** confirm there is no Cloud SQL database, user or proxy · learn which fields in this group do nothing on UrBackup · see why you should leave them alone.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — UrBackup has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_mysql_plugins` | `false` | Yes | Enable MySQL plugins. Not referenced — UrBackup has no SQL database. (e.g., false) |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not referenced — UrBackup has no SQL database. |
| `enable_auto_password_rotation` | `false` | Yes | Enable automated database password rotation. Not applicable — UrBackup has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation event. Not applicable — UrBackup has no SQL database. |
| `db_password_env_var_name` | `""` | Yes | Additional env var to expose the database password. Not applicable — UrBackup has no SQL database. |
| `db_name` | `"urbackupdb"` | Yes | Not referenced — UrBackup has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"urbackupuser"` | Yes | Not referenced — UrBackup has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

#### Step 1 — Configure

Nothing to change. UrBackup keeps its own SQLite database on the `/var/urbackup` disk; the shared
UrBackup configuration sets `database_type = "NONE"` and `enable_cloudsql_volume = false`, so the
foundation creates no Cloud SQL database, user, password secret, proxy sidecar or database jobs.
Every field in this group is described as "Not referenced" or "Not applicable", and `db_name` /
`db_user` (defaults `urbackupdb` / `urbackupuser`) name a database that is never created.

On a module with `database_type = "NONE"` the foundation refuses `enable_auto_password_rotation`,
`enable_cloudsql_volume` and `enable_custom_sql_scripts` at plan. Here the foundation's "not NONE"
plan guards (`App_GKE/validation.tf`) test the foundation's own `database_type` input, and
`UrBackup_GKE/main.tf` does **not** forward `database_type` (it is a Group 0 variable here), so that
input stays at the foundation default `"POSTGRES"` while the deployed configuration is `"NONE"`.
From the code, the guards therefore do not fire on UrBackup: submitting
`enable_auto_password_rotation = true` would not be refused at plan. What it then creates is
untested — leave it `false`. (`enable_cloudsql_volume = true` has no effect on the pod either way:
the sidecar follows the application configuration's `false`.)

#### Step 2 — Apply

No apply needed — this lab reads the baseline.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | grep -c -E "^DB_(HOST|NAME|USER|PASSWORD)="'   # 0
kubectl get jobs,cronjobs -n "$NS"                                                                 # no db-* jobs
```

Expected: one container (`$APP`), no `DB_*` values that point at a real database, and no
`db-*` jobs. The count may not be 0: the foundation may still inject empty or placeholder `DB_*`
variables for a "no database" app, which UrBackup ignores. *The "no database" configuration on GKE
is verified on Homepage_GKE (2026-11-18 representative run); not re-run on UrBackup. That the
guards do not fire here is read from the code — code only. The 2026-08-12 UrBackup baseline
applied Group 16 with no recorded error.*

#### Watch out for

- `database_type` is a Group 0 variable on this module and is not forwarded; the shared UrBackup
  configuration fixes the engine at `"NONE"`, so changing it does nothing.
- `database_password_length` carries the foundation's warning about breaking authentication on a
  running database; with no database here it has nothing to break.

#### Revert

Nothing to revert.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see how the foundation backs up UrBackup's disk without a database, and how to protect the `/var/urbackup` disk — your clients' backups — with a snapshot of your own.

**You will:** find the `files-export` CronJob · set how long its archives are kept · see what an
import does here · snapshot the `/var/urbackup` disk. **Time:** 15 min · **Cost:** a disk snapshot
(pennies per GB-month) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated backups (e.g., '0 2 * * *' for daily at 2am). Leave empty to disable. |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Enable automatic import of a backup during deployment. (e.g., false) |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"tar"` | Yes | Backup file format. (e.g., 'tar') |
| `backup_file` | `"backup.tar"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What applies here.** UrBackup has no Cloud SQL database, so the foundation creates no `db-export`
CronJob. In its place it creates the CronJob `$SERVICE-files-export`, on `backup_schedule`. Each run
takes a snapshot of the disk behind `/var/urbackup` (`data-$SERVICE-0`) while UrBackup runs, makes a
temporary disk from it and starts the job `$SERVICE-files-archive`, which reads that disk read-only;
the job, the temporary disk and the snapshot are removed afterwards. The result is
`backups/backup-<time>.tar.gz` in `gcs-$SERVICE-backups`: every file of the disk as it was at that
moment (`nfs_files/`) and, for every SQLite database, a copy that was opened and checked
(`sqlite_copies/`). The archive holds the whole disk, your clients' backups included, so every run
writes an archive as large as what is on the disk; with `backup_schedule = ""` there is no scheduled
backup. The site's buckets are copied into the same bucket (`files/storage/`).

`backup_retention_days` is applied by that job, not by a bucket lifecycle rule: after a new archive
is complete it removes its archives in `backups/` older than that many days and always keeps the
newest three. The copy of the buckets in `files/` is never pruned.

`enable_backup_import = true` restores such an archive into a **new** site: deploy the new site with
`deploy_application = false`, copy the archive (and the folder `files/`) into its backups bucket,
then update with `deploy_application = true`, `enable_backup_import = true` and `backup_file =
"backups/backup-<time>.tar.gz"`. The pod then gets a first step `files-import` that runs before
UrBackup starts, never unpacks over files and does its work once. Do not turn it on for a site that
is in use: the step stops with an error on a disk that already holds files, and the pod does not
start. It reads from the backups bucket only (`backup_source = "gcs"`); `backup_format` is not read
by it, and `backup_uri` is declared on this module's form but never passed to the foundation.

The disk of this module is of the storage class `rad-hdd-rwo` by default: a hard disk
(`pd-standard`) in a class the foundation makes, because a disk of GKE's own class `standard` cannot
take the snapshot. A site made before this change keeps its `standard` disk, and its backup job
fails with a message that ends "THIS SITE HAS NO BACKUP"; see the [module
guide](../modules/UrBackup_GKE.md). The snapshot backup of a new `rad-hdd-rwo` disk was run on
Radicale, not on UrBackup; look at the first scheduled run: `kubectl get jobs -n "$NS" -l
job-type=files-export`.

*Read from the foundation's code (the [App_GKE guide](../modules/App_GKE.md), Group 17, describes
it); not run on UrBackup.*

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Step 2 — Apply

**Update**. Only the backup job's retention setting changes; the workload is not touched. ~2 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export (no …-db-export)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

**Protecting UrBackup.** The scheduled backup above already puts this disk into the backups bucket;
what follows is a second copy at a moment you choose. This server *is* the backup of your clients,
so losing its disk loses every client's history. Snapshot the disk that holds `/var/urbackup` —
database and backups together:

```bash
PVC=$(kubectl get pvc -n "$NS" -o jsonpath='{.items[0].metadata.name}')
PV=$(kubectl get pvc "$PVC" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "urbackup-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
```

A snapshot of a running UrBackup is crash-consistent, not application-consistent; for a clean
copy, take it when no client backup is running, or scale the StatefulSet to 0 first and back to 1
afterwards. A snapshot of a 200 GiB disk full of backups is billed by the data it holds. *Code
only.* UrBackup's own options for copying its backups elsewhere are product features, not part of
this module, and were not tested.

#### Watch out for

- The backups bucket is deleted with the deployment, and the scheduled archives with it: copy the
  ones you want to keep somewhere else first.
- Snapshots are **not** deleted with the deployment — delete them yourself (Task 6).

#### Revert

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** see that custom SQL scripts need a database, and that the module refuses them rather than silently doing nothing.

**You will:** see why the plan does not refuse it on this module, and why it still does nothing.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. Not applicable to UrBackup (no SQL database). (e.g., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts. Not applicable to UrBackup. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. Not applicable to UrBackup. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user. Not applicable to UrBackup. (e.g., false) |

#### Step 1 — Configure

Nothing to change. UrBackup has no SQL database, so there is nothing for scripts to run against.
On a "no database" module the foundation refuses `enable_custom_sql_scripts = true` at plan, but
here the foundation's "not NONE" plan guards (`App_GKE/validation.tf`) test the foundation's own
`database_type` input, and `UrBackup_GKE/main.tf` does **not** forward `database_type` (it is a
Group 0 variable here), so that input stays at the foundation default `"POSTGRES"` while the
deployed configuration is `"NONE"`. From the code, the guards therefore do not fire on UrBackup. The scripts Job itself is created only when the foundation finds a SQL server
for the app, which a "no database" app does not have — so, from the code, setting it would apply
green and run nothing.

#### Step 2 — Apply

No apply needed. `custom_sql_scripts_use_root` is read only by that job.

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS" | grep -i sql || echo "no SQL jobs"
```

*No Jobs for a "no database" app is verified on Homepage_GKE (2026-11-18 representative run);
setting `enable_custom_sql_scripts` on such a module is code only — not run on any module.*

#### Revert

Nothing to revert.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Understand the Gateway API global load balancer UrBackup's web UI is published through by default — its `nip.io` certificate, health check and static IP — move it to your own domain, and keep it apart from the client load balancers.

**You will:** read back the Gateway the baseline already created · see its health check mirror UrBackup's TCP liveness probe · add your own domain · learn what renaming the static IP does and does not move.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes. The 'nfsserver' tag is required when enable_nfs is true. (e.g., ['allow-ingress', 'nfsserver']) Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Enable custom domain configuration via Kubernetes Gateway API with SSL certificates. (e.g., false) |
| `application_domains` | `[]` | **No** | List of custom domains for the application's web UI, served via the Gateway API over the Foundation-managed ClusterIP Service (e.g., ['urbackup.example.com']). Does not affect the raw backup-protocol ports, which real clients reach via the dedicated multi-port Service's own IP regardless of this setting. |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP for the OPTIONAL Gateway/custom-domain path on the Foundation-managed Service (only relevant if enable_custom_domain is used). Does not apply to the dedicated multi-port backup-client Service in urbackup.tf — see urbackup_static_ip_address to pin that one instead. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate. |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only relevant when enable_cloud_deploy is true. (e.g., 'dev') |

#### Step 1 — Configure

The baseline already has the Gateway on (`enable_custom_domain = true`, `application_domains = []`,
`reserve_static_ip = true`), so start with Step 3 to read it back. To add your own domain:

```hcl
enable_custom_domain = true
application_domains  = ["apps.example.com"]   # your domain
reserve_static_ip    = true
```

#### Step 2 — Apply

**Update**. A Certificate Manager certificate for your domain is added to the Gateway's
certificate map; the Gateway IP does not change. After the apply, create an `A` record for the
domain pointing at the Gateway IP (`$GW_IP`) and browse the new host once DNS resolves. The module
gives UrBackup no public-URL setting, so the web UI serves whichever host you use. Backup clients
do **not** use this host: they connect to `$CLIENT_IP` (Lab 23), because the Gateway carries only
HTTPS to the web UI port.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors the liveness probe (TCP on the serving port)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # type TCP

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. *A UrBackup Gateway taking 5–15 minutes to propagate after `PROGRAMMED: True` is recorded in our testsnip.io` certificate, custom domains and static-IP renaming are verified on `App_GKE`, Group 19; not re-run on UrBackup.*

#### Explore further

- **There is a second door, by design.** `kubectl get svc -n "$NS"` shows the foundation Service as `ClusterIP`, but `$SERVICE-client-ports` publishes the web UI on `http://$CLIENT_IP:55414` (plain HTTP) together with 55413 and 55415. That Service is created by this module outside the foundation, so it is not behind the Gateway, its certificate, IAP (Lab 20) or Cloud Armor (Lab 21).
- **Turn the Gateway off** (`enable_custom_domain = false`): the Gateway, certificate and global IP are deleted. Because the foundation Service is `ClusterIP`, no foundation load balancer replaces it; the web UI is then reachable only on `$CLIENT_IP:55414`. Turn it back on afterwards. *Code only on UrBackup.*
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags, NFS still mounted).

#### Watch out for

- `reserve_static_ip` and `static_ip_name` apply to the **Gateway** address only. The client load balancers have their own optional pinned addresses (`urbackup_static_ip_address`, `urbackup_discovery_static_ip_address`, Lab 23); renaming the Gateway IP does not change `$CLIENT_IP`.
- `network_tags` is described as needed for NFS; per the foundation group test it changes nothing on the nodes.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

If you renamed the static IP, reverting re-addresses the Gateway again (new IP, new `nip.io` host,
new certificate) — re-read `HOST` and `URL` (Task 1, step 4). Remove any DNS record you created.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (the baseline default, `enable_custom_domain = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enable Identity-Aware Proxy (IAP) for authentication via Kubernetes Gateway. Requires enable_custom_domain or enable_cdn to be true. (e.g., false) |
| `iap_authorized_users` | `[]` | Yes | List of user emails authorized to access via IAP (e.g., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Yes | List of Google Groups authorized to access via IAP (e.g., ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Yes | OAuth client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth client secret for IAP. Required when enable_iap is true. |

#### Step 1 — External setup (Console)

1. **APIs & Services → OAuth consent screen**: configure it (type *Internal* if your project is in an organisation, else *External*), with your support email.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**. Create it, then edit it and add the authorised redirect URI `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (substituting the new client ID).
3. Copy the client ID and secret.

#### Step 2 — Configure

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (the default)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

(`iap_support_email` is declared on this module but not forwarded, and the foundation no longer
requires it.) Try it first **without** the client ID/secret: the plan fails with *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (this module's own check in `UrBackup_GKE/validation.tf`). Then fill them in and **Update**. ~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach UrBackup's own login — IAP is a second gate, not a replacement for UrBackup accounts. A user not on the list sees an IAP access-denied page.

Now check the other door:

```bash
curl -s -o /dev/null -w "%{http_code}\n" "http://${CLIENT_IP}:55414/"   # NOT a redirect to Google sign-in
```

From the code, the client load balancer still serves the web UI without IAP, because IAP is
attached to the Gateway's backend only. **IAP on this module does not stop a stranger reaching
the UrBackup UI**; only UrBackup's own admin account does. *The plan-time guards are verified on
`App_GKE` (Group 20) and the 302 to Google sign-in
on `Odoo_GKE` (Group 20); not re-run on UrBackup.
The client-LB bypass is code only.*

#### Explore further

- Try `enable_cdn = true` with IAP on: the plan fails — *"Cloud CDN and IAP cannot be enabled together."*

#### Watch out for

- IAP protects only the **Gateway** path. UrBackup's `-client-ports` Service publishes the web UI on port 55414 to the internet regardless (see above). Backup clients could not pass an IAP sign-in anyway, which is why their ports are outside it.
- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps in the same project to the same people.
- An empty allowlist is refused at plan time rather than locking everyone out.
- `iap_support_email` is declared but not forwarded by this module; leave it empty.

#### Revert

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

`curl` to `https://$HOST/` returns 200 again. Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor on the Gateway the baseline already has · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes get a 403 · see that the client load balancers are not covered · enable CDN out-of-band.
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
# xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
# "normal" is whatever UrBackup answers on / — anything but 403 means the WAF let it through

# The client load balancer is not behind the WAF
curl -s -o /dev/null -w "client-lb xss: %{http_code}\n" "http://${CLIENT_IP}:55414/?q=%3Cscript%3Ealert(1)%3C/script%3E"
```

*Verified on `Odoo_GKE`, Group 21 — XSS/SQLi 403 after ~7 min; not re-run on UrBackup.* The last probe reaches UrBackup directly: the policy is attached to the Gateway's backend service, and the module's own L4 client Services have no security policy — *code only*. `admin_ip_ranges` likewise does not restrict who can reach `$CLIENT_IP`.

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. UrBackup's `-client-ports` and `-client-discovery` load balancers are not protected (Lab 19 *Explore further*).
- CDN caching in front of the UrBackup web UI can serve one user's response to another if a response is cacheable; leave CDN off unless you have checked the cache headers.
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

# wait a few minutes for platform activity (Secret Manager / KMS reads) to be logged
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Verified on `App_GKE`, Group 22; not re-run on UrBackup.* UrBackup's only secret is the first administrator password, so most data-access entries come from the platform's own Secret Manager and KMS use.

If you also requested VPC-SC, the apply log contains a warning when the perimeter is skipped, and the platform's outputs report `vpc_sc_enabled = false` with no perimeter name — the module states what happened rather than what you asked for. Where it is created: `gcloud access-context-manager perimeters list --policy=<policy-id>` and dry-run violations under `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Explore further

- In **IAM & Admin → Audit Logs**, see the per-service checkboxes the module set.
- With a perimeter in dry-run, review a day of violation logs before ever setting `vpc_sc_dry_run = false`.

#### Watch out for

- Audit configs are **project-wide**: they affect logging (and cost) for every service in the project, and another app that also manages them can overwrite or remove them.
- Enforcing VPC-SC without reviewing dry-run logs can break image pulls and Secret Manager reads at once. VPC-SC governs Google API access; it does not restrict the client load balancers.

#### Revert

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

### Lab 23 — Module settings (Group 23)

> **Objective:** Give backup clients stable addresses by pinning the two client load balancers to reserved static IPs, and set the user, group and timezone UrBackup runs with.

**You will:** reserve two regional addresses and pin the client Services to them · read the addresses back · change the timezone and see it in the pod.
**Time:** 25 min · **Cost:** two regional static external IPs (billed while reserved) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `urbackup_puid` | `1000` | Yes | User ID forwarded to UrBackup_Common's puid variable — the uid the base image chowns /var/urbackup (the mounted PVC) to. |
| `urbackup_pgid` | `1000` | Yes | Group ID forwarded to UrBackup_Common's pgid variable. |
| `urbackup_timezone` | `"Etc/UTC"` | Yes | IANA timezone name forwarded to UrBackup_Common's timezone variable (e.g. 'America/New_York'). Affects how UrBackup timestamps backups and evaluates scheduled backup windows. |
| `urbackup_static_ip_address` | `""` | Yes | Optional pre-reserved static external IP address (e.g. from `gcloud compute addresses create`) to pin onto the custom multi-port backup-client Service, so real clients configure a stable address that never changes across pod restarts or re-applies. Leave empty for an ephemeral GCP-assigned IP (the default) — auto-provisioning a reservation here by default would silently consume this project's own static-IP quota, which can be as low as 8 global addresses on some constrained (e.g. Qwiklabs) projects. If you set this, reserve the address yourself first and pass its value here; this module does not create the reservation for you. (e.g., '34.123.45.67') |
| `urbackup_discovery_static_ip_address` | `""` | Yes | Optional pre-reserved static external IP address for the SEPARATE UDP LAN-discovery Service (35622-35623/udp). A single GCP L4 LoadBalancer cannot mix TCP and UDP ports on one forwarding rule, so LAN discovery is a distinct Service from urbackup_static_ip_address's TCP ports and needs its own optional pinned address. Leave empty for an ephemeral GCP-assigned IP. |

These five settings are this module's own and flow directly to its code: the three `urbackup_*`
identity settings become `PUID`, `PGID` and `TZ` in the container (the base image's documented
variables; its entrypoint adjusts the `urbackup` user to that uid/gid and `chown`s `/var/urbackup`
and `/var/urbackup/backups` when they are not writable), and the two address settings become
`load_balancer_ip` on the `-client-ports` (TCP) and `-client-discovery` (UDP) Services in
`UrBackup_GKE/urbackup.tf`. The module **does not reserve** these addresses — leaving them empty
gives ephemeral IPs, which change whenever a Service is recreated, and every client configured
with the old address then stops connecting.

#### Step 1 — Configure

Reserve two **regional** external addresses in the cluster's region (an L4 load balancer cannot
use a global address):

```bash
gcloud compute addresses create urbackup-lab-clients urbackup-lab-discovery \
  --region="$REGION" --project="$PROJECT"
gcloud compute addresses list --project="$PROJECT" --filter="name~urbackup-lab" --format="table(name,address,status)"
```

Then in **Update**:

```hcl
urbackup_static_ip_address           = "<address of urbackup-lab-clients>"
urbackup_discovery_static_ip_address = "<address of urbackup-lab-discovery>"
urbackup_timezone                    = "Europe/London"     # any IANA name
```

Leave `urbackup_puid` / `urbackup_pgid` at `1000` unless you are attaching data written by
another uid.

#### Step 2 — Apply

**Update**. The two Services are updated with the requested load-balancer IPs (GKE may recreate
their forwarding rules), and the pod is replaced for the new `TZ` (data stays on the PVC).
~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get svc "$SERVICE-client-ports" "$SERVICE-client-discovery" -n "$NS" \
  -o custom-columns=NAME:.metadata.name,REQUESTED:.spec.loadBalancerIP,ACTUAL:.status.loadBalancer.ingress[0].ip
gcloud compute addresses list --project="$PROJECT" --filter="name~urbackup-lab" --format="table(name,address,status)"   # IN_USE
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo TZ=$TZ PUID=$PUID PGID=$PGID; date'
export CLIENT_IP=$(kubectl get svc "$SERVICE-client-ports" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
```

Expected: `ACTUAL` equals `REQUESTED` for both Services, both addresses `IN_USE`, `TZ=Europe/London`
and `date` in that zone. Reconfigure any connected client to the new `$CLIENT_IP`. *Code only:
these settings exist only on UrBackup and were not exercised in the 2026-08-12 baseline. Environment-variable delivery is verified on `App_GKE`, Group 5.*

#### Explore further

- Check the UDP Service has only UDP ports and the TCP one only TCP:
  `kubectl get svc -n "$NS" -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{range .spec.ports[*]}{.port}/{.protocol} {end}{"\n"}{end}'`.
  A single Service mixing them stays stuck (`LoadBalancerMixedProtocolNotSupported`), which is why
  the module uses two.

#### Watch out for

- Changing `urbackup_puid`/`urbackup_pgid` on a running deployment: the entrypoint only `chown`s
  `/var/urbackup` and `backups/` when the new user cannot write them, and not recursively, so
  existing database and backup files keep the old owner. *Read from the Dockerfile — code only.*
- The address must be in the cluster's region and not already in use, or the Service stays
  `<pending>` with an error event (`kubectl describe svc`).
- Pinned addresses outlive the deployment: delete them yourself after Task 6.
- Port 55413 (UrBackup's FastCGI backend) is published to the internet on the TCP Service along
  with the web UI. The module exposes it on purpose; restrict who can reach `$CLIENT_IP` at the
  network level if your clients do not need it.

#### Revert

```hcl
urbackup_static_ip_address           = ""
urbackup_discovery_static_ip_address = ""
urbackup_timezone                    = "Etc/UTC"
```

The Services go back to ephemeral IPs (new addresses). Then release the reservations:
`gcloud compute addresses delete urbackup-lab-clients urbackup-lab-discovery --region="$REGION" --project="$PROJECT" --quiet`.

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — controller, pods, Services, disruption budget and volume:

   ```bash
   kubectl get sts,pods,svc,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory
   ```

2. **Scale** — for UrBackup, don't: keep `min_instance_count = max_instance_count = 1`. One server
   process owns the SQLite database and the hardlinked backup tree, and the disk is
   `ReadWriteOnce` (Lab 4). Do not scale it to zero either: clients connect on their own schedule
   and a stopped server silently misses them. To free cluster capacity on a lab project, delete the
   deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the
   deployment details page; the wrapper image is rebuilt with Cloud Build and the StatefulSet
   replaces its pod (a short gap; the data stays on `/var/urbackup`). Snapshot the disk first
   (Lab 17).

4. **Watch the disk** — the most important Day-2 number for a backup server:

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /var/urbackup; du -sh /var/urbackup/backups'
   ```

   `stateful_pvc_size` sets the size of **new** disks only (Lab 7). When the disk is filling up,
   reduce retention in UrBackup's own settings, or plan a larger disk before you deploy.

5. **Keep the client addresses stable.** Read `$CLIENT_IP` and `$DISCOVERY_IP` after every
   update; if they changed and you did not pin them (Lab 23), every client must be reconfigured.

6. **Restart the pod** if needed:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="urbackup"` (the `application_name`) for the app only, or
   `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → App_GKE
   Application - GKE Dashboard**, and review **Alerting → Policies** and **Uptime checks**
   (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts.
   Add disk use to your routine (Task 3); the default alerts cover CPU and memory only.

3. **Client activity** — the most direct signal that UrBackup is doing its job is its own web UI:
   the status page lists each client and its last backup. The pod being Ready only proves port
   55414 accepts connections (Lab 10).

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques, plus the failure modes observed when the App_GKE foundation was tested group
by group on a live project, and UrBackup's own.

- **The apply succeeded but there is no workload (no namespace, no pods).** The module discovers the cluster and reads its status by impersonating `resource_creator_identity`; if that impersonation is denied, the status read fails. The foundation now **fails the plan** with *"Cluster '…' was discovered … but its status could not be read"* and the exact `gcloud … --impersonate-service-account` command to reproduce it. Fix the impersonation grant, or (outside the platform) use the caller identity.
- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" "$SERVICE-0"
  kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" --previous
  ```

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`).
- **Web UI says the backup folder is inaccessible (*Permission denied (code: 13)*):** the
  `backups/` directory is not owned by the `PUID`/`PGID` user. The current image `chown`s it on
  boot (the fix recorded in our tests); check with
  `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -ln /var/urbackup`, and see Lab 23 if you
  changed `urbackup_puid`/`urbackup_pgid`.
- **Clients cannot connect:** check `kubectl get svc -n "$NS" -o wide` — the TCP ports are on
  `$SERVICE-client-ports`, the UDP discovery ports on `$SERVICE-client-discovery`. An
  `EXTERNAL-IP` of `<pending>` is an address quota (`IN_USE_ADDRESSES`) or a pinned address in the
  wrong region (`kubectl describe svc`). If network segmentation is on (Lab 6), the NetworkPolicy
  drops client traffic. Remote clients should use the internet-client mode on 55415; LAN discovery
  does not cross the internet.
- **`namespaces "…" not found` on a fresh deploy for a client Service:** an old race fixed by
  `depends_on = [module.app_gke]` on both Services; run **Update** again.
- **Your password or settings are gone:** the pod started without the old `/var/urbackup` — the PVC was
  disabled, re-pointed or replaced (Lab 7). Check `kubectl get pvc -n "$NS"` and the mount path
  before anything else.
- **Pending pod or PVC:** `kubectl describe` events show the reason — `exceeded quota` (Lab 8),
  `Insufficient cpu/memory` while Autopilot adds a node (wait), or a PVC `Pending` because the
  regional `DISKS_TOTAL_GB` quota cannot fit a 200 GiB disk (lower `stateful_pvc_size` before the
  first deploy, or request quota).
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour
  for the certificate; reach the web UI meanwhile on `http://$CLIENT_IP:55414` or a port-forward.
  `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP
  response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* —
  `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only),
  `network_tags`, the Group 0 variables this module declares but does not forward (`quota_*`,
  `enable_topology_spread`, `extra_service_ports`, `container_resources`, `enable_redis`,
  `database_type`), `cloud_armor_policy_name`, and misspelt object keys (dropped silently).
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug. Run **Update** again unchanged.
- **Image build failed:** review **Cloud Build → History**. The wrapper's `RUN` fails deliberately
  if a new upstream tag no longer contains the entrypoint lines it patches; pin
  `application_version` to a tag that builds. The workload keeps its previous image.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

> **Before tearing down:** every client's backup history lives on the UrBackup disk. Deleting the
> deployment deletes the namespace and, with it, that disk. Snapshot it first if you need the
> data (Lab 17).

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace (and with it the `/var/urbackup` disk), the two client load balancers, GCS buckets,
Kubernetes Jobs, the Gateway and its static IP, the Cloud Armor policy, and monitoring objects. Resources owned by **Services_GCP**
(the VPC, GKE cluster, NFS server, registry) are managed separately and are
not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (and their disks) if you disabled the PVC before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Jobs (`lab-cron-manual`) | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 17 | Disk snapshots you took of `/var/urbackup` | `gcloud compute snapshots list --filter="name~urbackup-lab"`, then `gcloud compute snapshots delete` |
| Lab 19 | DNS `A` records for your own domain | Delete them at your DNS provider |
| Lab 20 | OAuth client and consent screen | **APIs & Services → Credentials** |
| Lab 21 | CDN enabled out-of-band | Removed with the backend service when the Gateway is deleted |
| Lab 23 | Reserved addresses `urbackup-lab-clients`, `urbackup-lab-discovery` | `gcloud compute addresses delete urbackup-lab-clients urbackup-lab-discovery --region="$REGION" --project="$PROJECT"` |
| Lab 12 | Binary Authorization attestor, note and signing key; project policy | Shared with other apps — leave unless the project is yours alone |

After deletion, confirm:

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud compute forwarding-rules list --project="$PROJECT" --format="value(name,IPAddress)"   # no rules for the client IPs
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

A static IP or VPC address can take 20–30 minutes to be released after its load balancer is deleted; if a delete fails on an address still in use, wait and retry.

---

### UrBackup-specific notes for Tasks 3–6

- **`/var/urbackup` is the deployment.** The server database and every client's backups live on
  the one PVC. Never disable the PVC or change its mount path on a running UrBackup (Lab 7), and
  snapshot it before upgrades and before tear-down (Lab 17).
- **Three Services, two client addresses.** The foundation Service is `ClusterIP` behind the
  Gateway; clients use `$SERVICE-client-ports` (55413, 55414, 55415/TCP) and
  `$SERVICE-client-discovery` (35622–35623/UDP). Pin both addresses for real use (Lab 23).
- **The web UI is public on the client address.** `http://$CLIENT_IP:55414` is not behind IAP or
  Cloud Armor (Labs 20–21). Use a strong administrator password.
- **One secret.** `admin_password_secret` names the generated first password of `admin`.
- **The generated password does not sign in:** it is the *first* password. The deployment
  never changes an existing account, and the secret does not follow a password you choose in
  UrBackup.
- **One replica only** (Lab 4). **No NFS, Redis or Cloud SQL** — and network segmentation cuts
  off clients (Lab 6).
- **Health.** The probes and the Gateway health check are TCP on 55414; they prove the port is
  open, not that backups work. Use UrBackup's status page.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. (e.g., "UrBackup GKE: Deploy a UrBackup network backup server on GKE Autopilot.") |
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
| `application_description` | `"UrBackup on GKE Autopilot"` | Yes | Brief description of the application's purpose. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. Use 'prebuilt' to deploy an existing image URI directly, or 'custom' to build the image from source. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image` | `""` | Yes | Image URI. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_port` | `55414` | Yes | TCP port that the UrBackup container listens on. For UrBackup this is always 55414 (the direct HTTP web UI port, set via UrBackup_Common — the Foundation-managed single container_port/Gateway target; the other three protocol ports are exposed by the dedicated multi-port Service in urbackup.tf); this variable is not forwarded to App_GKE and has no effect. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits for the UrBackup container. When set, overrides cpu_limit and memory_limit. Example: &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Not referenced — setting this variable has no effect on deployment in this application module. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not referenced — UrBackup has no Cloud SQL database. |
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
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — UrBackup has no SQL database; the database_type is fixed to NONE by UrBackup_Common. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance. Not referenced — UrBackup has no SQL database. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced — UrBackup has no SQL database. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_database_name` | `"urbackupdb"` | Yes | Database name for Cloud SQL. Not referenced — UrBackup has no SQL database. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"urbackupuser"` | Yes | Database user for Cloud SQL. Not referenced — UrBackup has no SQL database. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `enable_postgres_extensions` | `false` | Yes | Enable PostgreSQL extensions. Not referenced — UrBackup has no SQL database. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not referenced — UrBackup has no SQL database. |
| `enable_topology_spread` | `false` | Yes | Adds Kubernetes TopologySpreadConstraints. Not referenced — setting this variable has no effect. |
| `topology_spread_strict` | `false` | Yes | Controls the whenUnsatisfiable behaviour of the topology spread constraint. Not referenced — setting this variable has no effect. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Binary Authorization enforcement mode. Not referenced — setting this variable has no effect on deployment in this application module. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | Path to initialisation scripts directory. Not referenced — setting this variable has no effect on deployment in this application module. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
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
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size the UrBackup pod, see why it must stay at one replica, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Lock the namespace down with a NetworkPolicy, see what it means for the client-facing load balancers, and tune shutdown and rollout timing |
| Lab 7 — StatefulSet / PVC | Read the StatefulSet and `/var/urbackup` disk the baseline already has, and **prove** UrBackup's data survives a pod replacement |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota, and see which quota sizes this module lets you set |
| Lab 9 — Reliability | See why a single-replica UrBackup gets no PodDisruptionBudget, and what the zone-spread settings do here |
| Lab 10 — Observability | Read the TCP probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share, prove files survive a restart, and see why UrBackup must not keep its data there |
| Lab 14 — Cloud Storage | Mount UrBackup's optional bucket with GCS Fuse, write to it as the app user, and see why backups never go there |
| Lab 15 — Redis Cache | See that Redis is switched off in this module whatever you set |
| Lab 16 — Database Backend | Understand UrBackup's "no database" configuration, and why the plan-time guards that normally keep it consistent do not fire here |
| Lab 17 — Backup & Maintenance | See how the scheduled files backup covers this site without a database, and how to protect the `/var/urbackup` disk with a snapshot of your own |
| Lab 18 — Custom SQL Scripts | See why custom SQL scripts have nothing to run against on UrBackup, and why the plan does not refuse them |
| Lab 19 — Access & Networking | Read back the Gateway the web UI is published through by default, its `nip.io` certificate and health check, and add your own domain |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the Gateway with IAP — and see that the client load balancer still bypasses it |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF to the Gateway, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
| Lab 23 — Module settings | Pin the client-facing addresses to reserved static IPs, and set the `PUID`/`PGID` and timezone UrBackup runs with |
