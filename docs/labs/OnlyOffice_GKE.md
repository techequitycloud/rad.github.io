---
title: "OnlyOffice on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy OnlyOffice on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# OnlyOffice on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/OnlyOffice_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 50–70 minutes, most of it waiting for the image
build, the first deploy, Document Server's slow first start and the Gateway certificate; each
feature lab 10–40 minutes; every lab end to end about 8–9 hours.

ONLYOFFICE Document Server is the open-source editing and conversion engine behind ONLYOFFICE
Docs: it renders and co-edits Word, Excel and PowerPoint documents in the browser and converts
between formats, on behalf of a **host application** (Nextcloud, Seafile, a document management
system or your own code) that owns the files and the users. It has **no user accounts and no
admin UI of its own**; integrators talk to it over HTTP and sign every request with a shared JWT
secret.

The **OnlyOffice on GKE Autopilot** module runs it on the shared GKE Autopilot cluster as a
**StatefulSet** (because `stateful_pvc_enabled = true`) serving HTTP on port **80** (the image's
bundled nginx), with a 20 GiB persistent disk at `/var/www/onlyoffice/Data`, the shared NFS share
at `/opt/onlyoffice/storage`, Redis on the shared NFS server, and Cloud SQL for PostgreSQL 15
reached through a Cloud SQL Auth Proxy sidecar on `127.0.0.1`. It is published through a Gateway
with a Google-managed certificate on a `<a-b-c-d>.nip.io` hostname. It is a thin wrapper: the
Document Server pieces come from the shared OnlyOffice application configuration —

- a **custom image** built with Cloud Build `FROM onlyoffice/documentserver:<tag>` (the build
  argument `ONLYOFFICE_VERSION`; `application_version = "latest"` is pinned to `8.3.3`), which
  adds a start-up script and patches the vendor launcher's database wait (needed on Cloud Run's
  socket; harmless here);
- the start-up script (`cloud-entrypoint.sh`), which maps the platform's `DB_PASSWORD` onto
  Document Server's `DB_PWD` and `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` onto
  `REDIS_SERVER_HOST`/`REDIS_SERVER_PORT`/`REDIS_SERVER_PASS`, points Document Server's file
  storage at the NFS share (`OO_STORAGE_DIR`), and then hands over to the image's own
  `run-document-server.sh` — which creates the database schema on first boot and starts nginx,
  the document and conversion services and an internal RabbitMQ under supervisord;
- the `db-init` job, which creates the PostgreSQL role and database;
- one generated secret, the **JWT secret** (`secret-<tenant><hash>-onlyoffice-jwt-secret`), with
  `JWT_ENABLED=true`, `JWT_HEADER=Authorization`, `JWT_IN_BODY=true` and `WOPI_ENABLED=false`;
- the probes: HTTP `GET /healthcheck` for start-up (90 s delay, up to 40 failures 15 s apart) and
  liveness — and, because the foundation mirrors the liveness probe, for the Gateway health check.

Everything else — networking, secrets, jobs, backups, security and monitoring — comes from the
App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not ONLYOFFICE's
editing features. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  retrieving the JWT secret and making a signed request. Everyone does this.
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
| Task 1 | 1 | Deploy OnlyOffice with defaults, retrieve the JWT secret, make a signed request, and find every resource it created | 50–70 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isolate the namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the database, Redis and Gateway paths working | 25 min | No | None |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | See what the baseline StatefulSet's persistent disk holds (and does not), and prove a write survives a pod replacement | 30 min | Already in the baseline (a 20 GiB disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Keep the app available during node upgrades with a PodDisruptionBudget and spread replicas across zones | 20 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune the `/healthcheck` probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs without losing `db-init`, a scheduled CronJob, and a sibling service reached by an injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Prove Document Server's file store on NFS survives a pod replacement, and see why NFS is also what provides Redis | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See which Redis variables reach Document Server and the names it actually reads, and why Redis cannot be switched off | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Find Document Server's database identity, add env-var aliases for it, and rotate its password without breaking the service | 30–40 min | Low (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the backup CronJob, run a backup of the database and the disk on demand, and see what a restore reads | 25 min | Small (backup bucket) | None (a restore needs your own dump) |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the app database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Understand the baseline's Gateway API load balancer and `nip.io` certificate, move Document Server onto your own domain, and control its static IP | 40 min | No (already in the baseline) | Own domain (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of Document Server with IAP, and see why it blocks server-to-server integration | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy ONLYOFFICE Document Server from the RAD platform, retrieve its JWT secret, prove that
  signed requests work and unsigned ones are refused, and locate every resource it provisions in
  the cluster and the project.
- Prove that Document Server's file store lives on the NFS share and survives a pod replacement.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL, the NFS server that also
  hosts Redis, Artifact Registry, and shared service accounts this module depends on). You do not
  need to deploy this yourself first — the platform automatically detects whether it already
  exists in the target project and provisions it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**, and regional `SSD_TOTAL_GB` quota for one
  20 GiB disk.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Secret
  Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation, and the URL of a publicly reachable `.docx` file for
  the conversion test in Task 2.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="onlyoffice"         # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy, secrets)
export WL="sts/$SERVICE"                   # Document Server runs as a StatefulSet (the PVC is on by default)
export JWT_SECRET_NAME="secret-${PREFIX}-${APP}-jwt-secret"
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-${SERVICE}$" --format="value(name)" --limit=1)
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

What the defaults give you: one Document Server pod (2 vCPU / 4 GiB) (`min_instance_count = 1`,
`max_instance_count = 1` — Lab 4 says why); a **StatefulSet** with a 20 GiB `standard-rwo` disk at
`/var/www/onlyoffice/Data`; a Cloud SQL Auth Proxy sidecar to the shared PostgreSQL 15 instance;
the NFS share at `/opt/onlyoffice/storage`, which is also Document Server's file store; Redis on
the NFS server; a Gateway with a reserved global IP, a Google-managed certificate and a
`<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); the JWT secret and the
database password in Secret Manager, synced into the namespace; and a `gcs-<service>-backups`
bucket for the backup CronJob (`create_cloud_storage = false`, so no data buckets).

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **OnlyOffice (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   image with Cloud Build (`FROM onlyoffice/documentserver:8.3.3`), creates the JWT and database
   secrets, the namespace and the Kubernetes Secrets synced from Secret Manager, runs the
   `db-init` Job (the database role and database), then creates the StatefulSet (whose PVC is
   created with it), its Service and the Gateway. On first boot Document Server creates its own
   schema; the startup probe allows about 11 minutes for that. A first deploy takes roughly
   **30–45 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a StatefulSet `$SERVICE` with one pod `$SERVICE-0` (`2/2` — Document Server and the
   Cloud SQL proxy), a 20Gi PVC, a completed `db-init` Job, the CronJobs `…-files-export` (the
   scheduled backup) and `…-db-export` (suspended), and a Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Document Server Service is created
   as `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21). `URL` is the address you give host applications.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

Document Server has no sign-in page and no administrator to create. The first-run steps are:
confirm it is healthy, fetch the JWT secret that every caller must share, and prove a signed
request works while an unsigned one is refused.

1. **Health.** `/healthcheck` is the path of the startup and liveness probes and of the Gateway
   health check, which needs a literal `200`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthcheck"     # expect 200
   ```

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, then
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/healthcheck`.

2. **Check what Document Server was told** (names only for secrets):

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c \
     'for v in DB_TYPE DB_HOST DB_PORT DB_NAME DB_USER JWT_ENABLED JWT_HEADER WOPI_ENABLED REDIS_HOST REDIS_PORT NFS_SERVER_IP OO_STORAGE_DIR; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^(DB_PASSWORD|JWT_SECRET)$"'
   kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep cloud-entrypoint
   ```

   Expected: `DB_TYPE=postgres`; `DB_HOST=127.0.0.1` (the proxy sidecar); `DB_NAME` and `DB_USER`
   the tenant-prefixed names the foundation created (not `onlyoffice`); `JWT_ENABLED=true`,
   `WOPI_ENABLED=false`; `REDIS_HOST` equal to `NFS_SERVER_IP`; `OO_STORAGE_DIR=/opt/onlyoffice/storage`;
   and both secret names present. The start-up log shows `Using external Redis at <ip>:6379`,
   and `…/App_Data/cache/files -> /opt/onlyoffice/storage (shared, durable)`. *`REDIS_SERVER_HOST` set to the NFS server's IP was observed in the 2026-09-10 baseline.*

3. **Retrieve the JWT secret.** Every host application you connect (Nextcloud, Seafile, your
   own) must be configured with this value and with `$URL` as the Document Server address:

   ```bash
   export OO_JWT=$(gcloud secrets versions access latest --secret="$JWT_SECRET_NAME" --project="$PROJECT")
   echo "${#OO_JWT} characters"   # 48: the module generates it once and keeps it
   ```

4. **Prove JWT is enforced.** Ask Document Server to convert a public `.docx` to PDF, first
   without a token, then signed with the secret (HS256 over `{"payload": <request>}`, sent in the
   `Authorization` header that `JWT_HEADER` names):

   ```bash
   export DOCX_URL="<a-public-docx-url>"
   export URL
   python3 - <<'PY'
   import base64, hashlib, hmac, json, os, time, urllib.request
   b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
   body = {"async": False, "filetype": "docx", "outputtype": "pdf",
           "key": "lab-%d" % int(time.time()), "title": "lab.docx", "url": os.environ["DOCX_URL"]}
   def call(headers):
       req = urllib.request.Request(os.environ["URL"] + "/ConvertService.ashx",
                                    data=json.dumps(body).encode(), method="POST",
                                    headers={"Content-Type": "application/json", "Accept": "application/json", **headers})
       return urllib.request.urlopen(req, timeout=120).read().decode()
   print("unsigned:", call({}))
   head = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
   claims = b64(json.dumps({"payload": body}).encode())
   sig = b64(hmac.new(os.environ["OO_JWT"].encode(), (head + "." + claims).encode(), hashlib.sha256).digest())
   print("signed:  ", call({"Authorization": "Bearer " + head + "." + claims + "." + sig}))
   PY
   ```

   Expected: the unsigned call returns an error object with code `-8` (invalid token); the signed
   call returns `endConvert: true` and a `fileUrl` pointing back at this service. *An unsigned
   request rejected with `Error -8`, and a JWT-signed conversion landing on the share, were
   observed in the 2026-09-10 baseline; the exact request
   used there is not recorded, so this script is the documented ONLYOFFICE conversion API rather
   than a replay.* Download the PDF from `fileUrl` promptly — see the `secretString` note in
   Task 5.

5. **See what the baseline provisioned:**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # the app and the proxy
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /opt/onlyoffice/storage /var/www/onlyoffice/Data
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /opt/onlyoffice/storage
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}" --format="value(name)"
   ```

   Expect an NFS filesystem at `/opt/onlyoffice/storage` holding `data/` and `forgotten/` once a
   conversion has run, and a block disk at `/var/www/onlyoffice/Data`; the backups bucket; and the
   JWT and database-password secrets. *The share holding `data/conv_…` and `forgotten/` after a
   signed conversion, and the PVC holding only 36K of WOPI key files, were observed in the
   2026-09-10 baseline.*

**Never rotate the JWT secret casually.** Every connected host application holds a copy; a new
value breaks every integration until each host is updated.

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
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources. (e.g., &#123; environment = "dev", team = "support" }) |

#### Step 1 — Configure

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Step 2 — Apply

Click **Update**. Expect notification channels, two alert policies and a dashboard to be **created**, and labels to be **updated in place** on the namespace, the StatefulSet, Service account objects and buckets. Nothing is replaced. ~5 minutes.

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard whose title ends in `GKE Dashboard`. Google sends a verification email to new notification addresses.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/healthcheck" >/dev/null; done`) to see request and CPU panels move.

#### Watch out for

- Labels must be lowercase keys/values (GCP label rules). An invalid label fails the apply on the first GCP resource that rejects it.
- `support_users` is for alerting only. Document Server has no users of its own; who can reach it is controlled by the JWT secret, IAP (Lab 20) and Cloud Armor (Lab 21), not by this list.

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
| `application_name` | `"onlyoffice"` | **No** | Internal identifier for the application. Must be lowercase. (e.g., 'onlyoffice') |
| `application_display_name` | `"ONLYOFFICE Document Server"` | Yes | Human-readable name for the application. (e.g., 'ONLYOFFICE Document Server') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application. (e.g., 'ONLYOFFICE Document Server on GKE Autopilot') |
| `application_version` | `"latest"` | Yes | ONLYOFFICE Document Server image tag. Increment to trigger a new image build. 'latest' is pinned to a sane tag at build time. (e.g., '8.3.3') |

#### Step 1 — Configure

```hcl
application_display_name = "Lab Document Server"   # shows up in the dashboard title
application_description  = "Document Server for the lab"
```

#### Step 2 — Apply

**Update**. The dashboard is updated in place, and the description is recorded in the
application configuration; no workload resource is renamed. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Document Server"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Explore further

- **Version pin:** set `application_version = "8.3.3"` — the same upstream release `latest`
  is pinned to, but a different tag string. Watch **Cloud Build → History** for a new build (the
  build argument is `ONLYOFFICE_VERSION`), then confirm the new tag:
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Any other
  value must be a tag that exists for `onlyoffice/documentserver`, or the build fails.
- **A rebuild is not a redeploy.** With `application_version = "latest"` a rebuild (for example
  after editing the start-up script) pushes a new image under the **same** tag, so the pod
  template does not change and the running pod is not replaced. The 2026-09-10 record observed
  exactly this on GKE. `imagePullPolicy: Always` only helps once a pod restarts: run
  `kubectl rollout restart "$WL" -n "$NS"` after such a rebuild, and check the new pod's start-up
  log.

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. If the build fails the workload keeps the previous image.
- Document Server is a StatefulSet with one replica, so a rollout stops the old pod before the
  new one starts: expect an outage of several minutes (Document Server's start-up) on every
  version change. Open editors reconnect when it is back.
- `application_name` names the namespace, the StatefulSet, the database and the secrets; changing
  it replaces all of them and orphans every host's configured URL.

#### Revert

```hcl
application_display_name = "ONLYOFFICE Document Server"
application_description  = "ONLYOFFICE Document Server - collaborative online office document editing on GKE Autopilot"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many pods run and how big they are, choose between horizontal (HPA) and vertical (VPA) autoscaling, and learn which runtime settings are applied only when the workload is created.

**You will:** see why Document Server runs one pod by default · opt in to a higher HPA floor and ceiling and watch a second pod appear · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see the plan refuse VPA with a minimum above 1.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) and gets its own 20 GiB disk · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false to provision infrastructure only. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling for automatic CPU/memory request adjustment. |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. 'prebuilt' or 'custom'. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Largest number of pods. Keep 1: people in the same document must be in the same pod. |
| `container_image` | `""` | Yes | Image URI deployed to GKE. Leave blank to use the built or default image. |
| `container_port` | `80` | Yes | TCP port ONLYOFFICE Document Server (nginx) listens on inside the container. Defaults to 80. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits and requests for the OnlyOffice container. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds for a backend pod response. (e.g., 300) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version for the Kubernetes Service backend. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry. Always true for OnlyOffice (Docker Hub image). |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar for PostgreSQL connections. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Path for the Cloud SQL Auth Proxy Unix socket. (e.g., '/cloudsql') |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |

**Module notes.** Keep `container_image_source = "custom"`: the build is what adds the start-up
script that maps database and Redis settings and moves the file store onto NFS; the stock image
would start without them. Keep `container_port = 80` (the image's nginx) and
`enable_cloudsql_volume = true` (the proxy sidecar the start-up path is built around; the TCP
path without it was not tested on this module).

**Why one pod.** The community edition keeps an open document, and who is in it, in the memory of one
pod, and each pod signs the download links with its own secret. Measured on Cloud Run on
2026-12-27: with two containers in use, opening the document ended with "Download failed" (403); with
one, six browsers edited the same document and saw each other's text. Redis does not help: this
edition does not use it.

#### Step 1 — Configure

This step raises the floor and the ceiling on purpose, to show the HPA at work. Do not edit
documents while two pods run, and revert afterwards.

```hcl
min_instance_count = 2          # HPA floor: a second pod (and a second PVC) starts
max_instance_count = 2          # HPA ceiling / cost cap — opt-in, the default is 1
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "4000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "8Gi"
  cpu_request  = "2000m"
  mem_request  = "4Gi"          # mem_request — a misspelt key is silently dropped
}
```

#### Step 2 — Apply

**Update**. The HPA is updated in place and scales the StatefulSet to 2 pods; the second pod
(`$SERVICE-1`) gets its own PVC and needs Document Server's full start-up time. ~10–15 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 2  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: the HPA shows a minimum and maximum of 2 and two pods run. The resource columns show the sizes you set (Autopilot can round a size up to one it allows): the pods are replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`); the linked record is older.*

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` while `min_instance_count = 2`. The update fails at plan with *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Then try `min_instance_count = 1` with VPA on: it applies, `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`, and `kubectl get hpa -n "$NS"` shows **No resources found**.
- **Prebuilt image:** `container_image_source = "prebuilt"` with an empty `container_image` fails the plan — try it to see the message. A real prebuilt image must listen on `container_port` and answer the probe path, or the rollout never becomes Ready.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `max_instance_count` × the DB connections per pod must stay under Cloud SQL's `max_connections`.
- Scaling back down leaves `$SERVICE-1`'s PVC behind (StatefulSets keep their disks); delete it
  to stop paying: `kubectl delete pvc -n "$NS" <the-pvc-of-pod-1>` (list them with `kubectl get pvc -n "$NS"`).

#### Revert

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }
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
| `environment_variables` | `{}` | Yes | Static environment variables injected into the OnlyOffice container. (e.g., &#123; NGINX_SERVER_NAME = "_" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager references injected as environment variables. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created or updated. (e.g., 30) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/healthcheck"   # sentinel replaced with the service URL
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
# -> 5 / <the service URL>/healthcheck / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   <the service URL>/healthcheck
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting.

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.
- **Document Server reads its own settings from the environment** at start (for example
  `JWT_ENABLED`, `WOPI_ENABLED`). Setting one here overrides the module's value: setting
  `WOPI_ENABLED = "true"` should turn on the WOPI discovery endpoint, which returns 404 in the
  baseline (`curl -s -o /dev/null -w "%{http_code}\n" "$URL/hosting/discovery"`). *Code reading
  only; not run on any module.* Never set `JWT_ENABLED = "false"` on a reachable deployment.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `secret_rotation_period` does not rotate anything — it only schedules notifications.
- `explicit_secret_values` is declared in this module but not passed on: values you put there
  are not created (Appendix).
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

> **Objective:** isolate the Document Server namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the load balancer path working.

**You will:** enable network segmentation; prove Document Server still reaches Cloud SQL, Redis and NFS, and the Gateway path still works; tune grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh — both optional and not required for this lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) for the application. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. |
| `workload_type` | `null` | **No** | Kubernetes workload type. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after sending SIGTERM before forcibly terminating the container. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Creates Kubernetes NetworkPolicy resources to restrict traffic between pods. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster. Leave empty to auto-discover. |
| `namespace_name` | `""` | **No** | Kubernetes namespace for the application. Leave empty to auto-generate. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | Session affinity mode for the Kubernetes Service. |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Step 2 — Apply

Creates one NetworkPolicy; the pod template changes only if you change the grace period, which
restarts Document Server (several minutes of start-up). 5–15 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The Gateway path still works, and a signed conversion (Task 2 Step 4) still succeeds —
# it needs the database, Redis and the NFS share all at once
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthcheck"                       # 200
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" --since=10m | grep -i -E "ECONNREFUSED|ETIMEDOUT|redis.*error" | head
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges, DNS, the Cloud SQL instance's private IP, the NFS server and Redis.

#### Explore further

- Start a throwaway pod in another namespace and try to reach Document Server directly — it should time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/healthcheck`.
- **Document Server also calls out.** It downloads each document from the host application and
  posts the save callback to it. A host outside the cluster is reached through the egress rules
  for the internet; a host in another namespace of this cluster is not in the allow list, so
  check the egress rules before connecting one. *Code reading only.*
- Read the egress rules and note the Cloud SQL rule targets the instance's real private IP.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy` is declared but **not used** by this module (its description says so),
  and the baseline is a StatefulSet anyway, which replaces its single pod one at a time.
- Keep `workload_type` at `null` (or `"StatefulSet"`): with `stateful_pvc_enabled = true`,
  `"Deployment"` fails the plan.
- `session_affinity = "ClientIP"` is on by default; leave it on, because each Document Server
  pod keeps its own editing state (Lab 4).
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 60`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** see what the baseline StatefulSet's persistent disk holds — and what it does not — and prove a write to it survives a pod replacement.

**You will:** read the StatefulSet and its PVC · compare the disk with the NFS share · write a marker, replace the pod, read the marker back · move the disk to the cheaper HDD class for new pods.
**Time:** 30 min · **Cost:** the baseline's 20 GiB disk (already running); none extra · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Enables PVC templates in the StatefulSet spec. Defaulted to TRUE: Document Server is a media/datastore app whose persistent data (documents, caches, SQLite indexes under the data dir) must live on a BLOCK PVC — gcsfuse corrupts SQLite/media indexes. Setting this true auto-selects workload_type=StatefulSet. |
| `stateful_pvc_size` | `"20Gi"` | Yes | Storage size for each StatefulSet PVC. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/var/www/onlyoffice/Data"` | **No** | Path inside the pod where the per-pod block PVC is mounted. Set to the Document Server data directory. (e.g., '/var/www/onlyoffice/Data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | StorageClass for the StatefulSet PVCs. (e.g., 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service for stable DNS entries. Defaults to the module's built-in logic when null. |
| `stateful_pod_management_policy` | `null` | Yes | Controls pod creation order in the StatefulSet. Defaults to 'OrderedReady' when null. |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Defaults to the module's built-in logic when null. |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave unset. |

**What the disk is really for.** The baseline is already a StatefulSet with a 20 GiB disk at
`/var/www/onlyoffice/Data`. `stateful_pvc_enabled`'s description justifies it with "documents,
caches, SQLite indexes" and gcsfuse corruption; Document Server has no SQLite, and its documents
and conversion cache go to the **NFS share** (Lab 13), because the start-up script moves
`storage.fs.folderPath` there. *In the 2026-09-10 record the PVC held only 36K of WOPI key files,
which nothing reads while WOPI is off.* The disk is harmless, but it is not where your data is.

#### Step 1 — Configure

```hcl
stateful_pvc_storage_class = "rad-hdd-rwo"   # HDD for NEW PVCs: keeps SSD_TOTAL_GB quota free (not "standard": no snapshot, so no backup)
stateful_headless_service  = true          # stable per-pod DNS names
```

#### Step 2 — Apply

**Update**. A headless Service is created; the StatefulSet itself is not replaced. The existing
PVC keeps its class (see *Watch out for*). ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; one PVC Bound 20Gi standard-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /var/www/onlyoffice/Data /opt/onlyoffice/storage   # block disk + NFS
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- du -sh /var/www/onlyoffice/Data /opt/onlyoffice/storage

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /var/www/onlyoffice/Data/lab7-marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=900s   # Document Server's slow start
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /var/www/onlyoffice/Data/lab7-marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthcheck"                    # 200 again
```

Expect the disk at `/var/www/onlyoffice/Data` to be small next to the share once conversions have
run, and the marker to survive the pod replacement.

#### Explore further

- Raise `min_instance_count` and `max_instance_count` to 2 (Lab 4; the default maximum is 1): a second pod `$SERVICE-1` starts only after `-0` is
  Ready (`OrderedReady`) and gets its **own** PVC, now on `rad-hdd-rwo` — per-pod storage is not
  shared storage; the NFS share (Lab 13) is.
- Set `workload_type = "Deployment"` with the PVC still on: the plan fails, naming the conflict.
- **Turning the disk off (code reading only).** `stateful_pvc_enabled = false` switches the
  workload to a Deployment — destroying the StatefulSet, with an outage while Document Server
  restarts — and leaves the old PVC behind. Given what the disk holds, that loses nothing that is
  used, but it was not run on this module.

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- Changing `stateful_pvc_storage_class` later affects only new PVCs; existing disks keep their class with no plan diff.
- The default class is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on lab projects; scaling to zero **keeps** PVCs.
- Do not move `stateful_pvc_mount_path` onto `/opt/onlyoffice/storage`: one path cannot carry two
  volumes, and the plan refuses it.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a provider bug). The change has usually landed: run **Update** again unchanged; it completes.

#### Revert

```hcl
stateful_pvc_storage_class = "standard-rwo"
stateful_headless_service  = null
```

Delete the marker if you like:
`kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /var/www/onlyoffice/Data/lab7-marker.txt`.
PVCs of pods you scaled away are not deleted with them — `kubectl get pvc -n "$NS"` and delete
any you no longer need.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, sized so normal rollouts still fit.

**You will:** create a ResourceQuota with headroom · read live usage against it · see the plan reject a bare-integer memory value.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed across all pods in the namespace. |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed across all pods in the namespace. |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods (must use binary suffix e.g. '4Gi'). |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods (must use binary suffix e.g. '8Gi'). |

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "8"       # Document Server alone requests 2 vCPU / 4 GiB; leave room for
quota_cpu_limits      = "12"      # the proxy sidecar, the db-init Job, the backup CronJob
quota_memory_requests = "16Gi"    # binary suffix: "16Gi", never "16"
quota_memory_limits   = "24Gi"
```

`quota_max_pods`, `quota_max_services` and `quota_max_pvcs` are declared in this module but **not
passed on** (Appendix): setting them adds nothing to the quota, so they are left out here.

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Expected: `Used` shows the running pod(s) — app plus proxy sidecar — well under `Hard`.

#### Explore further

- Set `quota_memory_requests = "8"`: the plan fails on variable validation before anything changes.
- Squeeze the quota to just above current usage (e.g. `quota_cpu_requests` equal to the used value) and raise `min_instance_count` to 2: the second StatefulSet pod is refused (`kubectl get events -n "$NS" | grep -i quota` shows `exceeded quota`), and so would be any Job the module starts. This is why the lab sizes the quota at about twice the steady state.

#### Watch out for

- The quota counts **every** pod in the namespace, including init Jobs, the backup CronJob, and additional services (Lab 11). Size for the peak, not the steady state.
- A quota that fits exactly the running set deadlocks rolling updates.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** Keep the app serving through voluntary disruptions such as Autopilot node upgrades, and spread replicas across failure domains.

**You will:** run two replicas with a PDB that allows exactly one eviction · add topology spread constraints and see them on the pod spec · learn which PDB values block drains forever.
**Time:** 20 min · **Cost:** a second pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit simultaneous pod unavailability. |
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds TopologySpreadConstraints to distribute pods evenly across zones. |
| `topology_spread_strict` | `false` | Yes | When true, uses 'DoNotSchedule' whenUnsatisfiable. |

**Before you add a second replica,** read *Why more than one pod needs care* in Lab 4: two
Document Server pods each keep their own editing state and signing secret. Run this lab to learn
the mechanics, and revert to one replica afterwards.

#### Step 1 — Configure

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 2      # opt-in: the default is 1
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Step 2 — Apply

**Update**. The PDB is created (the module skips it while `max_instance_count` is 1), the pod template gains the spread constraints (a rollout), and the HPA scales to 2. ~5–10 minutes. The baseline is a StatefulSet, so you may see the provider's "Missing Resource Identity" error — re-run **Update**. The second pod needs Document Server's full start-up time and gets its own PVC.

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
- Set `pdb_min_available = "2"` with `max_instance_count = 2`: the plan fails — a PDB requiring every replica would block node drains permanently.
- `topology_spread_strict = true` with two replicas usually still schedules on Autopilot; with more replicas than zones, watch for `FailedScheduling` events.

#### Watch out for

- A PDB whose minimum equals the replica count blocks every drain and GKE upgrade. Keep a margin.
- `pdb_min_available = "1"` on a single replica allows zero disruptions; that is why the module skips the PDB when `max_instance_count` is 1, which is the default.

#### Revert

```hcl
min_instance_count     = 1
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

Delete the second pod's PVC afterwards (`kubectl get pvc -n "$NS"`).

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when Document Server is started, alive and ready — and that the Gateway health check copies — and add synthetic and metric-based monitoring.

**You will:** see which probe variables are live · lengthen the liveness probe and read it back on the pod and the Gateway policy · create an uptime check on the `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness probe configuration. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe configuration. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Kubernetes startup probe configuration for ONLYOFFICE Document Server. The image is heavy (bundled Postgres/Redis/RabbitMQ/nginx/converters under supervisord) and slow to become ready, so the startup budget is generous. |
| `liveness_probe` | see `variables.tf` | Yes | Kubernetes liveness probe configuration for ONLYOFFICE Document Server. |

**Which probe settings are live.** In this module `startup_probe` and `liveness_probe` are the live
ones: the OnlyOffice configuration hands them to the foundation, which builds the pod's startup
probe from the first and its liveness **and** readiness probes from the second — and mirrors the
liveness probe into the Gateway's `HealthCheckPolicy`, so one variable drives kubelet and the load
balancer. Both default to HTTP `GET /healthcheck` on port 80; the startup probe waits 90 seconds,
then allows 40 failures 15 seconds apart (about 11 minutes), because Document Server starts
several services and creates its schema on first boot. `health_check_config` and
`startup_probe_config` are not used by this module.

#### Step 1 — Configure

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/healthcheck"   # must return a literal 200 for the Gateway
  initial_delay_seconds = 120
  timeout_seconds       = 10
  period_seconds        = 60
  failure_threshold     = 3
}
uptime_check_config = {
  enabled        = true
  path           = "/healthcheck"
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

**Update**. The pod template changes (the StatefulSet replaces its pod, with Document Server's
start-up time), the HealthCheckPolicy is updated, and an uptime check and an alert policy are
created. ~10–15 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: path /healthcheck, timeoutSeconds 10, periodSeconds 60
# startup:            path /healthcheck, initialDelaySeconds 90, periodSeconds 15, failureThreshold 40
kubectl get healthcheckpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.config}{"\n"}'   # requestPath /healthcheck

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /healthcheck   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.

#### Explore further

- Edit `health_check_config` and apply: the pod's probes and the HealthCheckPolicy do not change —
  confirming which variable is live here.
- Break the liveness probe on purpose (`path = "/nope"`): kubelet restarts the container every
  `failure_threshold × period_seconds`, `kubectl get pods` shows restarts climbing, and the
  Gateway starts answering 503 once the backend is marked unhealthy. Revert promptly; each
  restart costs Document Server's full start-up.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: here, the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- Keep the probe on `/healthcheck` or another path that returns a literal 200: a path that
  redirects keeps kubelet happy but fails the Gateway health check.
- Do not shorten the startup probe's budget: on a first boot, or after a version change,
  Document Server needs minutes before `/healthcheck` answers, and a pod killed by its startup
  probe never gets there.

#### Revert

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthcheck"
  initial_delay_seconds = 120, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order without losing the module's `db-init`, a scheduled CronJob, and a sibling service that Document Server's pod reaches by an injected URL.

**You will:** add an ordered chain of init jobs (with an equal replacement of the default `db-init`) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs to run before the application starts. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services deployed alongside OnlyOffice. Removing an entry that has a persistent_volume deletes that disk with its data. |

**How the module's own job is replaced.** Your jobs run alongside OnlyOffice's own `db-init`; the
jobs are merged by name. Only a job of yours named `db-init` replaces it, and then it must do the
same work, as below. A relative `script_path` is resolved from
the foundation's directory (`modules/App_GKE`): `scripts/db-init.sh` would pick up the
**foundation's** generic script, not OnlyOffice's, so use the path shown.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../OnlyOffice_Common/scripts/db-init.sh"   # resolved from modules/App_GKE
    execute_on_apply = true
    cpu_limit        = "1000m"
    memory_limit     = "512Mi"
    timeout_seconds  = 600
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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $NGINX_URL'   # http://<SERVICE>-nginx:80
kubectl run lab-nginx-test -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.11.1 -- \
  curl -s -o /dev/null -w "%{http_code}\n" "http://${SERVICE}-nginx:80"
# 200
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- `job_active_deadline_seconds` is declared but not passed on (Appendix); a Job's own
  `timeout_seconds` is what bounds it.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.
- A sibling's injected URL is cluster-internal. Document Server only uses it if you configure
  something to; the module does not.

#### Revert

```hcl
initialization_jobs = []          # the module's own db-init comes back
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Group 12)

> **Objective:** Switch Binary Authorization on for this app, see what it does and does not do, and understand how the GitHub-triggered Cloud Build pipeline and the Cloud Deploy promotion pipeline are configured.

**You will:** enable Binary Authorization and read back the cluster and project policy · confirm that sibling pods are covered by the same cluster policy · walk through the CI/CD and Cloud Deploy settings.
**Time:** 20 min for Binary Authorization; +40 min for CI/CD if you have a repo · **Cost:** none for BinAuthz; Cloud Build minutes for CI/CD · **Prerequisites / external setup:** **[External setup required for CI/CD]** a GitHub repository containing a Dockerfile, plus a GitHub Personal Access Token (`repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automatic deployment from GitHub. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced Trigger Config — branches, files, etc. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Cloud Deploy pipeline. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Cloud Deploy promotion pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` is declared in this module but **not passed on** (Appendix): the
policy mode is whatever the project's Binary Authorization policy already says, and
`ALWAYS_ALLOW` when the foundation creates it.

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

- A stricter policy (`REQUIRE_ATTESTATION`) is set in `Services_GCP`, not here. It counts for the whole project and refuses every image that has not been signed by each attestor in the policy, rollbacks included.
- Under Cloud Deploy each stage gets its own namespace, database and Document Server; every host
  application must point at the stage it uses. *Code reading only.*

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

> **Objective:** See that the NFS share is Document Server's file store, prove a conversion written there survives a pod replacement, and recognise that the NFS VM also provides Redis.

**You will:** read the share's contents and the start-up log line that points the store at it · run a conversion, replace the pod, read the files back · compare `NFS_SERVER_IP` with `REDIS_HOST` · rename the volume.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** the signed conversion from Task 2.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) for OnlyOffice attachment storage. |
| `nfs_mount_path` | `"/opt/onlyoffice/storage"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/opt/onlyoffice/storage') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**What each setting really does in this module.**

- `enable_nfs` mounts the shared NFS server's per-application directory at `nfs_mount_path` and
  is **load-bearing twice**. The wrapper passes the same path to the container as
  `OO_STORAGE_DIR`, and the start-up script makes Document Server's working folder
  (`App_Data/cache/files`) a link to it — conversions and the `forgotten` store go there. And with `redis_host` empty, the NFS
  server is also the Redis server (Lab 15); a plan-time check refuses `enable_nfs = false` unless
  you give a `redis_host`. Its description says "Cloud Filestore"; in practice it is the shared
  NFS VM that `Services_GCP` provides.
- `nfs_mount_path` moves the mount **and** the file store together, because both read the same
  variable. Files already on the share stay where they are. There is no reason to move it.
- `nfs_volume_name` only names the volume in the pod spec.

#### Step 1 — Configure

```hcl
enable_nfs      = true
nfs_volume_name = "lab-nfs-vol"      # a visible, harmless change to the pod spec
```

#### Step 2 — Apply

**Update**. The pod template changes and the StatefulSet replaces its pod (several minutes of
Document Server start-up). ~10 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /opt/onlyoffice/storage   lab-nfs-vol   (and the PVC at /var/www/onlyoffice/Data)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /opt/onlyoffice/storage   # an NFS filesystem
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep "cache/files"                # -> /opt/onlyoffice/storage (shared, durable)

# Persistence across a pod replacement: run the signed conversion from Task 2 Step 4 first
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'du -sh /opt/onlyoffice/storage; ls /opt/onlyoffice/storage /opt/onlyoffice/storage/data | head -20'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=900s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'du -sh /opt/onlyoffice/storage; ls -ln /opt/onlyoffice/storage/data | head -20'   # same conv_… entries, uid 105

# NFS also carries Redis
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*On GKE the share grew from 4.0K to 184K after a signed conversion, holding `data/conv_…` and
`forgotten/`, in the 2026-09-10 baseline; the
replace-and-read-back step above was not part of that record.*

#### Explore further

- Set `enable_nfs = false` while `redis_host` is empty: the plan fails, because the default Redis
  host **is** the NFS server. Equal `NFS_SERVER_IP` and `REDIS_HOST` values mean NFS is
  load-bearing.
- Count the `forgotten/` entries over time: they are documents whose editing session closed
  without the host saving them, which the host can still recover.

#### Watch out for

- **A mount on the share is not proof it is used.** Before an earlier fix this module mounted the same
  share and wrote nothing to it. The start-up log line and a write–restart–read are the proof.
- Never delete under `data/` or `forgotten/` while editors are open.
- `job_active_deadline_seconds` sits next to these settings in other modules; here it is declared
  but not passed on (Appendix).

#### Revert

```hcl
nfs_volume_name = "nfs-data-volume"
```

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `false` | **No** | Controls whether the module provisions GCS buckets. Defaulted to FALSE on GKE: Document Server persistence lives on a BLOCK PVC (stateful_pvc_enabled=true) mounted at the data dir — gcsfuse would corrupt the SQLite/media indexes and double-mount the data path. Set true only if you additionally need a plain GCS bucket. |
| `storage_buckets` | see `variables.tf` | **No** | Cloud Storage bucket configurations. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse volumes mounted via CSI into the container. |
| `manage_storage_kms_iam` | `false` | **No** | When true, enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption on the Artifact Registry repository. |
| `max_images_to_retain` | `7` | Yes | Maximum container images to keep in Artifact Registry. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which images are eligible for deletion from Artifact Registry. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

**In this module** nothing is mounted from Cloud Storage and no data bucket exists:
`create_cloud_storage` defaults to `false`. Its description's reason (SQLite and media indexes on
the PVC) is copied from another kind of app — Document Server's files are on the NFS share (Lab
13) — but the conclusion holds: Document Server needs no bucket. This lab adds one to show the
mechanics. Find the user Document Server's processes write as (`ds`) first, so the mount can be
made writable for it:

```bash
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- id ds      # note the uid and gid
```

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
  # writable by Document Server's ds user (the ids from `id ds` above)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<ds-uid>", "gid=<ds-gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket and possibly a KMS key are created, and the pod is recreated with the Fuse sidecar (plus Document Server's start-up). ~10–15 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves it.

#### Explore further

- Remove the `uid`/`gid`/mode options: the mount is then owned by root, and a non-root process
  such as `ds` typically gets `Permission denied` — the GKE Fuse driver does not default to a
  writable owner for non-root users. (`kubectl exec` runs as the image's default user, so test
  the `ds` case with `su` if the image allows it.)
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
storage_buckets        = [{ name_suffix = "data" }]   # the default list
create_cloud_storage   = false     # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** See exactly what the module tells Document Server about Redis, how the start-up script
> renames it, and that this edition does not use it.

**You will:** read the injected Redis variables and the names Document Server actually reads · point `redis_host` at the server explicitly · see the plan-time guard.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | Yes | Passes the Redis address to the container. The community edition does not use Redis. |
| `redis_host` | `""` | Yes | Hostname or IP of the Redis server. Leave blank to use the NFS server IP. |
| `redis_port` | `"6379"` | Yes | TCP port for the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if not required. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**How Redis reaches Document Server.** The foundation injects `REDIS_HOST` (the NFS server's IP
when `redis_host` is empty), `REDIS_PORT`, and either `REDIS_URL` or — once `redis_auth` is set —
`REDIS_AUTH` as a secret. Document Server reads none of those names: the start-up script copies
`REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH` to `REDIS_SERVER_HOST`, `REDIS_SERVER_PORT` and
`REDIS_SERVER_PASS` before the launcher starts, so `REDIS_URL` is unused here. The community
edition then does **not** use them: it keeps its state in memory. A plan-time check refuses an empty
`redis_host` while `enable_redis` is on, unless `enable_nfs` is on to supply one.

#### Step 1 — Configure

First read the current values (Step 3), then point `redis_host` explicitly at the same server, so
nothing functional changes:

```hcl
enable_redis = true
redis_host   = "<the NFS_SERVER_IP value from Step 3>"
redis_port   = "6379"
```

#### Step 2 — Apply

**Update**. The pod template's environment changes, so the StatefulSet replaces its pod
(Document Server's start-up time). ~10 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep -E "REDIS|NFS_SERVER_IP"
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep "external Redis"     # Using external Redis at <ip>:6379
```

Expected before and after: `REDIS_HOST` equal to `NFS_SERVER_IP`, `REDIS_PORT = 6379`, and the
start-up line naming the same address. *`REDIS_SERVER_HOST` equal to the NFS server's IP was
observed in the 2026-09-10 baseline.*

#### Explore further

- Submit `enable_redis = false`: the plan is accepted, the Redis variables disappear, and the editor
  works as before.
- Submit `redis_host = ""` with `enable_nfs = false`: the plan fails, because there is no host to
  fall back to.
- **`redis_auth` (code only).** Setting it injects `REDIS_AUTH` as a secret and the start-up
  script passes it as `REDIS_SERVER_PASS`. The shared NFS-hosted Redis is not configured with
  that password by this module, so set it only for an external Redis that requires one.

#### Watch out for

- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong
  yields a Document Server that cannot reach Redis while the deploy succeeds — prove the change
  with the signed conversion from Task 2.
- With network segmentation (Lab 6) on, the NetworkPolicy allows egress to the configured Redis
  host; a host outside it is unreachable.

#### Revert

```hcl
redis_host = ""
redis_port = "6379"
redis_auth = ""
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** find Document Server's database identity, expose it under extra env-var names, install an extension, and rotate its password without breaking the service.

**You will:** read the database name, user and host from the pod · install `pg_trgm` · add `OO_DB_*` aliases · enable automatic rotation and run one rotation end to end.
**Time:** 30–40 min · **Cost:** small (a Cloud Run job and Eventarc trigger for rotation) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine. OnlyOffice requires PostgreSQL 15+. (e.g., 'POSTGRES_15') |
| `application_database_name` | `"onlyoffice"` | Yes | PostgreSQL database name for OnlyOffice. (e.g., 'onlyoffice') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"onlyoffice"` | Yes | PostgreSQL user for OnlyOffice. (e.g., 'onlyoffice') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Valid range: 16-64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions after provisioning. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install. |
| `enable_mysql_plugins` | `false` | Yes | Enables MySQL plugins. Not used by OnlyOffice (PostgreSQL only). |
| `mysql_plugins` | `[]` | Yes | MySQL plugins. Not used by OnlyOffice. |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of the database user password. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting GKE pods. (e.g., 90) |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |

**What really names the database.** The foundation creates the database and user under names
derived from the service name (`$SERVICE`, hyphens become underscores) and injects them as
`DB_NAME` and `DB_USER`, with `DB_HOST=127.0.0.1` (the proxy sidecar); the `db-init` job and
Document Server both read those, and the start-up script copies `DB_PASSWORD` to the `DB_PWD`
Document Server expects. `application_database_name` and `application_database_user` change
nothing, as their descriptions say. `database_type` must stay a PostgreSQL version — a plan-time
check refuses anything else. Document Server creates its own schema and needs no extensions; the
OnlyOffice configuration installs none, so `pg_trgm` below is only a demonstration. The alias
variables are not needed by Document Server either; they show the mechanism.

#### Step 1 — Configure

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]     # harmless; Document Server does not use it
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "OO_DB_HOST_ALIAS"
db_port_env_var_name           = "OO_DB_PORT_ALIAS"
db_user_env_var_name           = "OO_DB_USER_ALIAS"
db_password_env_var_name       = "OO_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "OO_DB_NAME_ALIAS"
```

#### Step 2 — Apply

Creates the extensions job, the rotation job `<service>-pw-rotator`, the Eventarc trigger
`<service>-pw-rot-trigger`, and replaces the Document Server pod with the alias env vars (its full
start-up time). 10–20 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The database identity, and the aliases equal to it
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c \
  'echo "$DB_HOST=$OO_DB_HOST_ALIAS $DB_PORT=$OO_DB_PORT_ALIAS $DB_NAME=$OO_DB_NAME_ALIAS $DB_USER=$OO_DB_USER_ALIAS"'
# The extensions job ran
kubectl get jobs -n "$NS" | grep -i ext
kubectl logs -n "$NS" job/$(kubectl get jobs -n "$NS" -o name | grep -i ext | head -1 | cut -d/ -f2) --all-containers | tail -5
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Expect `DB_HOST=127.0.0.1`, `DB_NAME` and `DB_USER` equal to the service name with underscores,
each alias equal to its standard variable, and an extensions job that completed.

Now run one rotation end to end (`DB_SECRET` is set in **Prerequisites**):

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart Document Server so it reads the new password, then check it works end to end
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthcheck"                          # 200
```

Then repeat the signed conversion from Task 2 Step 4, which needs the database. The start-up
script copies the password into `DB_PWD` on every start, so after the restart Document Server
connects with the rotated password.

#### Explore further

- Read the start-up summary after the restart:
  `kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep cloud-entrypoint` — it names the database
  host, port and name it was given (never the password).
- Submit `database_type = "MYSQL_8_0"` and read the plan error: OnlyOffice supports PostgreSQL
  only.

#### Watch out for

- **Restart after a rotation.** The running pod keeps the password it started with; once the old
  password is disabled, new database connections from that pod can fail until it restarts.
- **Do not change `database_password_length` on a running deployment.** It writes a new password to
  Secret Manager while the database keeps the old one, and the old secret version is destroyed —
  database connections fail until the database jobs are re-run (`db-init` re-sets the role's
  password). Rotation (above) is the supported way to change the password.
- **Do not change `database_type`** on a running deployment, even between PostgreSQL versions:
  the schema Document Server created lives in the current database.
- `database_type = "NONE"` would also require `enable_cloudsql_volume = false` (a plan-time rule),
  and Document Server cannot run without PostgreSQL.

#### Revert

`enable_postgres_extensions = false`, `postgres_extensions = []` (the installed extension stays in
the database — harmless), `enable_auto_password_rotation = false` (the job and trigger are
deleted; the current password stays valid), all five `db_*_env_var_name` back to `""`.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the backup, take a backup of the database and the disk on demand, and understand what this module lets you restore.

**You will:** move the backup CronJob schedule and retention · run a backup now and find the two archives in the backup bucket · see which files a restore actually reads.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none for the backup; a restore needs a PostgreSQL dump you upload yourself.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated database backups. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"sql"` | Yes | Backup file format. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What is worth backing up here.** Document Server's database holds editing-session state, not
your documents: the documents live in the host application, and Document Server keeps only
working copies, its conversion cache and the `forgotten` store on the NFS share. The backup is
still worth having, but it is not a backup of the documents themselves.

**A backup is a pair.** One CronJob, `$SERVICE-files-export`, runs on the schedule. It backs up the
database and the NFS share first (`backups/backup-TIME.tar.gz`), then takes a snapshot of the disk
at `/var/www/onlyoffice/Data` and archives it under the same name
(`disk-backups/backup-TIME.tar.gz`). The CronJob `$SERVICE-db-export` stays but is suspended; a
job made from it by hand does not back up the disk. The
[App_GKE guide](../modules/App_GKE.md), Group 17, describes it.

**There is no sample dump.** The foundation stages a `backup.sql` into the backups bucket only
when the application's scripts directory has one, and the OnlyOffice configuration ships none —
so `enable_backup_import = true` has nothing to read until you upload a dump.

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. The CronJob schedule and the backup job's retention setting are updated. ~3 minutes.

#### Step 3 — Verify

*Schedule and database export verified on `Odoo_GKE`*, before the disk was part of the backup. The backup of database and disk as a pair was proven live on `Vaultwarden_GKE` (about 2.5 minutes; the application pod was not restarted); not run on OnlyOffice.

```bash
kubectl get cronjob -n "$NS"          # …-files-export on the schedule; …-db-export with SUSPEND True
kubectl get cronjob "$SERVICE-files-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'       # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-files-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=900s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/" "gs://gcs-$SERVICE-backups/disk-backups/"
# the same backup-TIME.tar.gz in both folders
```

#### Explore further

- Download the database archive you just made (`gcloud storage cp gs://gcs-$SERVICE-backups/backups/<file> .`) and look inside — it is what you would restore with `backup_file = "backups/<file>"`, together with the disk archive of the same name.
- Try `enable_backup_import = true` with `backup_file = ""`: the plan fails.
- **Restoring through the module (read from the foundation's code; not run on this module).**
  A restore is into a new site: deploy it with `deploy_application = false`, copy
  `backups/backup-TIME.tar.gz` and `disk-backups/backup-TIME.tar.gz` into its backups bucket,
  then update with `deploy_application = true`, `enable_backup_import = true`,
  `backup_format = "auto"` and `backup_file = "backups/backup-TIME.tar.gz"`. The `$SERVICE-db-import` Job restores the
  database; the pod's first step `files-import` restores the disk from the archive of the same
  name. If that archive is missing the pod does not start and the step says so. A dump you
  upload yourself has no disk archive: an empty object `disk-backups/<name>.none` (the dump's
  name up to its first dot) lets the step go on without the disk on purpose. Set
  `enable_backup_import = false` at the next update.

#### Watch out for

- Do not set `enable_backup_import = true` on this running site: the pod's first step
  `files-import` never unpacks over a disk that holds files, or finds no disk archive, and the pod
  does not start. Restore into a new site.
- `backup_file` is a path inside the backups bucket, not a `gs://` URI. `backup_source = "gdrive"`
  fails the plan on GKE.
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
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing custom SQL scripts. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix for SQL scripts in the GCS bucket. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as the root database user. |

#### Step 1 — Configure

Stage two scripts where `02` fails if it runs before `01`. They use their own table and do not
touch Document Server's tables:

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
- Do not edit Document Server's own tables this way: it creates and owns that schema itself on
  first boot.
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

> **Objective:** Understand the Gateway API load balancer that publishes Document Server in the baseline, move it onto your own domain, and control its static IP.

**You will:** read the baseline's Gateway, certificate and health check · put Document Server on your own domain · see that `network_tags` changes nothing · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** none beyond the baseline's global load balancer and IP · **Prerequisites / external setup:** a domain and the ability to create a DNS `A` record.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress for custom domain routing. |
| `application_domains` | `[]` | **No** | Custom domain names for the Ingress. |
| `reserve_static_ip` | `true` | Yes | Provisions a global static external IP for the load balancer. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to auto-generate. |

**In this module the Gateway is already on.** `enable_custom_domain = true` and
`reserve_static_ip = true` are the defaults, so Task 1 already gave you a Gateway, a global IP and
a Google-managed certificate for `<a-b-c-d>.nip.io`. `network_tags` (default `["nfsserver"]`) is
not applied to anything: the NFS mount works without it. Its default is there for the platform's
conventions, not because Document Server needs it.

#### Step 1 — Configure

```hcl
enable_custom_domain = true
application_domains  = ["docs.<your-domain>"]   # your own host instead of nip.io
reserve_static_ip    = true
```

#### Step 2 — Apply

**Update** (warning: `application_domains` is not update-safe). A certificate for your domain is
added to the certificate map and the HTTPRoute gains the hostname; the IP does not change. ~10
minutes. Then create an `A` record for `docs.<your-domain>` pointing at the Gateway IP; the
certificate stays `PROVISIONING` until it resolves.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
echo "$GW_IP"                                   # the IP your A record must point at

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # your domain: PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /healthcheck

# Once the certificate is ACTIVE:
curl -s -o /dev/null -w "%{http_code}\n" "https://docs.<your-domain>/healthcheck"   # 200
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'       # the service URL the module injected
```

A new certificate typically takes 10–60 minutes after DNS resolves. Do not diagnose the module
during that window. Then reconfigure every host application to use the new address.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate, and every host application must be reconfigured. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags, NFS still mounted).
- **Turning the Gateway off (code reading only).** `enable_custom_domain = false` deletes the
  Gateway and certificate and exposes Document Server on a regional L4 LoadBalancer over plain
  HTTP. Host applications served over HTTPS generally refuse to load an editor from an HTTP
  address, so keep the Gateway on.

#### Watch out for

- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.
- Deleting a Gateway does not release its `*-gateway-ip` address; it stays reserved against quota
  until you delete it.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

The custom-domain certificate is removed; the `nip.io` host keeps working. Remove the DNS record
you created, and point host applications back at `$URL`.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches Document Server — and understand why that breaks most host integrations.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (it is, in the baseline); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy for Google identity authentication. |
| `iap_authorized_users` | `[]` | Yes | Users granted access through IAP. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP backend service. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. Required when enable_iap is true. |
| `iap_support_email` | `""` | Yes | Support email displayed on the OAuth consent screen for IAP. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

**Who must reach Document Server.** Two kinds of caller use it: people's **browsers**, which load
the editor and keep a connection open while editing, and the **host application's server**, which
calls the conversion and command APIs and receives Document Server's save callbacks. IAP admits
signed-in browsers; a host server calling the API has no Google session and is refused, so with
IAP on, server-side integration stops working unless the host can present an IAP identity. *Code
reading and ONLYOFFICE's documented flow; not tested on any module.* Use this lab to learn IAP,
and prefer Cloud Armor's allowlist (Lab 21) to restrict who reaches a production Document Server.

#### Step 1 — External setup (Console)

1. **APIs & Services → OAuth consent screen**: configure it (type *Internal* if your project is in an organisation, else *External*), with your support email.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**. Create it, then edit it and add the authorised redirect URI `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (substituting the new client ID).
3. Copy the client ID and secret.

#### Step 2 — Configure

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (the baseline)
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
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/healthcheck"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/healthcheck` in a browser signed in as an authorised user: after sign-in it answers. A user not on the list sees an IAP access-denied page. Re-run the signed conversion from Task 2: it now fails at IAP before reaching Document Server — the integration problem described above.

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

`curl` to `https://$HOST/healthcheck` returns 200 again, and the signed conversion works. Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. |
| `admin_ip_ranges` | `[]` | Yes | IP CIDR ranges allowed for administrative access. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the GKE Ingress backend. |

#### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). The Gateway already exists in the baseline, so only the policy is created and attached. ~10 minutes.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/healthcheck"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/healthcheck?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/healthcheck?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Then repeat the signed conversion from Task 2 Step 4. *Not measured on this module*: if a
preconfigured WAF rule flags a document request, editing fails behind the policy while
`/healthcheck` stays green — read the policy's logs before loosening anything.

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthcheck"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules. Adding your host application's egress addresses the same way exempts its server-to-server calls from the WAF and the rate limit.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. A remaining external L4 IP on the Service (Lab 19 *Explore further*) is not protected.
- The rate-based ban counts the **host application's server** like any client: a busy host
  converting many documents can trip it. Allowlist the host's addresses in `admin_ip_ranges`.
- CDN caches only cacheable static responses (the editor's scripts); editing and conversion
  traffic is dynamic and passes through.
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
| `enable_vpc_sc` | `false` | Yes | Enforces VPC Service Controls perimeters. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for VPC-SC access level. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for VPC-SC Access Context Manager policy. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all GCP services. |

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

gcloud secrets versions access latest --secret="$JWT_SECRET_NAME" --project="$PROJECT" >/dev/null   # generate a secret read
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
- `admin_ip_ranges` is also Cloud Armor's allowlist (Lab 21); clearing it in the revert below
  clears both.

#### Revert

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — controller, pods, autoscaler, disruption budget and volumes:

   ```bash
   kubectl get sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Scale** by changing `min_instance_count` / `max_instance_count` and clicking **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and the StatefulSet replaces its pod — expect several minutes without Document Server while it starts. A rebuild under an unchanged tag does **not** replace the pod (Lab 3); restart it yourself (step 4).

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
   ```

   Document Server's start-up takes minutes, hence the long timeout.

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$PREFIX"
   kubectl get jobs,cronjobs -n "$NS"                       # db-init, files-export, db-export (suspended), your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Re-run a database setup job** (for example after a manual password change) by re-creating it from its definition. Do it for `db-create` first, then the same for `db-init`, which also re-sets the role's password:

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspect the database** — the shared instance uses private IP, so check it through the app: a
   signed conversion (Task 2 Step 4) succeeds only if Document Server can use its database. For a
   SQL session use **Cloud SQL Studio** in the console (database and user `$SERVICE` with hyphens
   as underscores, password from `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`).

8. **Connecting a host application.** Give it `$URL` (or your own domain from Lab 19) as the
   Document Server address and the JWT secret from Task 2. The host must also be reachable
   **from** the cluster, because Document Server downloads documents from it and posts the save
   callback to it (Lab 6).

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # start-up summary, nginx and service logs
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="onlyoffice"` (the `application_name`) for Document Server only, or `severity>=ERROR` for failures. Each start begins with the `[cloud-entrypoint]` summary — the quickest check of what a pod was given.

2. **Monitoring** — with `support_users` set (Lab 2), open the module's GKE dashboard under **Monitoring → Dashboards** (titled with the display name from Lab 3), and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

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

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path returns a literal 200 at the pod (Task 2, step 1, through a port-forward).
- **Database errors in the Document Server log:** confirm the Cloud SQL proxy sidecar is running (`kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pod (Lab 16). If a job of your own is named `db-init`, it has replaced the built-in one (Lab 11).
- **Pod slow to become Ready after every restart:** expected — Document Server starts several
  services and the startup probe allows about 11 minutes. Do not shorten it (Lab 10).
- **Conversion or editor returns error `-8`:** the request's JWT is missing or signed with a
  different secret. Compare the host's configured secret with Task 2's value, and check
  `JWT_HEADER` (`Authorization`) on both sides.
- **A download link from Document Server returns 403 a little later:** the links are signed with
  `storage.fs.secretString`, which Document Server regenerates **on every boot**, so a link issued
  before a pod restart — or by a different replica — is rejected. The document itself is on the share; the host requests the conversion again.
- **Files gone after a restart:** check the start-up log for `cache/files ->
  /opt/onlyoffice/storage`. `OO_STORAGE_DIR unset/not writable` means the store is on the pod's
  ephemeral disk (Lab 13).
- **Redis errors in the log:** confirm `REDIS_HOST` and `NFS_SERVER_IP` agree and the NFS VM is
  running (Lab 15).
- **A rebuilt image is not running:** a rebuild under an unchanged tag does not replace the pod;
  `kubectl rollout restart "$WL" -n "$NS"` (Lab 3).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; raise the quota or use binary memory suffixes), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"`; an address quota (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) is exhausted — free unused addresses (`gcloud compute addresses list --filter="status=RESERVED"`).
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, test the health path at the pod — the Gateway health check needs a literal `200`, while kubelet accepts redirects. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `application_database_name`/`user`, `health_check_config`/`startup_probe_config`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), the variables this wrapper does not pass on (Appendix), and misspelt object keys (dropped silently).
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug. Run **Update** again unchanged; in testing the second run completed both times.
- **Image build or mirror failed:** review **Cloud Build → History**; the workload keeps its previous image.
- **403 / permission errors from the app:** the pod runs as the Kubernetes SA bound by Workload Identity to `gke-sa-<PREFIX>`; each secret the app reads must grant that SA `secretAccessor` (the module does this for secrets it knows about — check with `gcloud secrets get-iam-policy`).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, the database and user, Secret Manager secrets (including the JWT secret), GCS buckets,
Kubernetes Jobs, the Gateway and static IPs, the Cloud Armor policy, and monitoring objects. Resources owned by **Services_GCP**
(the VPC, GKE cluster, shared Cloud SQL, NFS server, registry) are managed separately and are
not removed here. The files Document Server wrote on the NFS share are under the app's
directory on the shared NFS server. Any host application still pointing at this Document Server
stops being able to open documents.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 4 / Lab 7 / Lab 9 | PersistentVolumeClaims (and their disks) of pods you scaled away, or the baseline PVC if the StatefulSet's PVCs outlive it | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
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


## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. |
| `module_documentation` | see `variables.tf` | **No** | URL to the module documentation. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Specify the module services. |
| `credit_cost` | `300` | **No** | Number of platform credits consumed when this module is deployed. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile/Context for custom builds. Not referenced — controlled by the Common module. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used to create resources. |
| `impersonation_service_account` | `""` | Yes | Service account to impersonate when calling GCP APIs from shell scripts. |
| `network_name` | `""` | Yes | Name of the VPC network. Leave empty to auto-discover. Not referenced in this module. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target cluster. Not referenced in this module. |
| `quota_max_pods` | `""` | Yes | Maximum pods allowed in the namespace. Not referenced in this module. |
| `quota_max_services` | `""` | Yes | Maximum Kubernetes Services in the namespace. Not referenced in this module. |
| `quota_max_pvcs` | `""` | Yes | Maximum PVCs in the namespace. Not referenced in this module. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance. Leave empty to auto-discover. Not referenced in this module. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced in this module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR for the inline GKE subnet. Not referenced in this module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for Binary Authorization. Not referenced in this module. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets. Not referenced in this module. |
| `scripts_dir` | `""` | Yes | Path to the scripts directory. Derived from module.onlyoffice_app.path and forwarded to the foundation module. |
| `ingress_settings` | `"all"` | Yes | Ingress settings. Not referenced — GKE ingress is handled by enable_custom_domain. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | VPC egress setting. Not referenced in GKE modules. |
| `display_name` | `"ONLYOFFICE Document Server"` | Yes | Human-readable display name. Not referenced in this GKE module. |
| `description` | see `variables.tf` | Yes | Application description. Not referenced in this GKE module. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Tag of the proxy sidecar image (mirrored into Artifact Registry). |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only one stage is served by the Gateway at a time. Default 'dev' is the stage Terraform always provisions on first apply. Ignored when enable_cloud_deploy is false. (e.g., 'dev', 'staging', 'prod') |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Inline cluster pod range override. Inline only. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Inline cluster service range override. Inline only; the three overrides must be set together (plan-time check). |
| `service_port` | `80` | Yes | Port exposed on the Kubernetes Service (the port clients connect to). Defaults to 80 for standard HTTP applications. Set to match the application's native port when clients must connect on that specific port. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

**What this wrapper actually passes on.** Besides the module metadata, it forwards
`resource_creator_identity`, `impersonation_service_account` and the platform-wiring values the
foundation needs. `requires_services`, `require_services_gcp_module`, `shared_users` and
`technical_support_users` are read by the platform, not by Terraform. **These variables are
declared but not used**: `container_build_config`, `network_name`, `gke_cluster_selection_mode`,
`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`, `sql_instance_name`,
`sql_instance_base_name`, `prereq_gke_subnet_cidr`, `binauthz_evaluation_mode`, `backup_uri`,
`explicit_secret_values`, `scripts_dir` (the wrapper computes its own), `ingress_settings`,
`vpc_egress_setting`, `display_name`, `description`, `cloud_sql_proxy_version`,
`gateway_backend_stage`, `job_execution_wait_timeout`, the `prereq_*_override` CIDRs,
`service_port`, `extra_service_ports` and `job_active_deadline_seconds` — the foundation uses its
own defaults for them. The display name and description that do reach the deployment are the
Group 3 `application_display_name` and `application_description`.

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend & Cluster | Isolate the namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the database, Redis and Gateway paths working |
| Lab 7 — StatefulSet / PVC | See what the baseline StatefulSet's persistent disk holds (and does not), and prove a write survives a pod replacement |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | Keep the app available during node upgrades with a PodDisruptionBudget and spread replicas across zones |
| Lab 10 — Observability | Tune the `/healthcheck` probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs without losing `db-init`, a scheduled CronJob, and a sibling service reached by an injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Prove Document Server's file store on NFS survives a pod replacement, and see why NFS is also what provides Redis |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it, and encrypt it with CMEK |
| Lab 15 — Redis Cache | See which Redis variables reach Document Server and the names it actually reads, and why Redis cannot be switched off |
| Lab 16 — Database Backend | Find Document Server's database identity, add env-var aliases for it, and rotate its password without breaking the service |
| Lab 17 — Backup & Maintenance | Schedule the backup CronJob, run a backup of the database and the disk on demand, and see what a restore reads |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the app database |
| Lab 19 — Access & Networking | Understand the baseline's Gateway API load balancer and `nip.io` certificate, move Document Server onto your own domain, and control its static IP |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of Document Server with IAP, and see why it blocks server-to-server integration |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
