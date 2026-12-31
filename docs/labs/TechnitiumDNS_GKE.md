---
title: "TechnitiumDNS on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy TechnitiumDNS on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# TechnitiumDNS on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/TechnitiumDNS_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–50 minutes, most of it waiting for the first
deploy and the Gateway certificate; each feature lab 10–40 minutes; every lab end to end about
7–8 hours.

Technitium DNS Server is an open-source, self-hosted DNS server: an authoritative server for your
own zones, a recursive resolver with ad and malware blocking, and DNS-over-HTTPS/TLS. It is
managed from a built-in web console and a REST API on port **5380**, and keeps all of its state —
server settings, the `admin` account (`auth.config`), zone files, statistics and logs — as flat
files in one directory, `/etc/dns`.

The **TechnitiumDNS on GKE Autopilot** module deploys the official prebuilt image
`technitium/dns-server` (mirrored into Artifact Registry; `application_version = "latest"` by
default) as a single-replica **Deployment** listening on **5380**. A bucket
`gcs-<service>-config` is created and mounted read-write at **`/etc/dns`** through the GCS Fuse
CSI driver, and `DNS_SERVER_LOG_FOLDER_PATH = /etc/dns/logs` puts the logs there too. A 24-character
admin password is generated into Secret Manager and injected as `DNS_SERVER_ADMIN_PASSWORD`;
Technitium uses it only on the very first boot, to create the `admin` account. There is **no Cloud
SQL database** (`database_type = "NONE"`), no NFS, no Redis and no init job. The console is
published through a Gateway with a Google-managed certificate on a `<a-b-c-d>.nip.io` hostname.
The Technitium-specific pieces (image, port, environment, the config bucket and mount, the
password secret) come from the shared configuration (`TechnitiumDNS_Common`); the probe wiring
and the PVC switch are added by this GKE module (`technitiumdns.tf`); everything else —
networking, jobs, security and monitoring — comes from the App_GKE foundation.

**What this deployment does not do: answer DNS queries.** DNS is served on port 53 over UDP and
TCP. This module exposes only the web console and REST API on 5380, through an HTTP(S) Gateway;
no Service publishes port 53, so no client outside the pod can resolve names against it, and the
zones you create are served nowhere. The module says so in its own description and in a comment
in `technitiumdns.tf`. GKE itself could carry DNS — through L4 `LoadBalancer` Services, one per
protocol, because a single L4 load balancer cannot mix TCP and UDP — but this module creates no
such Service, and `extra_service_ports` is declared without being passed on (Appendix). Treat this
deployment as a place to manage zones and settings, or as the console of a server whose resolver
you publish yourself.

This lab is about operating the **GKE module and the Google Cloud platform**, not about DNS
administration. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as `admin` and proving a zone survives a pod replacement. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). This module groups some settings differently from other GKE modules:
  IAP is Group 5, environment variables share Group 6 with the cluster settings, the backup
  schedule sits in Group 7, and custom SQL scripts sit in Group 9. There are no Groups 18 or 20.
  After the baseline the labs are independent of each other and can be run in any order. Each
  states its objective, time, cost and prerequisites, then walks you through configure → apply →
  verify → explore → revert. The database, NFS and Redis groups have nothing for Technitium to
  use; their labs explain what the settings do and why it does not matter here.
- **Part 3 — Operate, observe, troubleshoot, tear down (Tasks 3–6).**

### What was tested, and how

This lab was put together from tests of the shared Foundation code and earlier deployments of this
catalogue. Not every step was run again on this module. Each *Verify* step says what it rests on:

- *Verified on* another module: the step was run there, and this module uses the same Foundation
  code.
- *Code only*: the step describes what the code does and has not been run.

---

### Lab menu

| Lab | Group | Objective (what you will be able to do) | Time | Adds cost? | External setup |
|---|---|---|---|---|---|
| Task 1 | 1 | Deploy TechnitiumDNS with defaults, sign in as `admin`, and find every resource it created | 30–50 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see without touching resource names, and pin Technitium to an exact release | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the Technitium pod, see why it stays at one replica, and learn which runtime settings take effect only at creation | 20 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Require Google sign-in in front of the console with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Pass Technitium extra settings and secrets, tune shutdown and rollout timing, and isolate the namespace with a NetworkPolicy | 30 min | Negligible (one secret) | None |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Move `/etc/dns` from the GCS bucket to a per-pod disk on a throwaway deployment, and see what happens to the bucket | 35 min | Yes (a 10 GiB disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota that still admits a rollout and the GCS Fuse sidecar | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica Technitium gets no PodDisruptionBudget, what the spread settings add, and why custom SQL has nothing to run against | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune the probes through `health_check_config` — the live variable on this module — and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered Jobs, a CronJob and a sibling service the app reaches by an injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | See what the NFS settings would add, and why Technitium's state is not on NFS | 10 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Read back the bucket that holds `/etc/dns`, add a second bucket and mount without losing the first, and encrypt them with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See what `enable_redis` injects, and confirm Technitium never reads it | 10 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand the "no database" configuration, and why `database_type` must stay `NONE` | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See how the files backup copies Technitium's config bucket, how a restore works, and keep a copy of `/etc/dns` yourself | 15 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway the console is published through by default, its `nip.io` certificate and health check, and add your own domain | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

---

## Objectives

By the end of this lab you will be able to:

- Deploy TechnitiumDNS from the RAD platform, sign in with the generated `admin` password, and
  locate every resource it provisions in the cluster and the project.
- Say plainly what this deployment serves (the console and REST API on 5380) and what it does not
  (DNS on port 53).
- Show where Technitium's state lives, and prove a zone comes back after a pod replacement.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket or policy back.
- Edit the probe variable that is actually live on this module, and recognise the settings it
  shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

---

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, NFS server, Artifact Registry, and
  shared service accounts this module depends on). You do not need to deploy this yourself
  first — the platform automatically detects whether it already exists in the target project and
  provisions it before this module if not (see Task 1).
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
export APP="technitiumdns"      # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / bucket / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, secrets, NetworkPolicy)
export WL="deploy/$SERVICE"                # Technitium runs as a Deployment
export ADMIN_SECRET="secret-${PREFIX}-${APP}-admin-password"
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"

# Two helpers used below:
# podenv    - the environment the Technitium container was given, read from the pod spec
podenv() { kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}={.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}'; }
# incluster - run curl from a throwaway pod inside the namespace
incluster() { kubectl run "lab-curl-$RANDOM" -n "$NS" --rm -i --restart=Never --quiet \
  --image=curlimages/curl -- "$@"; }
```

Run the derived-name block again after Task 1, once the namespace exists. Two more variables come
from the running deployment and are set in Task 1: `HOST` (the public HTTPS hostname) and `URL`.
Some foundation commands below say `LB_IP`; Task 1 sets it to the Gateway address.

---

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

What the defaults give you: one Technitium pod (0.5 vCPU / 512 MiB limits) and exactly one replica
(`min_instance_count = max_instance_count = 1`, so the HPA stays at 1 pod); a **Deployment** with the
**RollingUpdate** strategy (inferred because no NFS is mounted); the config bucket
`gcs-<service>-config` mounted at `/etc/dns` through GCS Fuse; the admin password in Secret
Manager, synced into the namespace; no database, no Cloud SQL proxy, no NFS, no Redis and no init
job; a Gateway with a reserved global IP, a Google-managed certificate and a
`<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); and a backups bucket
`gcs-<service>-backups`. The Service is a `ClusterIP` on port 5380 only.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **TechnitiumDNS (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then mirrors the
   Technitium image into Artifact Registry (there is no build), creates the namespace, the config
   and backups buckets, the password secret and its sync, the Deployment and the Gateway.
   Technitium creates its configuration in `/etc/dns` on first start. A first deploy takes
   roughly **15–30 minutes**, plus certificate time.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE`, `PREFIX` and `ADMIN_SECRET` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect one Deployment `$SERVICE` with one pod (the app container plus the GCS Fuse sidecar the
   CSI driver injects); a `ClusterIP` Service on 5380; an HPA with 1 to 1 pods, no PodDisruptionBudget (one
   replica), no jobs, the CronJob `$SERVICE-files-export` (the files backup, Lab 17; read from the
   code); and a Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   The Gateway is the only public entry point. `service_type` defaults to `LoadBalancer`, but while
   the Gateway is on the foundation creates the Service as `ClusterIP`, so nothing can bypass IAP
   (Lab 5) or Cloud Armor (Lab 21) — and nothing publishes port 53 either.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** Technitium serves its console page at `/` without authentication; that is the path
   of every probe and of the Gateway health check, which needs a literal `200`:

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$URL/"
   curl -s "$URL/" | grep -o "<title>[^<]*</title>"          # <title>Technitium DNS Server</title>
   ```

   *The title and the generated-password sign-in below were recorded in an earlier test (2026-09-15); the 2026-08-12 baseline recorded the Service answering 200.*

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" deploy/"$SERVICE" 5380:5380`, then use
   > `http://localhost:5380` in place of `$URL`.

2. **Check what Technitium was given:**

   ```bash
   podenv | grep -E "^DNS_SERVER_"
   # DNS_SERVER_WEB_SERVICE_HTTP_PORT=5380
   # DNS_SERVER_LOG_FOLDER_PATH=/etc/dns/logs
   # DNS_SERVER_ADMIN_PASSWORD=<PREFIX>-secrets      (a secretKeyRef: the value is in the Secret)
   kubectl exec -n "$NS" "$WL" -- sh -c 'df -h /etc/dns; ls /etc/dns'
   # a fuse filesystem ; the config files, zones/ and logs/
   ```

   A secret-backed variable has an **empty** `.value` in the pod spec — it comes through
   `valueFrom.secretKeyRef`. Read `valueFrom` before concluding a secret is missing.

3. **Sign in.** Read the password and open `$URL` in a browser as **`admin`**:

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   The password is applied **only on the first boot**, when `/etc/dns` holds no account yet; after
   that the account lives in the bucket. Changing the password in the console is the only way to
   rotate it — a new secret version is ignored by a running installation. Anyone who can read the
   secret can sign in until you change it.

4. **Prove the zone storage persists** — the same check an earlier test made. Sign in through the REST
   API, create a zone and a record (the `/api/...` paths are Technitium's own API), delete the pod,
   and read them back with a fresh sign-in:

   ```bash
   PASS=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT")
   TOKEN=$(curl -s "$URL/api/user/login?user=admin&pass=$PASS" \
     | python3 -c "import json,sys; print(json.load(sys.stdin)['token'])")
   curl -s "$URL/api/zones/create?token=$TOKEN&zone=lab.test&type=Primary"
   curl -s "$URL/api/zones/records/add?token=$TOKEN&domain=www.lab.test&zone=lab.test&type=A&ipAddress=10.0.0.10"
   gcloud storage ls "gs://gcs-$SERVICE-config/zones/"     # the zone file (it can take a moment to appear)

   kubectl delete pod -n "$NS" -l app="$APP"
   kubectl rollout status "$WL" -n "$NS" --timeout=600s
   TOKEN=$(curl -s "$URL/api/user/login?user=admin&pass=$PASS" \
     | python3 -c "import json,sys; print(json.load(sys.stdin)['token'])")
   curl -s "$URL/api/zones/records/get?token=$TOKEN&domain=www.lab.test&zone=lab.test"
   ```

   The record is still there. Checking the sign-in **and** the zone together matters: a lost
   volume would make Technitium bootstrap a new `admin` with the same secret, so the sign-in alone
   would still work while the zones were gone.

5. **Remember: no client can resolve names against this deployment.** The zone you created is
   served nowhere; only the console and API are reachable. `kubectl get svc -n "$NS"` shows port
   5380 and nothing else.

What the baseline provisioned, in one view:

```bash
gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}" --format="value(name)"   # the admin password
gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" # config, backups
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.volumes[*]}{.name}{"  "}{.csi.volumeAttributes.bucketName}{"\n"}{end}'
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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Labels reached the live Kubernetes objects (they existed before this update)
kubectl get ns "$NS" --show-labels | tr ',' '\n' | grep -E "env=|cost-team="
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.labels}{"\n"}'          # contains cost-team: platform

# ...and the config bucket
gcloud storage buckets describe "gs://gcs-$SERVICE-config" --format="yaml(labels)"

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
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) to see request and CPU panels move.

#### Watch out for

- Labels must be lowercase keys/values (GCP label rules). An invalid label fails the apply on the first GCP resource that rejects it.
- `support_users` is for alerting only. Access to the console is controlled by IAP (Lab 5) and Technitium's own `admin` account, not by this list.

#### Revert

```hcl
support_users   = []
resource_labels = {}
```

Reverting deletes the channels, alerts and dashboard (unless another monitoring feature — an uptime check or `alert_policies` — keeps monitoring switched on).

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** Change what operators see about the application without disturbing any resource name, and know which identity field must never change.

**You will:** set a display name and description and find where they surface · understand why `application_name` is fixed · pin `application_version` to an exact Technitium release.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"technitiumdns"` | **No** | Internal identifier for the application. (e.g., 'technitiumdns', 'technitiumdns-internal') |
| `application_display_name` | `"TechnitiumDNS"` | Yes | Human-readable name for the application. (e.g., 'TechnitiumDNS', 'TechnitiumDNS Internal') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Technitium DNS Server admin console on GKE') |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image. Use a postgresql-prefixed tag (e.g., 'latest', 'postgresql-v2.11.3'). |

#### Step 1 — Configure

```hcl
application_display_name = "Lab TechnitiumDNS"               # shows up in the dashboard title
application_description  = "Lab DNS console"                  # documentation only
```

`application_name` names the namespace, the Deployment, the config bucket and the password
secret; changing it on a running deployment creates a new, empty Technitium beside the old one
(new bucket, new password).

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab TechnitiumDNS"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Explore further

- **Pin a release:** set `application_version` to an exact tag of `technitium/dns-server` (check
  the project's tags on Docker Hub; Technitium versions look like `13.6.0`, without a prefix). The
  image is mirrored again under the new tag — there is no build — and the pod is replaced:
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. *Code only
  on TechnitiumDNS.*

#### Watch out for

- The field's description suggests a *"postgresql-prefixed tag"* such as `postgresql-v2.11.3`.
  That text was copied from another module: Technitium publishes no such tag, and a tag that does
  not exist makes the mirror step fail. Use a real Technitium tag.
- `application_version = "latest"` does not pin anything: a later re-mirror can bring a newer
  Technitium without you choosing it. Copy `/etc/dns` first (Lab 17) before changing versions.

#### Revert

```hcl
application_display_name = "TechnitiumDNS"
application_description  = "Technitium DNS Server admin console on GKE"   # or the value you had
application_version      = "latest"     # only if you pinned it
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how big the Technitium pod is and how many run, choose between horizontal (HPA) and vertical (VPA) autoscaling, and learn which runtime settings are applied only when the workload is created.

**You will:** read the runtime settings back · lengthen the load-balancer timeout · change `container_resources`, the size field here, and see the pod replaced · understand why Technitium stays at one replica · read what `workload_type` does.
**Time:** 20 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false to provision supporting infrastructure only. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA). Recommended for GKE Autopilot clusters to reduce cost. |
| `container_image_source` | `"prebuilt"` | **No** | Determines how the container image is sourced. Defaults to 'prebuilt' — the official technitium/dns-server image works unmodified with env-var configuration, so no custom Cloud Build wrapper is needed. 'custom' is accepted for forward-compatibility but this module ships no Dockerfile by default. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Sets the HPA minReplicas field. (e.g., 1, 2) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed. Sets the HPA maxReplicas field. (e.g., 10, 20) |
| `container_image` | `""` | Yes | Image URI deployed to GKE. (e.g., 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `5380` | Yes | TCP port that the application listens on inside the container. TechnitiumDNS's web admin console defaults to 5380. |
| `container_resources` | see `variables.tf` | Yes | CPU/Mem limits for the TechnitiumDNS container. Example: &#123; cpu_limit = "500m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds the load balancer waits for a backend pod response. Valid range: 0–3600. (e.g., 300) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Dockerfile/Context for custom builds. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. Recommended to avoid registry rate limits. |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod for secure Unix socket connections to Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |
| `workload_type` | `"Deployment"` | **No** | Kubernetes workload controller type. Use 'Deployment' for stateless workloads (default for TechnitiumDNS). |

**Why one replica.** Every Technitium pod would mount the **same** config bucket at `/etc/dns`
and read and write the same configuration, zone and log files. Technitium is a single-instance
server: two pods would overwrite each other's files and each would only know about changes made
through it. Keep `min_instance_count = max_instance_count = 1`. On GKE there is no scale-to-zero:
the foundation always runs at least one pod, so Technitium's own timed work (block-list updates,
statistics) keeps running when nobody uses the console.

**Rollouts briefly overlap.** With no NFS mounted, the foundation infers **RollingUpdate**, so
during an update the new pod starts while the old one still has `/etc/dns` mounted. For a console
that is rarely written this is usually harmless; avoid making changes in the console while an
update rolls out. *Not tested.* `deployment_strategy = "Recreate"` (Lab 6) removes the overlap at
the cost of a short gap.

**Which size fields are live.** On this module `container_resources` is live: `technitiumdns.tf`
passes its `cpu_limit`/`memory_limit` into the Technitium configuration and its requests and
ephemeral-storage fields to the foundation. There are no separate `cpu_limit`/`memory_limit`
fields on this form. A changed size replaces the pod.

**`workload_type`** defaults to `Deployment`. `StatefulSet` only makes sense together with a
per-pod disk — Lab 7 walks through that.

**`container_image_source`** is `prebuilt`: the official image is pulled and mirrored, nothing is
built. `custom` would build from a Dockerfile, and this module ships none.

**`container_protocol`** stays `http1`: the console and API are plain HTTP/1.1.

#### Step 1 — Configure

```hcl
timeout_seconds = 600            # LB backend timeout
container_resources = {
  cpu_limit    = "500m"
  memory_limit = "1Gi"           # the pod is replaced with this size (see Verify)
}
```

#### Step 2 — Apply

**Update**. The backend timeout is updated on the Gateway policy, and the pod is replaced with the
new size (the old and the new pod overlap briefly, see above). ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1: the pod is never doubled
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].resources}{"\n"}'
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Expected: the Deployment shows the size you set (`500m` CPU / `1Gi`; Autopilot can round a size up
to one it allows), and the pod is replaced with it. *Read from the code
(`App_GKE/container_sizes.tf`); the linked record is older.*

#### Explore further

- `enable_vertical_pod_autoscaling = true` (with `min_instance_count = 1`) adds a VPA that resizes
  the pod by recreating it — read its recommendation with `kubectl get vpa -n "$NS"` before
  trusting it. *Code only on TechnitiumDNS.*
- `container_image = "technitium/dns-server:<tag>"` overrides the image the configuration picks;
  leave it empty and use `application_version` (Lab 3) instead.

#### Watch out for

- **Do not raise `max_instance_count` above 1.** Nothing in the module stops you, and a second pod
  would write the same files in the bucket.
- `service_annotations` and `service_labels` are **create-time only** on a
  running deployment: green apply, no diff, no change. Resize in a quiet period: the pod is replaced
  (the bucket keeps the data).
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `enable_cloudsql_volume = true` is refused at plan time while `database_type = "NONE"`;
  `cloudsql_volume_mount_path` has nothing to act on.

#### Revert

```hcl
timeout_seconds     = 300
container_resources = { cpu_limit = "500m", memory_limit = "512Mi" }
```

---

### Lab 5 — Identity-Aware Proxy (Group 5)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the console.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (it is, by default, through `enable_custom_domain = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access the TechnitiumDNS admin console. Strongly recommended — the console otherwise relies solely on its own admin password. |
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
enable_custom_domain    = true                       # Gateway with HTTPS (the default)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Try it first **without** the client ID/secret: the plan fails — this module's own `validation.tf` refuses `enable_iap = true` without both credentials, and the foundation carries the same check. Then fill them in and **Update**. ~5–10 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`* (Group 20), which calls the same Foundation code; this step was not re-run on this module. On this module the IAP fields are Group 5.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Technitium's own login page (IAP sits in front of Technitium's `admin` login; it does not replace it). A user not on the list sees an IAP access-denied page.

#### Explore further

- Try `enable_cdn = true` with IAP on: the plan fails — *"Cloud CDN and IAP cannot be enabled together."*

#### Watch out for

- IAP protects only the **Gateway** path. With the Gateway on, a `LoadBalancer` Service is created as `ClusterIP`, so there is no second address; `service_type = "NodePort"` is not converted and is not behind IAP — don't combine them.
- Scripts that call Technitium's REST API through `$URL` (as in Task 2) receive a Google sign-in redirect instead of JSON once IAP is on. Use a port-forward for API work, or send an IAP-issued identity token. *Not tested.*
- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps in the same project to the same people.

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

> **Objective:** give Technitium extra settings and secrets, isolate the namespace with a NetworkPolicy, and tune shutdown and rollout timing, while keeping the load-balancer path working.

**You will:** pass a plain env var · inject a Secret Manager secret · watch a token-named value become a Kubernetes Secret · enable network segmentation and prove the console still serves · tune the grace period and rollout timeout.
**Time:** 30 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1. Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh — both optional and not used here.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the pod at runtime. Use for non-sensitive TechnitiumDNS configuration, e.g. &#123; DNS_SERVER_DOMAIN = "dns.example.com", DNS_SERVER_FORWARDERS = "1.1.1.1,8.8.8.8" }. See github.com/TechnitiumSoftware/DnsServer/blob/master/DockerEnvironmentVariables.md for the full DNS_SERVER_* list. |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. Valid range: 0–300. (e.g., 30) |
| `gke_cluster_name` | `""` | **No** | Name of the target GKE Autopilot cluster. Leave empty to auto-discover a Services_GCP-managed cluster. |
| `namespace_name` | `""` | **No** | Kubernetes namespace in which the TechnitiumDNS workload is deployed. Leave empty to auto-generate from application_name and tenant_id. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Yes | Kubernetes Service session affinity. Use 'None' for stateless or 'ClientIP' to pin requests to the same pod. |
| `enable_multi_cluster_service` | `false` | Yes | Registers the service with GKE Multi Cluster Services for cross-cluster routing. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Injects Anthos Service Mesh (Istio) sidecar proxies into the pod. |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits for the pod to terminate before force-killing. (e.g., 30) |
| `deployment_timeout` | `1800` | Yes | Maximum seconds to wait for the GKE deployment to reach a healthy state before reporting failure. (e.g., 600) |
| `network_tags` | `[]` | Yes | GCE network tags applied to GKE nodes in the cluster. Used for firewall rules. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_network_segmentation` | `false` | **No** | Applies Kubernetes NetworkPolicy rules to restrict pod-to-pod traffic within the namespace. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

This module puts the environment-variable settings in the same group as the cluster settings.

**Technitium's own `DNS_SERVER_*` variables are first-boot settings.** The description of
`environment_variables` suggests `DNS_SERVER_DOMAIN` and forwarder settings. Technitium reads
those, like the admin password, when it creates its configuration on the very first boot; on a
deployment whose `/etc/dns` already holds a configuration they are expected to have no effect,
and the console is where you change them. *Upstream behaviour; not exercised for this guide.* So
this lab uses neutral lab variables to show the mechanism.

`deployment_strategy` is passed to the foundation (`TechnitiumDNS_GKE/main.tf`) even though its
description says *"Not referenced"*. Left `null`, the foundation infers `RollingUpdate` (no NFS
is mounted); `"Recreate"` stops the old pod before the new one starts (Lab 4).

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
  LAB_MODE      = "demo"                    # plain value
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
enable_network_segmentation      = true     # default-deny with explicit allow rules
termination_grace_period_seconds = 60
deployment_timeout               = 2400
deployment_strategy              = "Recreate"   # optional: no overlap on /etc/dns during updates
```

#### Step 2 — Apply

**Update**. A NetworkPolicy is created, the Secrets are updated, and the Technitium pod is
replaced. ~5–10 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`* for the env/secret delivery, and on `Homepage_GKE` (2026-11-18 representative run) for the NetworkPolicy, which call the same Foundation code; these steps were not re-run on this module.

```bash
podenv | grep -E "^LAB_"
# LAB_MODE       demo
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get networkpolicy -n "$NS"                                   # <PREFIX>-namespace-isolation
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"  "}{.spec.template.spec.terminationGracePeriodSeconds}{"\n"}'   # Recreate  60
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                     # 200: the Gateway path still works
```

The policy allows traffic inside the namespace, the load-balancer and health-check ranges, DNS,
outbound TCP 443, the NFS server and the Redis port.

#### Explore further

- Start a throwaway pod in another namespace and try to reach Technitium directly — it should
  time out: `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local:5380/`.
- Add a new version to the secret and watch the Kubernetes Secret follow within ~2 minutes; the
  **running** pod keeps the old value until it restarts.

#### Watch out for

- **Outbound traffic is limited to 443** (plus DNS, NFS and Redis). Technitium's recursive
  resolution and forwarders use port 53, and plain-HTTP block-list URLs use 80 — with segmentation
  on, those cannot leave the pod. Block lists over HTTPS still download. *Code only.*
- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `service_type` is ignored while the Gateway is on (Task 1); `LoadBalancer` becomes `ClusterIP`.
- `network_tags` is accepted and changes nothing on the nodes (Autopilot manages them).
- `secret_rotation_period` only schedules notifications; it rotates nothing — and the admin
  password is not re-read after the first boot anyway.

#### Revert

```hcl
environment_variables            = {}
secret_environment_variables     = {}
enable_network_segmentation      = false
termination_grace_period_seconds = 30
deployment_timeout               = 1800
deployment_strategy              = null
```

Then delete the lab secret: `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Move Technitium's `/etc/dns` from the GCS bucket to a per-pod block disk on a throwaway deployment, prove persistence with a write–restart–read, and see what happens to the bucket.

**You will:** read how the module switches the mount · convert to a StatefulSet with a 10 GiB HDD PVC at `/etc/dns` · sign in, create a zone, delete the pod, read it back · read the two backup fields in this group.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk (kept until you delete it) · **Prerequisites / external setup:** a **throwaway** deployment — the switch starts Technitium on an empty disk and deletes the config bucket.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup job. Leave empty to disable. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7, 30) |
| `stateful_pvc_enabled` | `null` | **No** | Enables PersistentVolumeClaim templates in the StatefulSet spec (block PVC, not gcsfuse). TechnitiumDNS persists its config/zone/log data on a GCS FUSE volume at /etc/dns by default; set true (with stateful_pvc_mount_path = /etc/dns) for a real block device instead — the module automatically disables the GCS volume in that case to avoid a double-mount. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Only used when stateful_pvc_enabled is true. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/etc/dns"` | **No** | Filesystem path inside each pod container where the per-pod PVC is mounted. For TechnitiumDNS this is /etc/dns (zones, settings, logs). (e.g., '/etc/dns') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service alongside the StatefulSet. |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created, updated, and deleted in the StatefulSet. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update Strategy for StatefulSet. 'RollingUpdate' vs 'OnDelete'. |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave fsGroup unset. |

**How the switch works.** `technitiumdns.tf` sets `enable_gcs_storage_volume = !stateful_pvc_enabled`.
With `stateful_pvc_enabled = true` the Technitium configuration drops both its `/etc/dns` volume
**and** its `config` bucket, and the PVC is mounted at `stateful_pvc_mount_path`, which already
defaults to the right path, `/etc/dns`. One path, one owner — there is no double mount to resolve.

**What happens to the bucket.** The config bucket is declared with `force_destroy = true`, so
removing it from the module's bucket list **deletes it with its contents** — your zones, settings
and logs — in the same apply. The new disk starts empty, Technitium creates a fresh configuration
and a new `admin` with the password from Secret Manager. Copy `/etc/dns` out first (Lab 17) if
the data matters. *Read from the code; not exercised in a test.*

**The two backup fields** in this group. Technitium has no database, so the foundation creates
no `db-export` CronJob; it creates the CronJob `<service>-files-export` on `backup_schedule`
instead. On the baseline that job copies the config bucket into `files/config/` of
`gcs-<service>-backups` and writes no archive, so `backup_retention_days` has nothing to remove.
With the disk of this lab the scheduled pod takes a snapshot of the disk, makes a temporary disk
from it, and the job `<service>-files-archive` writes `backups/backup-<time>.tar.gz` from it;
after a new archive is complete it removes its own archives older than `backup_retention_days`
and keeps the newest three. It is not a bucket lifecycle rule. *Read from the foundation's code
(`App_GKE/files_backup.tf`); not run on Technitium.*

#### Step 1 — Configure

On a throwaway deployment:

```hcl
workload_type              = "StatefulSet"
stateful_pvc_enabled       = true
stateful_pvc_mount_path    = "/etc/dns"     # the default — Technitium's data directory
stateful_pvc_size          = "10Gi"
stateful_pvc_storage_class = "rad-hdd-rwo"     # HDD: keeps SSD_TOTAL_GB quota free
```

#### Step 2 — Apply

The form warns: `workload_type` and `stateful_pvc_enabled` are not update-safe. The Deployment
`$SERVICE` is **destroyed**, the config bucket is deleted, and a StatefulSet `$SERVICE` is created
on an empty disk. ~10 minutes. Then:

```bash
export WL="sts/$SERVICE"
```

#### Step 3 — Verify

*Verified on `App_GKE`* (Group 7) for the StatefulSet and PVC mechanism; the Technitium mount switch is *code only*.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl exec -n "$NS" "$SERVICE-0" -- sh -c 'df -h /etc/dns; ls /etc/dns'
# a block device (not fuse) ; a fresh configuration
gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}-config"   # empty: the bucket is gone
```

Repeat Task 2, step 4 (create `lab.test`, delete the pod with
`kubectl delete pod "$SERVICE-0" -n "$NS"`, read the record back). Technitium runs as root, so
`stateful_fs_group = 0` is fine (an earlier test confirmed the process user).

#### Explore further

- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails rather than silently dropping the disk.

#### Watch out for

- **Do this only on a throwaway deployment.** The switch deletes the config bucket and its
  contents; reverting does not bring them back — it creates a new, empty bucket.
- `stateful_fs_group` is create-time only on a StatefulSet.
- The default class `standard-rwo` is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on
  lab projects; scaling to zero **keeps** PVCs.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). The change has usually landed: run **Update** again unchanged.

#### Revert

```hcl
workload_type              = "Deployment"
stateful_pvc_enabled       = null
stateful_pvc_storage_class = "standard-rwo"
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`) on a **new, empty**
config bucket: Technitium starts a fresh configuration. **PVCs are not deleted with the
StatefulSet** — remove it to stop paying: `kubectl delete pvc data-$SERVICE-0 -n "$NS"`.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, sized so a rollout and the GCS Fuse sidecar still fit.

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

The four size fields are passed to the foundation; an empty value leaves that dimension
unlimited. The object-count limits (`pods`, `services`, `persistentvolumeclaims`) are not on this
module's form, so the foundation's defaults apply: 20 pods, 10 Services, 5 PVCs. The GCS Fuse
sidecar the CSI driver injects is counted too; the foundation gives it explicit limits (250m CPU,
256 MiB) so a quota can admit it.

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "2"       # Technitium (0.5) + its Fuse sidecar, twice over for a
quota_cpu_limits      = "4"       # RollingUpdate surge or a Job
quota_memory_requests = "2Gi"     # binary suffix: "2Gi", never "2"
quota_memory_limits   = "4Gi"
```

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Hard: requests.cpu 2, limits.cpu 4, requests.memory 2Gi, limits.memory 4Gi, pods 20, services 10, persistentvolumeclaims 5
```

Expected: `Used` shows the one Technitium pod, well under `Hard`.

#### Explore further

- Set `quota_memory_requests = "8"`: the plan fails on variable validation before anything changes.

#### Watch out for

- The quota counts **every** pod in the namespace — Technitium, Jobs and any `additional_services`
  (Lab 11). With **RollingUpdate** (the inferred default) an update briefly runs two Technitium
  pods; a quota sized for exactly one pod blocks the rollout.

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

> **Objective:** see what keeps a single-replica Technitium available through voluntary disruptions, what the spread settings add, and why the custom SQL fields in this group have nothing to run against.

**You will:** confirm there is no PodDisruptionBudget at one replica · add topology spread constraints and read them on the pod spec · read why custom SQL scripts never run here.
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

**What applies here.** The foundation creates a PodDisruptionBudget only when
`max_instance_count` is above 1 (`App_GKE/pdb.tf`), and Technitium stays at one replica (Lab 4),
so `enable_pod_disruption_budget` and `pdb_min_available` have nothing to act on. A node upgrade
evicts the single pod and the Deployment starts it again with the same bucket — a short outage of
the console. `enable_topology_spread` and `topology_spread_strict` are passed on and add
constraints to the pod template, but with one pod there is nothing to spread.

**Custom SQL scripts** run against the app's Cloud SQL database. Technitium has none. With
`enable_custom_sql_scripts = true` the plan fails: *"enable_custom_sql_scripts = true requires
database_type to be set to a valid database engine (not "NONE")."* (`App_GKE/validation.tf`).
Leave it off.

#### Step 1 — Configure

```hcl
enable_topology_spread = true
topology_spread_strict = false    # never strict with one replica
```

#### Step 2 — Apply

**Update**. The pod template gains the constraints, so the pod is replaced. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`* (Group 9), which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
kubectl get jobs -n "$NS"                                   # no …-custom-sql-scripts
```

The PDB skip at one replica and the SQL guard are read from the code (`App_GKE/pdb.tf`,
`App_GKE/validation.tf`) — *code only* on TechnitiumDNS.

#### Watch out for

- Raising replicas to get a PDB is not an option here (Lab 4).
- Turning on `enable_custom_sql_scripts` is refused at plan time; nothing is changed.

#### Revert

```hcl
enable_topology_spread = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a pod is started, alive and ready — through the variables that are actually live on this module — and add synthetic and metric-based monitoring.

**You will:** change the liveness/readiness timing through `health_check_config` and see it on the live pod **and** in the Gateway health check · lengthen the startup probe · create an uptime check · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness Probe config. TechnitiumDNS's web console serves its root path ('/') unauthenticated as soon as it boots. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup Probe config. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 20, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime Check config. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**Which probe settings are live.** `technitiumdns.tf` maps `liveness_probe = var.health_check_config`
and `startup_probe = var.startup_probe_config` into the Technitium configuration, and the
foundation reads its probes from that configuration. So on this module, unlike most GKE modules:

- **`health_check_config` is live.** It drives kubelet's liveness *and* readiness probes and,
  because the foundation mirrors it into the Gateway's `HealthCheckPolicy`, the load-balancer
  health check too — which needs a literal **200**. It defaults to `/`, where Technitium serves its
  console page unauthenticated.
- **`startup_probe_config` is live** and also defaults to `/` (20 s initial delay, 30 attempts 10 s
  apart — about five minutes for a first start).

The 2026-08-12 test record notes the same wiring ("`health_check_config` is the live knob").

#### Step 1 — Configure

```hcl
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"                # must return a literal 200
  initial_delay_seconds = 30
  timeout_seconds       = 10
  period_seconds        = 20                 # visible change (default 30)
  failure_threshold     = 4
}
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"
  initial_delay_seconds = 20
  timeout_seconds       = 10
  period_seconds        = 10
  failure_threshold     = 36                 # up to ~6 minutes
}
uptime_check_config = {
  enabled        = true
  path           = "/"
  check_interval = "60s"                     # note the field name: check_interval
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

**Update**. The pod template changes (the pod is replaced), the `HealthCheckPolicy` is updated,
and an uptime check and an alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.periodSeconds}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.failureThreshold}{"\n"}'
# 20  /  36
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

#### Explore further

- Run the probe the way kubelet does, from inside the namespace, without following redirects:
  `POD_IP=$(kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].status.podIP}'); incluster -s -o /dev/null -w '%{http_code}\n' "http://$POD_IP:5380/"` → expect `200`.

#### Watch out for

- **Edit `health_check_config`.** There is no `liveness_probe` field on this form. Advice written
  for other GKE modules ("`health_check_config` is inert, change `liveness_probe`") is inverted
  here.
- Point `health_check_config` only at a path that returns a literal 200. An API path such as
  `/api/user/session/get` needs a token and would fail, leaving kubelet restarting the pod and the
  Gateway serving 503.
- `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; the HTTP response
  through the Gateway is the signal.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped
  without an error and the default is used.

#### Revert

```hcl
health_check_config  = { enabled = true, path = "/" }
startup_probe_config = { enabled = true, path = "/" }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service the app reaches by an injected URL.

**You will:** add an ordered chain of Jobs (Technitium has none by default) · add a CronJob and run it on demand · add an `nginx` sibling and read its injected URL.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Init Jobs. Kubernetes Jobs to run before app starts. TechnitiumDNS needs no database-init job (no external database); this list is passed through unchanged for any custom bootstrap job you wish to add (e.g. pre-seeding zones). IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. (e.g., '0 2 * * *') |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services. Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # Technitium has no default job, so nothing needs restating
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
  },
  {
    name            = "lab-dependent"
    image           = "curlimages/curl:8.11.1"
    command         = ["sh", "-c"]
    args            = ["echo dependent start"]
    depends_on_jobs = ["lab-base"]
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

**Update**. New Jobs, a CronJob, a Deployment + Service for `nginx`, and a rollout of Technitium (it gains `NGINX_URL`). The apply waits ~45 s for `lab-base`. ~8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy -n "$NS"                                              # $SERVICE, $SERVICE-nginx
podenv | grep -E "^NGINX_URL="
incluster -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE-nginx:80"   # 200
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- A Job can call Technitium's API in-cluster at `http://$SERVICE:5380/api/...` — for example to create zones from a script. It needs the admin password: reference the module's secret with `secret_env_vars`. *Code only.*

#### Watch out for

- The Technitium configuration rebuilds each job from a fixed list of fields (name, image, command, args, env, secret env, resources, retries, mounts, dependencies, `execute_on_apply`, `script_path`); any other key is dropped. Give every job its own `image`.
- A Job can mount the config bucket by name (`mount_gcs_volumes = ["config"]`), but must not write
  to it while Technitium runs — it would be a second writer on the same files.
- Init Jobs run alongside Technitium; on GKE they do not hold back the Deployment.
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

**You will:** enable Binary Authorization in `ALWAYS_ALLOW` mode and read back the cluster and project policy · walk through the CI/CD and Cloud Deploy settings.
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
enable_binary_authorization = true   # the policy stays as it is; the default lets every image run
```

`binauthz_evaluation_mode` is a hidden field this module declares but never passes to the
foundation (Appendix), so the mode is always the foundation's default, `ALWAYS_ALLOW`.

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
kubectl get pods -n "$NS"                                      # Technitium still Running
```

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations and the cluster checks images; both are set in `Services_GCP`. Then every pod in the cluster goes through the same policy.

The CI/CD trigger builds an image from **your** repository's Dockerfile. Technitium is deployed from a prebuilt upstream image and this module ships no Dockerfile, so the pipeline only makes sense if you maintain your own Technitium image.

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

#### Watch out for

- The Binary Authorization policy is a **project-wide singleton**: tightening it affects every workload in every namespace of the project, not just this app.
- Cloud Deploy without the CI/CD trigger is refused at plan time — releases come only from the pipeline.
- Under Cloud Deploy each stage is a separate namespace with its own workload; each stage would get its own Technitium configuration. *Code only.*

#### Revert

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — NFS Storage (Group 13)

> **Objective:** see what the NFS settings would add to the pod, and why Technitium's state is not on NFS.

**You will:** confirm the baseline mounts no NFS · read what `enable_nfs = true` would change · learn why `/etc/dns` stays on the bucket.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. The deployment ID is appended to ensure uniqueness. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**What applies here.** `enable_nfs` defaults to `false` and Technitium never uses an NFS share:
its state is in `/etc/dns` on the config bucket (or on the Lab 7 disk). Turning NFS on mounts the
shared Services_GCP NFS export at `nfs_mount_path` (`/mnt/nfs`), where nothing writes, and it
changes the inferred update strategy from `RollingUpdate` to `Recreate`. It is also what makes the
NFS-hosted Redis address available (Lab 15), which Technitium does not use either. Leave it off.

#### Step 1 — Configure

Nothing to change.

#### Step 2 — Apply

None.

#### Step 3 — Verify

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'                       # RollingUpdate
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.volumes[?(@.nfs)].name}{"\n"}'  # empty: no NFS volume
podenv | grep -E "^NFS_SERVER_IP=" || echo "no NFS variables"
```

#### Watch out for

- Do not set `nfs_mount_path = "/etc/dns"` with NFS on: the plan refuses two volumes at one path,
  and if it did not, Technitium's data would move to an empty share.

#### Revert

Nothing to revert.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** read back the bucket that holds `/etc/dns`, add a second bucket and mount without losing the first, and encrypt the buckets with a customer-managed key.

**You will:** read the `/etc/dns` mount from the pod · add an `assets` bucket and mount it at `/srv/gcs` beside the `config` mount · write a file from the pod and find it in the bucket · enable CMEK.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Additional Cloud Storage bucket configurations. The TechnitiumDNS config bucket (mounted at /etc/dns) is automatically created; leave as default unless you need additional buckets. |
| `gcs_volumes` | `[]` | **No** | Additional GCS Fuse Volumes mounted via CSI. The TechnitiumDNS config bucket (mounted at /etc/dns) is automatically added, unless stateful_pvc_enabled = true (block PVC takes over that path instead). |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the Cloud KMS encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from Artifact Registry. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

**How TechnitiumDNS uses this group.** The Technitium configuration adds one bucket,
`gcs-$SERVICE-config` (through the module's own bucket list, so it exists whatever you put in
`storage_buckets`), and mounts it with GCS Fuse at `/etc/dns`, read-write. Everything Technitium
keeps — settings, `auth.config`, zone files, statistics and logs — is there.

**Your `gcs_volumes` entries are added to that mount.** The foundation joins your list and the
module's own by `name` (`App_GKE/modules.tf`, `final_gcs_volumes_raw`). Only an entry named `config`
replaces the `/etc/dns` mount, so do not use that name. With another path, Technitium writes a fresh
first-run configuration on the pod's ephemeral disk, and your zones are gone from view (they are
still in the bucket). *Read from the code; not exercised in a test.*

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [
  {
    name       = "assets"              # matches name_suffix, so bucket_name is derived
    mount_path = "/srv/gcs"            # NOT /etc/dns
    readonly   = false
    # mount_options REPLACES the defaults, so restate them
    mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                     "file-mode=0664", "dir-mode=0775"]
  },
]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket and possibly a KMS key are created, and the pod is recreated with both mounts. ~8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module. `/etc/dns` being the GCS Fuse mount of the config bucket was observed on TechnitiumDNS in an earlier test (2026-09-09).

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].volumeMounts[*]}{.name}{"  "}{.mountPath}{"\n"}{end}'
# config  /etc/dns   and   assets  /srv/gcs    — if /etc/dns is missing, see Watch out for
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
kubectl exec -n "$NS" "$WL" -- sh -c 'echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

Then sign in (Task 2, step 3): your `lab.test` zone from Task 2 is still listed, which shows the
`config` mount survived.

#### Explore further

- Note the backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless of `storage_buckets`.
- Technitium runs as root, so the Fuse mounts are writable without `uid=`/`gid=` options.

#### Watch out for

- **Do not name a `gcs_volumes` entry `config`.** With another path it moves Technitium onto the
  pod's ephemeral disk with no error. Read the mounts back after every update that touches this
  field.
- A write through GCS Fuse can take a moment to appear in the bucket (an earlier test saw a zone file
  appear shortly after the API answered `ok`).
- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**. The `config` bucket is added by the module and is not affected — except by Lab 7's switch.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.

#### Revert

```hcl
gcs_volumes            = []        # the module's own /etc/dns mount stays
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** see what `enable_redis` injects into the pod, and confirm Technitium does not use it.

**You will:** turn Redis on with the default host · read the injected variables · turn it off again.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** the Services_GCP NFS server (it co-hosts Redis), or a Redis host of your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Injects `REDIS_HOST`, `REDIS_PORT` and (without a password) `REDIS_URL`. Requires a host: `redis_host`, or NFS (plan-time check). Set `false` for apps that do not use Redis. |
| `redis_host` | `""` | Yes | Redis host; empty = the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM). |
| `redis_port` | `"6379"` | Yes | Port; validated as a number at plan time. |

**What applies here.** `enable_redis` defaults to `false`, which is right: Technitium has no Redis
client. Turning it on makes the foundation inject `REDIS_HOST`, `REDIS_PORT` and `REDIS_URL`; with
`redis_host` empty the host is the Services_GCP NFS server, which co-hosts Redis, and the plan
checks that a host exists. Technitium ignores all three. The 2026-08-12 record ran this group in
its rotation with `redis_host` empty and it passed — the foundation injected the NFS-hosted Redis
address. `redis_auth` is declared but not passed on by this module (Appendix).

#### Step 1 — Configure

```hcl
enable_redis = true
redis_host   = ""        # empty = the NFS server's IP
redis_port   = "6379"
```

#### Step 2 — Apply

**Update**. The pod is replaced with three more environment variables. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this group also passed on TechnitiumDNS in the 2026-08-12 GKE record.

```bash
podenv | grep -E "^REDIS_"
# REDIS_HOST=<the NFS server IP>  REDIS_PORT=6379  REDIS_URL=redis://<the NFS server IP>:6379
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"     # 200: nothing changed for Technitium
```

#### Watch out for

- Nothing uses these variables. Enabling Redis here only adds configuration noise.

#### Revert

```hcl
enable_redis = false
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand Technitium's "no database" configuration, why `database_type` must stay `NONE`, and that the other database settings do nothing.

**You will:** confirm there is no Cloud SQL database, user or proxy · see which fields in this group do nothing · read why changing `database_type` would provision a database nothing uses.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Database engine. TechnitiumDNS has no external database (zones/config/logs are local flat files under /etc/dns), so this defaults to NONE. (e.g., 'NONE') |
| `application_database_name` | `"technitiumdns"` | Yes | Name of the database to create within the Cloud SQL instance. Inert — no database is provisioned when database_type is NONE. (e.g., 'technitiumdns') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"technitiumdns"` | Yes | Username of the database user created for the application. Inert — no database is provisioned when database_type is NONE. (e.g., 'technitiumdns') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database. (e.g., ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Not applicable — TechnitiumDNS has no database. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins. Not applicable — TechnitiumDNS has no database. |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of the database user password. |
| `rotation_propagation_delay_sec` | `90` | Yes | Time in seconds to wait after a new database password is written to Secret Manager before restarting GKE pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** Technitium keeps everything in flat files under `/etc/dns`;
`database_type` defaults to `"NONE"`. The foundation therefore finds no Cloud SQL instance to use
and creates no database, user, password secret, proxy sidecar or database job. Every other field
in this group is passed on and read only when a database exists.

**On this module `database_type` is live.** `technitiumdns.tf` merges the form's `database_type`
into the Technitium configuration, and the foundation reads the database type from that
configuration. So unlike the Cloud Run variant, where the form value is discarded, setting
`POSTGRES_15` here would make the foundation create a database, a user, a password secret and
the database environment variables — none of which Technitium reads. Leave it `NONE`. *Code only.*

#### Step 1 — Configure

```hcl
enable_auto_password_rotation = true     # accepted; nothing to rotate
```

#### Step 2 — Apply

**Update**. The apply succeeds and nothing is created. ~3 minutes.

#### Step 3 — Verify

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[*].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
podenv | grep -E "^DB_" || echo "no DB_ variables"
```

The no-rotation result is read from the code (`App_Common/modules/app_secrets/rotation.tf`, which
also requires a database) — *code only*. The 2026-08-12 record marked this group not applicable.

#### Watch out for

- A green apply here means nothing was done, not that rotation is running.
- `enable_cloudsql_volume = true` (Group 4) is refused at plan time while `database_type = "NONE"`.
- Do not change `database_password_length` expecting an effect; there is no password. (The
  Technitium `admin` password is a separate, fixed-length secret.)

#### Revert

```hcl
enable_auto_password_rotation = false
```

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see how the foundation backs up a site without a database on Technitium (a copy of its config bucket), how a restore works, and how to keep a copy of `/etc/dns` yourself.

**You will:** find the `files-export` CronJob · read what the import fields do on a site without a
database · copy the config bucket to the backups bucket. **Time:** 15 min · **Cost:** small (backup
bucket storage) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to import. |
| `backup_format` | `"sql"` | Yes | Backup file format. (e.g., 'sql', 'tar', 'gz', 'auto') |

Technitium has no Cloud SQL database, so no `db-export` CronJob and no database import Job is
created. A site without a database has a backup of its files instead: the CronJob
`$SERVICE-files-export`, on `backup_schedule` (Group 7). On the baseline it copies the config
bucket into `files/config/` of the backups bucket `gcs-$SERVICE-backups`: one copy that every run
brings up to date, in which nothing is ever deleted. There is no archive, so
`backup_retention_days` (Group 7) has nothing to remove here.

`enable_backup_import = true` is the restore of that backup, into a **new** site: deploy it with
`deploy_application = false`, copy the folder
(`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), then update with
`deploy_application = true` and `enable_backup_import = true` (`backup_file` stays at its default;
a site with only a bucket has no archive to name). The pod gets a first step, `files-import`, that
copies the files back into the config bucket only if the bucket is empty, and once. On a site
whose bucket holds files the step stops with an error and the new pod does not start. The restore
reads the backups bucket only (`backup_source = "gcs"`). *Read from the foundation's code
(`App_GKE/files_backup.tf`, `import-files-backup.sh`); not run on Technitium.*

#### Step 1 — Configure

Nothing to change. Leave `enable_backup_import = false` on this site: its bucket holds files.

#### Step 2 — Apply

None.

#### Step 3 — Verify

*Read from the foundation's code; not run on this module.*

```bash
kubectl get cronjobs -n "$NS"                               # $SERVICE-files-export
gcloud storage ls "gs://gcs-$SERVICE-backups/"               # files/ after the first run
```

**Protecting Technitium.** Everything is in the config bucket. Besides the scheduled copy you
can take one of your own at a moment you choose, ideally while nothing is being changed in the
console:

```bash
gcloud storage cp -r "gs://gcs-$SERVICE-config/*" "gs://gcs-$SERVICE-backups/config-$(date +%Y%m%d)/"
```

Technitium also offers a **Settings → Backup** export in its console. *Code only — neither was
exercised for this guide.*

#### Watch out for

- The backups bucket is deleted with the deployment; keep important copies elsewhere.
- Lab 7's switch to a disk deletes the config bucket: take this copy first.

#### Revert

Nothing to revert.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Read back the Gateway API global load balancer the console is published through by default — with its zero-config `nip.io` certificate — then add your own domain, and understand what the static-IP settings control.

**You will:** read the Gateway, certificate and health check the baseline already has · see the health check mirror `health_check_config` · learn what a domain change and turning the Gateway off do · see why none of this carries DNS.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress resource to route traffic using the hostnames specified in application_domains. |
| `application_domains` | `[]` | **No** | Custom domain names to associate with the application Ingress. Only used when enable_custom_domain is true. (e.g., ['analytics.example.com']) |
| `reserve_static_ip` | `false` | Yes | Provisions a global static external IP address for the load balancer. Defaults to false — TechnitiumDNS's admin console does not bake a self-referencing URL into its boot-time config, so an ephemeral LoadBalancer IP is sufficient and conserves the project's often-scarce static-IP quota (e.g. 8 addresses globally on Qwiklabs). Set true for production deployments needing a stable IP. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to automatically generate. |

**What the defaults do.** `enable_custom_domain = true` turns the Gateway on. The foundation then
reserves a global IP named `$SERVICE-gateway-ip` for it **whatever `reserve_static_ip` says**, and
issues a Google-managed certificate for the `nip.io` hostname of that IP. `reserve_static_ip`
(default `false`) only governs the address of a `LoadBalancer` Service, which the Gateway replaces
with `ClusterIP` — so on the defaults it has nothing to act on.

**No port 53.** The Gateway is an HTTP(S) load balancer: it forwards HTTP requests on 80/443 to
port 5380. It cannot carry DNS, and switching it off would give you a `LoadBalancer` Service on
5380 only. Publishing a resolver would need separate TCP and UDP `LoadBalancer` Services on port
53, which this module does not create.

#### Step 1 — Configure

The baseline already runs with these values — start with Step 3 to read them back:

```hcl
enable_custom_domain = true      # Gateway + managed certificate (the default)
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
```

To use your own domain instead, set `application_domains = ["dns-admin.example.com"]` and, after the apply, create an `A` record for it pointing at the Gateway IP.

#### Step 2 — Apply

Nothing to apply for the read-back. With your own domain: **Update**; a certificate for the domain is added and stays `PROVISIONING` until DNS points at the Gateway IP. ~10 minutes, then up to an hour for the certificate. The baseline's objects are a global IP `$SERVICE-gateway-ip`, a Gateway `$PREFIX-gateway`, an HTTPRoute `$PREFIX-route`, a `HealthCheckPolicy`, a `GCPBackendPolicy`, and Certificate Manager objects `$SERVICE-cert-nipio` / `$SERVICE-cert-map`.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE" --format="table(name,address,addressType)"
# $SERVICE-gateway-ip   <a.b.c.d>   EXTERNAL      (reserved although reserve_static_ip = false)

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors health_check_config (the live probe variable on this module)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

kubectl get svc "$SERVICE" -n "$NS"                          # ClusterIP, 5380/TCP, EXTERNAL-IP <none>
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"    # 200 once the certificate is ACTIVE
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window.

#### Explore further

- **Switch the Gateway off** (`enable_custom_domain = false`): the Service becomes a `LoadBalancer` with a regional external IP
  on port 5380, plain HTTP, and the Gateway, certificate and `gateway-ip` are removed. The console
  is then reached at `http://<ip>:5380` — the admin password crosses the internet unencrypted, and
  IAP and Cloud Armor no longer apply. Prefer the Gateway. *Code only.*
- With the Gateway active, `uptime_check_config = { enabled = true, path = "/" }` (Lab 10) probes
  `https://<a-b-c-d>.nip.io/`.

#### Watch out for

- Switching the Gateway on or off changes the public address. Update bookmarks and any DNS
  records.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.
- `reserve_static_ip`'s description says the console needs no fixed address. That is about the
  Service; the Gateway reserves its own global IP regardless, and deleting the deployment releases
  it.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Remove any DNS record you created. (If you had switched the Gateway off, switching it back on creates a new global IP and `nip.io` host — re-run Task 1, step 4.)

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the console that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor on the Gateway the baseline already has · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · read why CDN is a poor fit for an admin console.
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
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). The policy is created and attached to the Gateway's backend. ~10 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1003 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,enableCDN)"

curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

#### Explore further

- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.
- `enable_cdn = true` only forces the Gateway path; the module cannot switch CDN on (GKE's backend policy has no CDN field). You could enable it out-of-band with `gcloud compute backend-services update "$BS" --global --enable-cdn`, but caching a signed-in admin console and its API is rarely what you want. *Code only.*

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- The WAF inspects API calls too. A record value or block-list URL that looks like SQL or script
  can be refused with 403. *Not tested.*
- Armor and CDN protect only the Gateway path, which is the only path while the Gateway is on.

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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"    # a pod start reads the synced secret; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

If you also requested VPC-SC, the apply log contains a warning when the perimeter is skipped, and the platform's outputs report `vpc_sc_enabled = false` with no perimeter name — the module states what happened rather than what you asked for. Where it is created: `gcloud access-context-manager perimeters list --policy=<policy-id>` and dry-run violations under `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Explore further

- In **IAM & Admin → Audit Logs**, see the per-service checkboxes the module set.
- With a perimeter in dry-run, review a day of violation logs before ever setting `vpc_sc_dry_run = false`.

#### Watch out for

- Audit configs are **project-wide**: they affect logging (and cost) for every service in the project, and another app that also manages them can overwrite or remove them.
- Enforcing VPC-SC without reviewing dry-run logs can break image pulls, the GCS Fuse mount of `/etc/dns` and Secret Manager reads at once.

#### Revert

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload:**

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container, incl. the Fuse sidecar
   ```

2. **Do not scale Technitium out.** `max_instance_count` must stay 1 (Lab 4). On GKE the foundation
   always keeps at least one pod, so there is no scale-to-zero; to free cluster capacity on a lab
   project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the
   deployment details page; the image is pulled and mirrored (no build) and the pod is replaced.
   Copy `/etc/dns` first (Lab 17) and prefer an exact Technitium tag over `latest` (Lab 3).

4. **Restart the pod** to pick up a new image under the same tag:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
   ```

5. **Manage the admin account.** Change the `admin` password in the console (**Administration**);
   a new version of `$ADMIN_SECRET` is **not** read by an existing installation. Record where you
   keep the real password — the secret then holds only the first-boot value.

6. **There is no database to inspect.** Technitium's state is the files in the config bucket:

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-config/" | head -40
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — Technitium writes its own query and server logs to `/etc/dns/logs` (so into the
   bucket) and its process output to the container log:

   ```bash
   kubectl logs -n "$NS" "$WL" --tail=50
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   gcloud storage ls "gs://gcs-$SERVICE-config/logs/"
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `severity>=ERROR` for failures. The console's **Logs** and **Dashboard** pages show the same
   files and Technitium's own statistics.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). **Kubernetes Engine → Workloads** shows CPU, memory and restart counts per pod.

3. **Load-balancer view** — **Network services → Load balancing** shows request rate, latency and backend health of the Gateway, and Cloud Armor decisions appear in the load balancer's request logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques, plus the failure modes recorded for this module.

- **"DNS does not resolve."** Expected: port 53 is not served (Overview). Only the console and API
  on 5380 are reachable.
- **Gateway returns 503 while the pod is `Running`.** The Gateway health check needs a literal
  `200` and follows `health_check_config` (Lab 10). Check what it uses —
  `kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}'`
  — then wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate.
  `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP
  response through the Gateway.
- **The generated password no longer signs in.** Someone changed it in the console, which is the
  only way to change it; the secret holds only the first-boot value.
- **The generated password signs in but the zones are gone.** Technitium started on an empty
  `/etc/dns` and bootstrapped a new `admin` with the same secret. Check the mount:
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].volumeMounts}'`. The
  usual cause is a `gcs_volumes` entry of your own named `config` (Lab 14), or the Lab 7
  switch. If the mount is fine, the API's `server` field naming a pod that no longer exists is a
  sign the configuration survived (an earlier test used exactly that).
- **A zone created through the API is not yet in the bucket.** GCS Fuse write latency: the file
  appears moments later.
- **The apply succeeded but there is no workload (no namespace, no pods).** The module discovers the cluster and reads its status by impersonating `resource_creator_identity`; if that impersonation is denied, the plan now **fails** with *"Cluster '…' was discovered … but its status could not be read"* and the exact `gcloud … --impersonate-service-account` command to reproduce it. Fix the impersonation grant, or (outside the platform) use the caller identity.
- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> --previous
  ```

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). A pod stuck `ContainerCreating` with a `gcsfuse` mount error points at the bucket or the workload identity's access to it.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps).
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `service_type` (overridden by the Gateway), `reserve_static_ip` (nothing to act on with the Gateway), `network_tags`, `cloud_armor_policy_name`, the database fields, the registry retention settings (inert on a foundation), Technitium's `DNS_SERVER_*` variables after the first boot, and misspelt object keys (dropped silently).
- **StatefulSet update fails with "Missing Resource Identity After Update"** (only after Lab 7): a provider bug. Run **Update** again unchanged.
- **Image mirror failed:** review **Cloud Build → History**; the workload keeps its previous image. A non-existent `application_version` tag fails here (Lab 3).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Technitium workload
and namespace, the admin-password secret, the config and backups buckets **with their contents**
(all zones and settings), Kubernetes Jobs, the Gateway and its global IP, the Cloud Armor policy,
and monitoring objects. Resources owned by **Services_GCP** (the VPC, GKE cluster, NFS server,
registry) are managed separately and are not removed here. **Export anything you want to keep
first** (Lab 17).

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | The PersistentVolumeClaim (and its disk) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete it, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Job `lab-cron-manual` | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 17 | Copies you made outside the backups bucket | Delete them where you put them |
| Lab 19 | DNS `A` records for your own domain | Delete them at your DNS provider |
| Lab 5 | OAuth client and consent screen | **APIs & Services → Credentials** |
| Lab 21 | CDN enabled out-of-band | Removed with the backend service when the Gateway is deleted |
| Lab 12 | Binary Authorization attestor, note and signing key; project policy | Shared with other apps — leave unless the project is yours alone |

After deletion, confirm:

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}"     # empty
```

A static IP or VPC address can take 20–30 minutes to be released after its load balancer is deleted; if a delete fails on an address still in use, wait and retry.

---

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
| `require_services_gcp_module` | `true` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Metadata only. |
| `sql_instance_name` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Name of an existing Cloud SQL instance to use. Leave empty to auto-discover. |
| `sql_instance_base_name` | `"app-sql"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Base name for the inline Cloud SQL instance. |
| `resource_creator_identity` | see `variables.tf` | Yes | Creator SA. IAM bindings. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `network_name` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Name of the VPC network to use. Leave empty to auto-discover. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Strategy for choosing target cluster. Not referenced. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | **Not forwarded by this wrapper — the foundation default applies.** CIDR range for the inline GKE subnet. Not referenced. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Enforcement mode for the Binary Authorization policy. Not referenced. |
| `explicit_secret_values` | `{}` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced. |
| `scripts_dir` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Path to the directory containing initialisation and utility scripts. Not referenced. |
| `job_execution_wait_timeout` | `900` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `prereq_subnet_cidr_override` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Inline VPC subnet override. Inline only. |
| `redis_auth` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `extra_service_ports` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see without touching resource names, and pin Technitium to an exact release |
| Lab 4 — Runtime & Scaling | Size the Technitium pod, see why it stays at one replica, and learn which runtime settings take effect only at creation |
| Lab 5 — Identity-Aware Proxy | Require Google sign-in in front of the console with IAP |
| Lab 6 — GKE Backend & Cluster | Pass Technitium extra settings and secrets, tune shutdown and rollout timing, and isolate the namespace with a NetworkPolicy |
| Lab 7 — StatefulSet / PVC | Move `/etc/dns` from the GCS bucket to a per-pod disk on a throwaway deployment, and see what happens to the bucket |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota that still admits a rollout and the GCS Fuse sidecar |
| Lab 9 — Reliability | See why a single-replica Technitium gets no PodDisruptionBudget, what the spread settings add, and why custom SQL has nothing to run against |
| Lab 10 — Observability | Tune the probes through `health_check_config` — the live variable on this module — and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered Jobs, a CronJob and a sibling service the app reaches by an injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | See what the NFS settings would add, and why Technitium's state is not on NFS |
| Lab 14 — Cloud Storage | Read back the bucket that holds `/etc/dns`, add a second bucket and mount without losing the first, and encrypt them with CMEK |
| Lab 15 — Redis Cache | See what `enable_redis` injects, and confirm Technitium never reads it |
| Lab 16 — Database Backend | Understand the "no database" configuration, and why `database_type` must stay `NONE` |
| Lab 17 — Backup & Maintenance | See how the files backup copies Technitium's config bucket, how a restore works, and keep a copy of `/etc/dns` yourself |
| Lab 19 — Access & Networking | Read back the Gateway the console is published through by default, its `nip.io` certificate and health check, and add your own domain |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
