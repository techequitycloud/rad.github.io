---
title: "Woodpecker CI on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Woodpecker CI on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Woodpecker on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Woodpecker_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the image
build, Cloud SQL and the Gateway certificate; registering Woodpecker with a forge and running a
first pipeline another 20–30 minutes; each feature lab 10–40 minutes; every lab end to end about
8–9 hours.

Woodpecker CI is a lightweight, container-native CI/CD engine: a **server** that serves the web UI
and API and receives forge webhooks, and one or more **agents** that run each pipeline step in its
own container. The **Woodpecker CI on GKE Autopilot** module runs both in **one container** of a
single-replica Deployment on the shared GKE Autopilot cluster. Cloud Build builds a custom image
on `woodpeckerci/woodpecker-server:<version>` that grafts in the `woodpecker-agent` binary and a
static busybox (the upstream images are distroless and have no shell); its entrypoint composes
`WOODPECKER_DATABASE_DATASOURCE` from the injected `DB_*` variables, sets `WOODPECKER_HOST` from the
platform's service URL, starts the agent in the background and then runs the server on port
**8000**. The agent uses Woodpecker's **Kubernetes backend** (`WOODPECKER_BACKEND=kubernetes`):
every pipeline step becomes a pod that the agent creates, watches and deletes in the app's own
namespace. That is why the module adds a namespaced RBAC `Role` and `RoleBinding` for the pod's
Kubernetes service account — the only module in the catalogue that does — and why there is no
Cloud Run variant: Cloud Run has no Kubernetes API to create pods in.

Around it: Cloud SQL for PostgreSQL 15 through a Cloud SQL Auth Proxy sidecar (Woodpecker creates
its own schema on first start), a generated `WOODPECKER_AGENT_SECRET` in Secret Manager that the
agent and server share, and a Gateway with a Google-managed certificate on a `<a-b-c-d>.nip.io`
hostname. Woodpecker **will not start without a forge** configured, so the module ships
placeholder Gitea/Forgejo settings (`forge_url`, `forge_client_id`, `forge_client_secret`); the
server boots with them, but nobody can sign in until you point them at a real Gitea or Forgejo
instance with a registered OAuth application. It is a thin wrapper: the Woodpecker-specific pieces
(the image, its entrypoint, the `db-init` job, the agent and forge-client secrets) come from the
shared Woodpecker application configuration; the RBAC objects and the second Kubernetes provider
they need live in the GKE module itself; everything else — networking, secrets, jobs, backups,
security and monitoring — comes from the App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not Woodpecker's
pipeline syntax. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, then connect
  Woodpecker to a Gitea/Forgejo forge, sign in, and run one pipeline to watch the agent create a
  step pod. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. This module has no Group 8, 9 or 15 (the
  disruption-budget settings sit in Group 4, Redis together with Cloud Armor in Group 21).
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
| Task 1 | 1 | Deploy Woodpecker with defaults, connect it to a Gitea/Forgejo forge, run a first pipeline, and find every resource it created | 45–60 min (+20–30 min forge setup) | Baseline | **A Gitea/Forgejo instance and an OAuth application on it** (for sign-in and pipelines) |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Move the shared NFS mount, prove files survive a restart, and see why NFS is also what provides Redis | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Expose Woodpecker's database connection under extra env-var names, run a real password rotation, and see why the entrypoint makes a restart sufficient | 40 min | Small (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see what a restore needs | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the app database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Put the app behind the Gateway API load balancer with a zero-config `nip.io` HTTPS certificate (or your own domain) and control its static IP | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor-cdn--redis-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, see what `enable_cdn` does and does not do, and see what the Redis settings inject | 35 min | Yes (Armor policy) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Woodpecker from the RAD platform, connect it to a Gitea/Forgejo forge, sign in, and
  locate every resource it provisions in the cluster and the project.
- Read back the RBAC grant that lets the co-located agent create one pod per pipeline step, and
  watch it happen.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL
  capability, Artifact Registry, and shared service accounts this module depends
  on). You do not need to deploy this yourself first — the platform
  automatically detects whether it already exists in the target project and
  provisions it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **A reachable Gitea or Forgejo instance** you can register an OAuth application on — this
  catalogue's own `Forgejo_GKE` module works — and a repository on it to build. Without one, the
  deployment boots and answers its health check, but nobody can sign in and no pipeline can run
  (Task 2, steps 4–7). The module configures only the Gitea driver (`WOODPECKER_GITEA = "true"`).
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Cloud SQL,
  Secret Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the
  project.
- `curl` on your workstation.

Set these shell variables once; every task and lab below reuses them (Task 3 also uses `python3` on your workstation):

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="woodpecker"         # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, KSA, RBAC Role)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Run the derived-name block again after Task 1, once the namespace exists. Two more variables come
from the running deployment and are set in Task 1: `HOST` (the public HTTPS hostname) and `URL`.

The Woodpecker container has **no `bash`, `curl` or `python3`** — only the grafted busybox — so
in-pod checks below use `sh`, `printenv` and `wget`.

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

What the defaults give you: one Woodpecker pod (2 vCPU / 4 GiB) and exactly one replica
(`min_instance_count = max_instance_count = 1`, and a plan-time check refuses
`max_instance_count` above 1); a **Deployment** with a Cloud SQL Auth Proxy sidecar
(`enable_cloudsql_volume = true`) in front of a PostgreSQL 15 database; no NFS and no Redis
(`enable_nfs = false`, `enable_redis = false`); a Gateway with a reserved global IP, a
Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); two Secret Manager secrets created by the Woodpecker
configuration — `secret-<PREFIX>-woodpecker-agent-secret` (a generated 40-character value) and
`secret-<PREFIX>-woodpecker-forge-client-secret` (holding the **placeholder**
`forge_client_secret`) — synced into the namespace; a namespaced `Role` and `RoleBinding` named
`<PREFIX>`; and buckets `gcs-<service>-data` (from `storage_buckets`) and `gcs-<service>-backups`.
Woodpecker itself uses neither bucket.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Woodpecker CI (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

   You can leave the forge settings (Group 4) at their placeholders for the first deploy: the
   public hostname Woodpecker needs for the OAuth redirect is only known once the Gateway exists.

2. The platform deploys Services_GCP first if the project does not have it, then builds the image
   with Cloud Build (`application_version = "latest"` is resolved to the pinned build argument
   `WOODPECKER_VERSION = v3.21.0`, because Woodpecker publishes no `latest` tag), creates the
   secrets, the namespace and the Kubernetes Secrets synced from Secret Manager, runs the
   Foundation's `db-create` Job and the module's `db-init` Job (role, database, schema grant and the
   `uuid-ossp` extension), then the Deployment, the RBAC `Role`/`RoleBinding` and the Gateway. A
   first deploy takes roughly **25–40 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log. The 2026-08-12
   > baseline also saw one apply end on `Error: Unauthorized` from the Kubernetes provider after a
   > long run, with the app already healthy; running **Update** again unchanged is the remedy it
   > records.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get role,rolebinding -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a Deployment `$SERVICE` with one pod `2/2` (Woodpecker + `cloud-sql-proxy`), Jobs
   `$SERVICE-db-create` and `$SERVICE-db-init` `Complete`, a CronJob `$SERVICE-db-export`, a
   `Role` and `RoleBinding` both named `$PREFIX`, and a Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Woodpecker Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/healthz` is the path of the startup and liveness probes (and so of the readiness
   probe and the Gateway health check, which needs a literal `200`):

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthz"     # 200
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"            # the web UI
   ```

   *`/healthz` returning a literal 200 and the Service answering 200 were observed in the
   2026-08-12 baseline.* Whether `/` answers 200 or a
   redirect was not recorded.

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8000:80`, then
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8000/healthz`.

2. **Check what Woodpecker was told** (names only for secrets):

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in WOODPECKER_GITEA WOODPECKER_GITEA_URL WOODPECKER_GITEA_CLIENT WOODPECKER_ADMIN WOODPECKER_BACKEND WOODPECKER_BACKEND_K8S_NAMESPACE GKE_SERVICE_URL DB_HOST DB_NAME DB_USER; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^(WOODPECKER_AGENT_SECRET|WOODPECKER_GITEA_SECRET|DB_PASSWORD)$"'
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep cloud-entrypoint
   ```

   Expected: `WOODPECKER_GITEA=true`, the placeholder `http://forgejo.example.internal` and
   `placeholder-client-id`, `WOODPECKER_ADMIN=admin`, `WOODPECKER_BACKEND=kubernetes`,
   `WOODPECKER_BACKEND_K8S_NAMESPACE` equal to `$NS`, `DB_HOST=127.0.0.1`, and the three secret
   names present. The entrypoint log prints the `WOODPECKER_HOST` it derived from
   `GKE_SERVICE_URL`, the namespace, and *Starting Woodpecker agent in the background…* —
   **write the `WOODPECKER_HOST` value down**: it is what the forge's OAuth redirect must match.
   *Code only — the test record does not list the pod's environment.*

3. **See the agent's permissions.** The agent runs as the pod's Kubernetes service account, which
   App_GKE names after the tenant prefix (`$PREFIX`), and the module binds the namespaced Role to
   it. The rules come from Woodpecker's own Helm chart:

   ```bash
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.serviceAccountName}{"\n"}'   # $PREFIX
   kubectl get role "$PREFIX" -n "$NS" -o yaml | sed -n '/^rules:/,$p'
   # pods: watch create delete get list · pods/log: get · persistentvolumeclaims, services, secrets: create delete
   for v in "create pods" "delete pods" "get pods/log" "create secrets" "create deployments"; do
     printf '%-20s %s\n' "$v" "$(kubectl auth can-i $v -n "$NS" --as="system:serviceaccount:$NS:$PREFIX")"
   done
   # yes, yes, yes, yes, no   — namespace-scoped, and nothing beyond the chart's rules
   kubectl auth can-i create pods -n default --as="system:serviceaccount:$NS:$PREFIX"     # no
   ```

   *Code only:* the module's comment records the service-account name being checked against a
   live deployment; the `can-i` answers follow from the Role's rules.

4. **Register Woodpecker on your forge.** On the Gitea/Forgejo instance go to
   **Settings → Applications → Manage OAuth2 Applications**, create an application with the
   redirect URI `<WOODPECKER_HOST>/authorize` (the value from step 2, normally `$URL`), and copy
   the client ID and secret.

5. **Point the deployment at it.** **Update** the deployment (Group 4):

   ```hcl
   forge_url           = "https://<your-forge-host>"
   forge_client_id     = "<oauth-client-id>"
   forge_client_secret = "<oauth-client-secret>"     # stored in Secret Manager, never a plain env value
   admin_username      = "<your-forge-username>"    # gets Woodpecker admin rights at first sign-in
   ```

   Then confirm the plain values landed and that the secret is still a reference, not a value:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv WOODPECKER_GITEA_URL WOODPECKER_GITEA_CLIENT WOODPECKER_ADMIN'
   kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep GITEA_SECRET
   gcloud secrets versions list "secret-${PREFIX}-${APP}-forge-client-secret" --project="$PROJECT" --limit=2
   ```

   The plain values change the pod spec, so the pod is replaced. A new **secret version** alone does
   not change the spec: if the update changed only `forge_client_secret`, restart the pod after
   about two minutes (the Secret Manager sync interval) with
   `kubectl rollout restart "$WL" -n "$NS"`.

6. **Sign in and run a pipeline.** Open `$URL`, sign in through the forge, enable a repository,
   and push a commit containing `.woodpecker.yml`:

   ```yaml
   steps:
     - name: hello
       image: alpine
       commands:
         - echo "hello from the Woodpecker GKE lab"
   ```

7. **Watch the agent create the step pod** — this is what proves the RBAC grant and the
   co-located agent, not just that the server booted:

   ```bash
   kubectl get pods -n "$NS" -w
   ```

   A short-lived pod for the step appears next to `$SERVICE-…`, runs, and is removed by the agent;
   the result shows in the Woodpecker UI. *Code only — the baseline did not run a pipeline.*

   There is **no default account**: Woodpecker accounts are forge accounts, and the forge user
   named in `admin_username` (default `admin`) becomes the Woodpecker administrator at first
   sign-in — set it to your own forge username, or anyone holding a forge account named `admin`
   gets admin rights.

8. **See what the baseline provisioned:**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # woodpecker, cloud-sql-proxy
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}" --format="value(name)"
   kubectl logs -n "$NS" job/"$SERVICE"-db-init --all-containers | tail -5     # … DB Init complete.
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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `Woodpecker CI - GKE Dashboard (…)` (the title comes from `display_name`, Lab 3). Google sends a verification email to new notification addresses. *Verified on `App_GKE`, Group 2; not re-run on Woodpecker.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/healthz" >/dev/null; done`) to see request and CPU panels move.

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
| `application_name` | `"woodpecker"` | **No** | Internal identifier for the application. Must be lowercase, start with a letter, and contain no spaces. (e.g., 'woodpecker', 'woodpecker-prod') |
| `display_name` | `"Woodpecker CI"` | Yes | Human-readable name for the application. Shown in the platform UI. (e.g., 'Woodpecker CI') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Woodpecker CI/CD engine') |
| `application_version` | `"latest"` | Yes | Woodpecker image tag (ghcr.io/woodpecker-app/woodpecker-server + woodpecker-machine-learning, kept in lock-step). Woodpecker publishes no 'latest' tag — 'latest' resolves to the rolling 'release' (stable) tag. (e.g., 'v3.0.2') |

#### Step 1 — Configure

This wrapper names its identity fields `display_name` and `description`; the Foundation's
`application_display_name` / `application_description` are hidden here and change nothing (see
the Appendix). `display_name` reaches the Foundation through the Woodpecker configuration and
becomes the monitoring dashboard title and the static-IP description; `description` is
documentation only.

```hcl
display_name = "Lab Woodpecker"                      # shows up in the dashboard title
description  = "Woodpecker CI lab deployment"        # documentation only
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Woodpecker"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Verified on `App_GKE`, Group 3; not re-run on Woodpecker.*

#### Explore further

- **Version pin:** set `application_version = "v3.21.0"` (or another published `vX.Y.Z` tag).
  Watch **Cloud Build → History** for a new build, then confirm the tag:
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. The pods use
  `imagePullPolicy: Always` for custom images, so a rebuilt image under a reused tag is still
  pulled. The value is passed to the Dockerfile as `WOODPECKER_VERSION`, which selects **both**
  the server and the agent image, so the two always match; `latest` is translated to `v3.21.0`
  because Woodpecker publishes no `latest` tag. *Code only on Woodpecker.*

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. If the build fails the workload keeps the previous image.
- With NFS off (the default) the inferred rollout strategy is **RollingUpdate**: for a moment a
  second Woodpecker pod (server and agent) runs beside the first against the same database, which
  the module otherwise forbids (`max_instance_count` must be 1). To stop the old pod first, set
  `deployment_strategy = "Recreate"` (Lab 6). *Code only.*
- Never change `application_name` on a running deployment: every resource name, the database and
  the namespace derive from it.

#### Revert

```hcl
display_name        = "Woodpecker CI"
description         = "<the module default — see variables.tf>"
application_version = "latest"     # only if you changed it; triggers another build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size the Woodpecker pod, understand why it must stay at one replica, learn which runtime settings apply only when the workload is created, and know what the forge and disruption-budget settings in this group do.

**You will:** see the plan refuse a second replica · lengthen the load-balancer timeout · change the size of the pod and see it replaced · turn on a PodDisruptionBudget · read the forge settings back from the pod.
**Time:** 25 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** a forge only if you change the forge settings (Task 2, steps 4–5).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Set to 1 or more to ensure Woodpecker is always available. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas. Must be 1 (plan-time check): each pod runs a co-located server and agent, and more than one server against the same database is not verified. *(The variable's own description talks about a "media library" and NFS; Woodpecker has neither.)* |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar into the GKE pod, enabling secure Unix socket connections to Cloud SQL. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit for each container instance. (e.g., '2000m' = 2 vCPU) |
| `memory_limit` | `"4Gi"` | Yes | Memory limit for each container instance. (e.g., '4Gi') |
| `container_port` | `8000` | Yes | TCP port that the Woodpecker server listens on inside the container. Confirmed via `docker inspect` of the real v3-tagged image. (e.g., 8000) |
| `enable_pod_disruption_budget` | `false` | Yes | Creates a PodDisruptionBudget to ensure minimum pod availability during node maintenance. |
| `pdb_min_available` | `1` | Yes | Minimum number of pods that must remain available during disruptions. Only used when enable_pod_disruption_budget is true. (e.g., 1) |
| `forge_url` | `"http://forgejo.example.internal"` | Yes | Base URL of the Gitea/Forgejo instance Woodpecker authenticates pipeline triggers against (WOODPECKER_GITEA_URL). Confirmed live: Woodpecker's server refuses to boot at all without a forge configured. Point this at a real Gitea/Forgejo instance (this catalog's own Forgejo_GKE works) and register a real OAuth application there post-deploy. |
| `forge_client_id` | `"placeholder-client-id"` | Yes | OAuth application client ID registered on the Gitea/Forgejo instance (WOODPECKER_GITEA_CLIENT). Placeholder default only. |
| `forge_client_secret` | `"placeholder-client-secret"` | Yes | OAuth application client secret registered on the Gitea/Forgejo instance (WOODPECKER_GITEA_SECRET). Placeholder default only. |
| `admin_username` | `"admin"` | Yes | Forge username(s) (comma-separated) granted Woodpecker admin rights on first login (WOODPECKER_ADMIN). |

**Why one replica.** Every Woodpecker pod runs a server **and** an agent. A second replica would
be a second server writing the same database with no verified coordination, so
`validation.tf` refuses `max_instance_count` above 1 at plan time. Scale pipeline capacity through
the agent instead (its own settings, such as `WOODPECKER_MAX_WORKFLOWS`, are Woodpecker
environment variables you can add in Lab 5 — *code only*), not through replicas.

**What reaches the pod.** `cpu_limit` and `memory_limit` are the live sizing variables — the
Woodpecker configuration builds the container's resources from them (requests unset, so they equal
the limits). The Foundation-shaped `container_resources` is hidden here and **inert** (Appendix).
`timeout_seconds` is the backend timeout on the Gateway policy. The four forge variables become
`WOODPECKER_GITEA_URL`, `WOODPECKER_GITEA_CLIENT`, `WOODPECKER_GITEA_SECRET` (as a Secret
Manager reference, created only while the value is non-empty) and `WOODPECKER_ADMIN`; Task 2
covers them. `enable_pod_disruption_budget` creates a PodDisruptionBudget requiring
`pdb_min_available` pods.

#### Step 1 — Configure

Try the guard first, then apply the real change:

```hcl
max_instance_count = 2          # refused at plan: "max_instance_count must be 1. Each pod runs a co-located Woodpecker server + agent ..."
```

```hcl
max_instance_count           = 1
timeout_seconds              = 600       # LB backend timeout — long log streams
cpu_limit                    = "3000m"   # the pod is replaced with this size (see Verify)
memory_limit                 = "6Gi"
enable_pod_disruption_budget = true
pdb_min_available            = 1
```

#### Step 2 — Apply

**Update**. The backend timeout is updated on the Gateway policy and a PodDisruptionBudget is
created; the pod is replaced with the new size. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl get "$WL" -n "$NS" -o custom-columns=\
"CPU_LIM:.spec.template.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.template.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
kubectl get pdb -n "$NS"                                              # MIN AVAILABLE 1
```

Expected: the resource columns show the sizes you set (`3` CPU / `6Gi`; Autopilot can round a size
up to one it allows): the pod is replaced with the new size. *The new size is read from the code
(`App_GKE/container_sizes.tf`); the rest is verified on `App_GKE`, Group 4; not re-run on Woodpecker.*

**The PDB with one replica.** `minAvailable: 1` on a single pod means a voluntary eviction (a node
drain during an Autopilot upgrade) is **blocked** until it times out — it protects a running
pipeline, at the price of delaying node maintenance. The baseline leaves it off for that reason.

#### Explore further

- `enable_vertical_pod_autoscaling = true` (with `min_instance_count = 1`) replaces the HPA with a
  VPA that resizes the pod by recreating it — read its recommendation with
  `kubectl get vpa -n "$NS"` before trusting it. *Code only on Woodpecker.*
- Pipeline step pods are separate pods the agent creates; they are **not** limited by
  `cpu_limit`/`memory_limit`, and Autopilot bills them for their own requests.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**, which equal the limits here: the baseline bills 2 vCPU / 4 GiB around the clock.
- `container_port` must stay 8000 (the server's HTTP port).
- The forge placeholders let the server boot; they do not make it usable. Leaving
  `admin_username = "admin"` hands Woodpecker admin rights to whoever owns the forge account
  `admin`.

#### Revert

```hcl
timeout_seconds              = 300
cpu_limit                    = "2000m"
memory_limit                 = "4Gi"
enable_pod_disruption_budget = false
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Static environment variables for the Woodpecker application as key-value pairs. (e.g., &#123;LOG_LEVEL='INFO', WEB_API_CORS_ALLOW_ORIGINS='*'}). |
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/db"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/db / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/db
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e master-password -e github -e rotation | head -1)
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. *Verified on `App_GKE`, Group 5; not re-run on Woodpecker.*

**Woodpecker's own settings** are plain `WOODPECKER_*` environment variables, so this group is also
where you tune the product: for example `WOODPECKER_OPEN = "true"` lets any forge user register,
`WOODPECKER_LOG_LEVEL = "debug"` overrides the module's `info`, and setting `WOODPECKER_HOST`
explicitly overrides the value the entrypoint derives from the service URL (useful with your own
domain, Lab 19). Values you set here are merged **after** the module's, so they win. *Code only.*

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `secret_rotation_period` does not rotate anything — it only schedules notifications.
- Rotated values reach the Kubernetes Secret in ~2 minutes but reach the **pod** only on restart.
- Do not override `WOODPECKER_BACKEND`, `WOODPECKER_BACKEND_K8S_NAMESPACE` or `WOODPECKER_AGENT_SECRET`: the agent can only create pods in its own namespace (that is all the Role grants), and the server and agent must share one secret.

#### Revert

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Then delete the lab secret: `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — GKE Backend Config (Group 6)

> **Objective:** Shape how the workload is exposed inside the cluster and how it rolls out, and isolate the namespace with a NetworkPolicy without cutting off real traffic.

**You will:** add a second Service port · switch session affinity · set the grace period and rollout timeout · enable network segmentation and prove the app still serves and still reaches its database and Redis.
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

`extra_service_ports` is declared by this module but **not passed on** (Appendix), so the
Foundation lab's second Service port does not apply here.

```hcl
session_affinity                 = "None"        # spread requests across pods
termination_grace_period_seconds = 45
deployment_strategy              = "Recreate"    # stop the old pod before the new one starts
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Step 2 — Apply

**Update**. The Service is updated in place, a NetworkPolicy is created, and the pod template change triggers a rollout. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.type}{" "}{range .spec.ports[*]}{.name} {.port}->{.targetPort}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# ClusterIP (the Gateway owns the public address)  http 80->8000  None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic and the database still work
curl -s -o /dev/null -w "%{http_code}\n" "$URL/healthz"            # 200
kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --since=10m | tail -5   # proxy still accepting connections
```

The NetworkPolicy explicitly allows the load balancer and health-check ranges, client traffic on
the container port, DNS, HTTPS to Google APIs, and egress to the real Cloud SQL private IP and to
the Redis host. *Verified on `App_GKE` and `Odoo_GKE`, Group 6; not re-run on Woodpecker.*

**Woodpecker-specific risk (code only).** The NetworkPolicy applies to every pod in the namespace —
including the **pipeline step pods** the agent creates — and allows only the egress listed above.
A pipeline that clones from your forge, pulls packages or pushes images on a port or host the
policy does not cover will fail inside the step, and the agent itself must still reach the
Kubernetes API to create those pods. Nothing here was measured on Woodpecker: run a pipeline
(Task 2, step 6) after enabling segmentation, and revert if it fails.

#### Explore further

- Leave `deployment_strategy = null` and do a version bump: with NFS off the inferred strategy is
  `RollingUpdate`, so a second server+agent pod briefly overlaps the first.
- `namespace_name = "lab-shared"` (on a fresh deployment) places the app in a namespace you name;
  the module's own RBAC Role and `WOODPECKER_BACKEND_K8S_NAMESPACE` follow it, so step pods run
  there too.

#### Watch out for

- Enable segmentation only after mapping the app's real traffic — for Woodpecker that includes every pipeline's.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with `RESOURCE_USAGE_RESTRICTION_VIOLATED`.
- The `deployment_strategy` description says the variable is "Not referenced"; it is — `main.tf` forwards it to the Foundation.

#### Revert

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
deployment_strategy              = null
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Give each replica its own persistent block disk by switching the workload to a StatefulSet, and prove the data survives a pod replacement.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD PVC · add a headless Service · write a marker file, delete the pod, and read the marker back from the replacement.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk per replica (kept until you delete it) · **Prerequisites / external setup:** none.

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
stateful_fs_group              = 1000            # any non-zero GID makes the PVC group-writable for the non-root app user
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'id; df -h /srv/appdata'   # the app user; a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/healthz"   # 200 — still serving
```

#### Explore further

- With NFS on (Lab 13), try `stateful_pvc_mount_path` equal to `nfs_mount_path`: the plan fails — *"A container cannot mount two volumes at one path."*
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- **Woodpecker keeps its state in PostgreSQL**, so this lab demonstrates the Foundation mechanism rather than fixing anything for Woodpecker; step workspaces are separate pods and never see this disk. A second replica is refused by the module (Lab 4).

*Verified on `App_GKE` and `Odoo_GKE`, Group 7; not re-run on Woodpecker.*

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

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a pod is started, alive and ready, and add synthetic and metric-based monitoring.

**You will:** set probe timings and see them on the live pod · create an uptime check against the default `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | **Inert here** — forwarded, but App_GKE takes its probes from the Woodpecker configuration, which reads `liveness_probe` (Group 14). Configuration for the Kubernetes liveness probe. Example: &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | **Inert here** — the live startup probe is `startup_probe` (Group 14). Configuration for the Kubernetes startup probe. Example: &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Example: &#123; enabled = true, path = "/healthz", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**Which probe variables are live.** This module has two pairs. The Group 10 pair
(`health_check_config`, `startup_probe_config`) is forwarded to the Foundation but ignored: App_GKE
reads the probes from the application configuration, and the Woodpecker configuration fills them
from the **Group 14** pair, `liveness_probe` and `startup_probe`. `liveness_probe` drives the
liveness and readiness probes **and** the Gateway `HealthCheckPolicy`. Edit those two — on the
form they sit in Group 14 (Cloud Storage), not here.

#### Step 1 — Configure

```hcl
startup_probe = {                 # Group 14 on the form
  enabled               = true
  type                  = "HTTP"
  path                  = "/healthz"
  initial_delay_seconds = 10
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 30      # up to ~5 min for the first schema creation
}
liveness_probe = {                # Group 14 on the form
  enabled               = true
  type                  = "HTTP"
  path                  = "/healthz"   # must return a literal 200
  initial_delay_seconds = 30
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/healthz"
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

**Update**. The pod template changes (a rollout), the HealthCheckPolicy is updated, and an uptime check and an alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 30, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 10, timeoutSeconds 5, periodSeconds 10, failureThreshold 30
kubectl get healthcheckpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.config}{"\n"}'   # requestPath /healthz

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /healthz   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

*Verified on `App_GKE`, Group 10. On Woodpecker the
2026-08-12 baseline recorded `/healthz` returning a literal 200 at the probe; the timing changes above were not re-run.*

**Prove the Group 10 pair is inert:** set `health_check_config = { enabled = true, path = "/nope" }`
and apply. The probes on the pod still show `/healthz` and the pod keeps serving. *Code only.*

The uptime check is safe to leave on for Woodpecker in one respect the guidance on scale-to-zero
services warns about: on GKE the pod never scales to zero (the HPA floor is 1), so the check
cannot be what keeps it warm.

#### Explore further

- Break the live probe on purpose (`liveness_probe.path = "/nope"`): the app returns 404, kubelet restarts the container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts climbing — and every restart also kills the background agent and any pipeline step it was watching. Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host; the baseline's Gateway on a `nip.io` host qualifies.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check, which needs a literal 200.

#### Revert

```hcl
startup_probe       = { enabled = true, path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }
liveness_probe      = { enabled = true, path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/healthz" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (with an equal replacement of the default `db-init`) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks (e.g., database setup). Woodpecker runs its own migrations on startup; use this for additional tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy. |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside Woodpecker (e.g., the Woodpecker web frontend). Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../Woodpecker_Common/scripts/db-init.sh"   # resolved relative to App_GKE
    secret_env_vars  = { ROOT_PASSWORD = "ROOT_PASSWORD" }
    max_retries      = 3
    timeout_seconds  = 600
    execute_on_apply = true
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'wget -qO- "$NGINX_URL" | head -c 60'
# <!DOCTYPE html>...
```

*Verified on `Odoo_GKE` and `App_GKE`, Group 11. On Woodpecker the 2026-08-12 baseline recorded a Group 11 CronJob being created (suspended); the chain and sibling were not re-run.*

**Woodpecker's default job.** Without your list, the module supplies one init job, `db-init`
(`postgres:15-alpine`, `max_retries = 3`): it creates the role and database, grants the schema,
and installs `uuid-ossp`. Woodpecker creates its own tables on first start, so there is no
migrate job. A path in `script_path` is resolved relative to the App_GKE module, hence the
`../Woodpecker_Common/...` form above — a bare `scripts/db-init.sh` would pick up the
Foundation's sample script instead. *Code only.*

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods are billed like any pod.
- Do not use `additional_services` for a second Woodpecker agent: sibling Deployments run under the namespace's default service account, which the module's RBAC Role does not cover — that is why the agent is co-located in the main container.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []        # back to the module's own db-init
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

`binauthz_evaluation_mode` is hidden and not passed on by this module, so the Foundation default
`ALWAYS_ALLOW` (every image runs) always applies when Services_GCP has not
configured the policy already.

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

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations and the cluster checks images; both are set in `Services_GCP`. Then every pod in the cluster — including `additional_services` siblings and **every pipeline step pod** Woodpecker creates (`alpine`, `golang`, whatever your `.woodpecker.yml` names) — goes through the same policy. *Verified on `App_GKE`, Group 12; not re-run on Woodpecker.*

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

- A project policy of `REQUIRE_ATTESTATION` (set outside this module) would block every unattested image — including Woodpecker's step images, so pipelines would stop running. Check `kubectl get events -n "$NS"` for `image policy webhook` denials if steps never start.
- The CI/CD trigger builds **this module's image** from a GitHub repository; it has nothing to do with the pipelines Woodpecker itself runs from your Gitea/Forgejo forge.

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

> **Objective:** Mount the shared NFS share into the pod, prove files survive a pod replacement, and recognise that Woodpecker itself does not need it.

**You will:** turn NFS on at a path you choose · write, restart, read · see the rollout strategy change to Recreate.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Mounts the shared platform NFS into the pod at nfs_mount_path. Woodpecker CI has no media/photo library and does not use this — confirmed against the actual entrypoint.sh, which never references an NFS mount. Left false by default; not required for a stock deployment. |
| `nfs_mount_path` | `"/usr/src/app/upload"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. *(The variable's description calls this "Woodpecker's media library location (WOODPECKER_MEDIA_LOCATION)"; Woodpecker has no such setting — the default path and text were copied from another module.)* |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover or create one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

#### Step 1 — Configure

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # any path the app does not already use
nfs_volume_name = "lab-nfs-vol"
```

`job_active_deadline_seconds` belongs to this group in the Foundation lab but is hidden and not
passed on by this module (Appendix).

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
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'      # Recreate (inferred: NFS is mounted)

kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # NFS set, REDIS empty (enable_redis = false)
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Explore further

- *Verified on `Odoo_GKE` and `App_GKE`, Group 13; not re-run on Woodpecker.*
- **Woodpecker writes nothing to the share.** Its state is in PostgreSQL and each pipeline step runs in a pod of its own, which does not get this mount. The module leaves NFS off for that reason; turning it on buys a share and a Recreate rollout, nothing more.
- Set `enable_nfs = false` while `enable_redis = true` and no `redis_host`: the plan fails, because the default Redis host **is** the NFS server.

#### Watch out for

- Mount the share where the app **actually writes**. A mount at the wrong path gives you a healthy, empty share while the data stays on the pod's ephemeral disk — only a write–restart–read proves it.
- Lock-based stores (SQLite, LevelDB, bbolt, LMDB) misbehave on NFS; use a per-pod disk (Lab 7) for those.

#### Revert

```hcl
enable_nfs      = false
nfs_mount_path  = "/usr/src/app/upload"
nfs_volume_name = "nfs-data-volume"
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
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | see `variables.tf` | **No** | Cloud Storage buckets to create. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and enables CMEK encryption on all storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables at-rest encryption of container images with a customer-managed key. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration for Woodpecker. Example: &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration for Woodpecker. Example: &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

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
  # writable by the image's non-root `woodpecker` user — read its ids first:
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

The write must reach the **bucket**, not just succeed in the container — the last command proves it. *Verified on `App_GKE` and `Odoo_GKE`, Group 14; not re-run on Woodpecker.* Woodpecker does not read or write any bucket itself — the baseline's `gcs-<service>-data` bucket comes from the default `storage_buckets` and stays empty.

#### Explore further

- Remove the `uid`/`gid`/mode options and write again. On a Deployment the mount is then owned by root and the non-root process typically gets `Permission denied` — the GKE Fuse driver does not default to a writable owner for non-root users. (On a StatefulSet with `stateful_fs_group` set, the fsGroup makes it group-writable instead — that is how it worked in testing.)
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

**`startup_probe` and `liveness_probe` in this group** are the module's live probe settings,
placed in Group 14 on the form although they have nothing to do with storage. Lab 10 covers them.

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** see how Woodpecker reaches its PostgreSQL database, expose the connection under extra env-var names, and rotate the database password without breaking Woodpecker.

**You will:** read the connection the entrypoint composes · add `WP_DB_*` aliases · enable automatic rotation and run one rotation end to end.
**Time:** 40 min · **Cost:** small (a Cloud Run job and Eventarc trigger for rotation) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database user password. Valid range: 16–64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `db_name` | `"woodpecker_db"` | Yes | **Inert**: the database is always named after `SERVICE` (the Foundation's `DB_NAME`). Name of the database to create within the Cloud SQL PostgreSQL instance. (e.g., 'woodpecker_db') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"woodpecker_user"` | Yes | **Inert**: the user is always named after `SERVICE` (the Foundation's `DB_USER`). Username of the database user created for the Woodpecker application. (e.g., 'woodpecker_user') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_mysql_plugins` | `false` | Yes | Enable automatic installation of MySQL plugins. Only applicable when using MySQL databases. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the application. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**How Woodpecker connects.** Woodpecker takes one DSN, `WOODPECKER_DATABASE_DATASOURCE`, not
separate host/user/password fields. The entrypoint builds it **at every container start** from
the Foundation's `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_HOST` and `DB_PORT`, URL-encoding the user
and password. On GKE `DB_HOST` is `127.0.0.1` (the proxy sidecar), so it uses
`postgres://…@127.0.0.1:5432/<db>?sslmode=disable`; a socket path or a raw private IP would select
the socket form or `sslmode=require` instead. The database engine is fixed at PostgreSQL 15 by the
Woodpecker configuration (`database_type` is hidden and not passed on), and the configuration
installs no extensions beyond the `uuid-ossp` that `db-init` creates.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "WP_DB_HOST_ALIAS"
db_port_env_var_name           = "WP_DB_PORT_ALIAS"
db_user_env_var_name           = "WP_DB_USER_ALIAS"
db_password_env_var_name       = "WP_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "WP_DB_NAME_ALIAS"
```

Woodpecker reads none of the aliases — they exist for apps with non-standard variable names — so
this step only shows the mechanism.

#### Step 2 — Apply

Creates the rotation job `<service>-pw-rotator`, the Eventarc trigger `<service>-pw-rot-trigger`,
and restarts Woodpecker with the alias env vars. 8–15 minutes.

#### Step 3 — Verify

```bash
# The DSN is composed in the entrypoint, so it is not in the pod spec — only its inputs are
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c WOODPECKER_DATABASE_DATASOURCE   # 0
# Aliases equal the standard variables (no bash in this image — busybox sh)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$WP_DB_HOST_ALIAS $DB_NAME=$WP_DB_NAME_ALIAS $DB_USER=$WP_DB_USER_ALIAS"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Now run one rotation end to end:

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e master-password -e github -e rotation | head -1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart Woodpecker so the entrypoint rebuilds the DSN with the new password
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthz"                            # 200
kubectl logs -n "$NS" "$WL" -c "$APP" --since=5m | grep -i -E "password authentication|database" | head
```

*Rotation verified on `Odoo_GKE`, Group 16; not
re-run on Woodpecker.* Because the DSN is rebuilt from the environment on every start, a restart
is all Woodpecker needs after a rotation. Then sign in once (Task 2, step 6) — a page that needs
the database is better evidence than the health path, whose database dependence was not measured.

#### Explore further

- Look at what `db-init` did on first deploy: `kubectl logs -n "$NS" job/"$SERVICE"-db-init --all-containers`.
- `printenv DB_NAME` inside the pod shows the real, service-named database — not `db_name`.

#### Watch out for

- **Restart after a rotation.** The running pod keeps the DSN it built at start; once the old
  password is disabled, new database connections from that pod fail until it restarts — and the
  restart also restarts the agent, interrupting running pipelines.
- **Do not change `database_password_length` on a running deployment.** It writes a new password to
  Secret Manager while the database keeps the old one, and the old secret version is destroyed —
  database connections fail until the database setup job is re-run. Rotation (above) is the
  supported way to change the password.
- `db_name` / `db_user` change nothing; the database and user are always named after the service.
- `enable_mysql_plugins` / `mysql_plugins` have nothing to act on: the database is PostgreSQL.

#### Revert

`enable_auto_password_rotation = false` (the job and trigger are deleted; the current password stays
valid), all five `db_*_env_var_name` back to `""`.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the database export, take a backup on demand, and know how to restore one.

**You will:** move the backup CronJob schedule and retention · run an export now and find the file in the backup bucket · see what a restore needs.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none. A restore (Step 4) needs a second deployment.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated database and NFS backups. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Runs the import Job `<SERVICE>-db-import`, restoring `backup_file` into an **empty** database. It refuses a database that already has tables. Requires a database and a `backup_file` (plan-time checks). |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"sql"` | Yes | Backup file format. (e.g., 'sql' or 'tar') |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. The CronJob schedule and the backup job's retention setting are updated. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

*Schedule, retention and export verified on `Odoo_GKE` and `App_GKE`, Group 17; not re-run on Woodpecker.*

#### Step 4 — A restore, if you need one

A backup made by this module holds the database, and with it everything Woodpecker keeps: users, repository activations, secrets and pipeline records. A backup can only be restored into an **empty** database; on a site that already has data the import stops and changes nothing. So restore into a new deployment, and keep the old one until you have checked the result.

1. Find the newest backup file: `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Create a second deployment with **another `application_name`**, the `application_version` of the old
   site and `deploy_application = false`. This makes the empty database and the backups bucket, but does
   not start Woodpecker.
3. Copy the file from bucket to bucket. `<NEW_SERVICE>` is the service name of the new
   deployment:
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Update the new deployment. The job `<NEW_SERVICE>-db-import` restores the backup before Woodpecker starts:

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Woodpecker has no passwords of its own: people sign in through your Git forge. The new site has another address, so first set the redirect URI of the forge's OAuth application to `<WOODPECKER_HOST>/authorize` of the new site. Then sign in with an account the old site had, and check your repositories. The webhooks of the repositories still point to the old address.
6. Set `enable_backup_import = false` and update once more. The restored data stays.

*These steps are read from the code; the restore was not run on Woodpecker.*

#### Explore further

- Download the export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) and list what is inside (`tar tzf <file>`): `database.sql`.
- Try `enable_backup_import = true` with `backup_file = ""`: the plan fails.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- `backup_file` is a filename, not a `gs://` URI.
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

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

*Verified on `Odoo_GKE`, Group 18; not re-run on Woodpecker.* Keep scripts to tables of your own: Woodpecker creates and migrates its own schema on start, and a script that edits its tables can break the next upgrade.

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

> **Objective:** Understand the Gateway the baseline already serves Woodpecker through — a zero-config `nip.io` certificate or your own domain — control its static IP, and keep Woodpecker's OAuth redirect in step with the address.

**You will:** read back the Gateway, certificate and health check the baseline created · move Woodpecker to your own domain (optional) · learn what renaming the static IP does to `WOODPECKER_HOST` and the forge.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | **No effect:** App_GKE merges it into a local nothing reads, and NFS works without it. Network tags applied to GKE nodes and pods. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Enable custom domain configuration via Kubernetes Gateway API with SSL certificates. |
| `application_domains` | `[]` | **No** | List of custom domains for the application. (e.g., ['woodpecker.example.com']) |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP for predictable endpoint configuration. Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate from resource prefix. |

#### Step 1 — Configure

The baseline already has the Gateway (`enable_custom_domain = true`, `application_domains = []`,
`reserve_static_ip = true`), so the read-back in Step 3 works without any change. To move
Woodpecker to your own domain:

```hcl
application_domains   = ["ci.example.com"]
environment_variables = { WOODPECKER_HOST = "https://ci.example.com" }   # Group 5 — see below
```

After the apply, create an `A` record for the domain pointing at the Gateway IP, and change the
OAuth application's redirect URI on your forge to `https://ci.example.com/authorize`.
`WOODPECKER_HOST` is set explicitly because the entrypoint otherwise takes it from the
Foundation's service URL, and which host that URL carries once a custom domain is set was not
checked for this guide — read the `[cloud-entrypoint] WOODPECKER_HOST:` log line after the
restart to be sure.

#### Step 2 — Apply

Nothing to apply for the read-back. With your own domain: **Update** (warning: `application_domains` is not update-safe); a certificate for the domain is added and the pod restarts with the new `WOODPECKER_HOST`. ~10 minutes, then up to an hour for the certificate (it stays `PROVISIONING` until DNS points at the Gateway). The baseline created a global IP `$SERVICE-gateway-ip`, a Gateway `$PREFIX-gateway`, an HTTPRoute `$PREFIX-route`, a `HealthCheckPolicy`, a `GCPBackendPolicy`, and Certificate Manager objects `$SERVICE-cert-nipio` / `$SERVICE-cert-map`.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /healthz

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthz"    # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv GKE_SERVICE_URL       # the URL the entrypoint turns into WOODPECKER_HOST
kubectl logs -n "$NS" "$WL" -c "$APP" | grep "WOODPECKER_HOST"
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. *Verified on `App_GKE`, Group 19; the Woodpecker baseline ran with the Gateway on.*

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate, and so a new `WOODPECKER_HOST`. Sign-in then fails until you change the forge's OAuth redirect URI, and the webhooks the forge registered for your repositories point at the old host. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags).

#### Watch out for

- Switching the Gateway off (`enable_custom_domain = false`) changes the public address to a regional L4 IP served over plain HTTP, and Woodpecker's OAuth redirect and webhooks with it. Avoid it on a deployment people use.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain  = true
application_domains   = []
environment_variables = {}
static_ip_name        = ""
network_tags          = ["nfsserver"]
```

Set the forge's OAuth redirect URI back to `$URL/authorize` and remove any DNS record you created.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (it is, in the baseline); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guard fires without it.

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
```

Try it first **without** the client ID/secret: the plan fails with *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — this module's own `validation.tf` carries that check. This module has no `iap_support_email`. Then fill them in and **Update**. ~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Woodpecker's own forge sign-in. A user not on the list sees an IAP access-denied page. *Verified on `App_GKE`, Group 20; not re-run on Woodpecker.*

#### Explore further

- Try `enable_cdn = true` with IAP on: the plan fails — *"Cloud CDN and IAP cannot be enabled together."*

#### Watch out for

- IAP protects only the **Gateway** path. With the Gateway on, a `LoadBalancer` Service is created as `ClusterIP`, so there is no second address (see Lab 19 *Explore further*); `service_type = "NodePort"` is not converted and is not behind IAP — don't combine them.
- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps in the same project to the same people.
- **IAP also stops your forge.** The forge calls Woodpecker's webhook endpoint without a Google identity, so with IAP on, pushes no longer trigger pipelines, and the OAuth round-trip from the forge only works in a browser that has already passed IAP. Use IAP only if you trigger pipelines manually or the forge reaches Woodpecker some other way. *Code only — not tested.*

#### Revert

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

`curl` to `https://$HOST/` returns 200 again. Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor, CDN & Redis (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of Woodpecker that blocks common attacks and rate-limits clients, see what `enable_cdn` does on GKE, and see what the Redis settings inject — and why Woodpecker ignores them.

**You will:** enable Cloud Armor · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band · switch Redis on and read the injected variables.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) · **Prerequisites / external setup:** none.

This module puts the Cloud Armor/CDN settings and the Redis settings in the same group.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Creates the policy `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE at priorities 1000–1003; 500 req/min per IP rate-based ban at 2000; default allow) and attaches it via the `GCPBackendPolicy`. |
| `admin_ip_ranges` | `[]` | Yes | CIDRs allowed at priority 100, ahead of the WAF rules. Also used as the VPC-SC admin access level (Lab 22). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Activates the Gateway path only. The `GCPBackendPolicy` has no CDN field, so the backend service keeps `enableCDN: false` until you enable CDN yourself. Mutually exclusive with IAP. |
| `enable_redis` | `false` | Yes | Injects `REDIS_HOST`/`REDIS_PORT` (and `REDIS_URL` while `redis_auth` is empty). Woodpecker does not use Redis — nothing in its entrypoint or configuration reads these. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Leave blank to default to the NFS server IP. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if authentication is not required. Treated as sensitive. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
enable_redis       = true                   # Redis host defaults to the NFS VM ...
enable_nfs         = true                   # ... so NFS must be on (Group 13), or the plan fails
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). The Gateway already exists in the
baseline, so only the policy and the backend policy change; the pod rolls for the Redis variables
and the NFS mount. ~10 minutes.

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

curl -s -o /dev/null -w "normal: %{http_code}\n" "$URL/healthz"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "$URL/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "$URL/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)

kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST:$REDIS_PORT URL=$REDIS_URL'
# REDIS_HOST equals NFS_SERVER_IP; REDIS_URL=redis://<nfs-ip>:6379
```

*Verified on `App_GKE`, Group 21 (Armor, CDN), and
`Odoo_GKE`, Redis; not re-run on Woodpecker.*

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "$URL/healthz"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Set `redis_auth = "lab-redis-password"`: `REDIS_URL` disappears and `REDIS_AUTH` appears as a `secretKeyRef` (`kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS`).

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- **The rate-based ban and the WAF rules also apply to your forge.** Webhook deliveries from a busy forge come from a few source IPs, and a webhook body containing script-like text can match the XSS/SQLi rules — a blocked delivery silently means "no pipeline". Put the forge's egress range in `admin_ip_ranges` if you see 403/429 in the forge's webhook log. *Code only.*
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- CDN in front of Woodpecker's UI and API brings little; a CDN setting you add out-of-band may be reset when GKE's Gateway controller reconciles the backend.
- `enable_redis` changes nothing for Woodpecker except the environment; leave it off.

#### Revert

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
enable_redis       = false
enable_nfs         = false
redis_auth         = ""
```

The policy is detached and deleted; the Gateway stays (it belongs to the baseline).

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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads its secrets — or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Verified on `App_GKE`, Group 22; not re-run on Woodpecker.* A restart also restarts the agent and interrupts running pipelines.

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

2. **Scale** — Woodpecker is fixed at one replica (Lab 4); pipeline capacity comes from the agent, not from replicas. The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6). A manual `kubectl scale` is overridden by the HPA or the next apply.

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and the pod is replaced. Any pipeline running at that moment is interrupted with it — upgrade between builds.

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
   kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv DB_NAME DB_USER     # the service-named database and role
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # server and agent, interleaved (one container)
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="woodpecker"` for Woodpecker only (the container is named after `application_name`), or `severity>=ERROR` for failures. Pipeline step pods log in the same namespace under their own pod names.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → Woodpecker CI - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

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
- **Woodpecker exits at start or cannot reach its database:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; raise the quota or use binary memory suffixes), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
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
Kubernetes Jobs, the RBAC Role and RoleBinding, the Gateway and static IPs, the Cloud Armor policy, and monitoring objects. Resources owned by **Services_GCP**
(the VPC, GKE cluster, shared Cloud SQL, NFS server, registry) are managed separately and are
not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Manual Jobs (`lab-cron-manual`, `lab-export-now`) | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 18 | Your staged SQL bucket | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | DNS `A` records for your own domain | Delete them at your DNS provider |
| Lab 20 | OAuth client and consent screen | **APIs & Services → Credentials** |
| Lab 21 | CDN enabled out-of-band | Removed with the backend service when the Gateway is deleted |
| Task 2 | The OAuth application on your forge, and the webhooks the forge created for activated repositories | Delete them on the forge — they point at a host that no longer exists |
| Lab 12 | Binary Authorization attestor, note and signing key; project policy | Shared with other apps — leave unless the project is yours alone |

After deletion, confirm:

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

A static IP or VPC address can take 20–30 minutes to be released after its load balancer is deleted; if a delete fails on an address still in use, wait and retry.

---

### Woodpecker-specific notes for Tasks 3–6

- **No forge, no sign-in.** The placeholder forge settings only let the server boot. If sign-in
  fails, check the `[cloud-entrypoint] WOODPECKER_HOST:` log line against the forge's OAuth
  redirect URI (`<WOODPECKER_HOST>/authorize`) — they must match exactly, scheme included.
- **Pipelines stay pending / steps never start.** The agent lives in the same container as the
  server and is started in the background; if it dies, Kubernetes does not restart it on its own —
  only a pod restart does. Read its lines in `kubectl logs -n "$NS" "$WL" -c "$APP"`, and restart
  the pod. Check the agent's permissions with
  `kubectl auth can-i create pods -n "$NS" --as="system:serviceaccount:$NS:$PREFIX"` (Task 2,
  step 3), and look for step pods stuck `Pending` (Autopilot is adding a node — wait) or rejected
  by Binary Authorization or a NetworkPolicy (Labs 12 and 6).
- **The agent secret.** `WOODPECKER_AGENT_SECRET` is generated once
  (`secret-<PREFIX>-woodpecker-agent-secret`) and shared by the server and the co-located agent.
  Never rotate it by hand on its own; both read it at start, so restart the pod after any change.
- **A restart interrupts pipelines.** Version bumps, password rotations, secret changes and most
  updates replace the pod, which stops the agent and orphans any step pod it was watching. Delete
  leftover step pods with `kubectl get pods -n "$NS"` and `kubectl delete pod …`.
- **`Error: Unauthorized` at the end of a long apply** comes from the module's own Kubernetes
  provider (it creates the RBAC objects) and was seen in the 2026-08-12 baseline with the app
  already healthy. Run **Update** again unchanged.
- **Tear-down.** Deleting the deployment deletes the namespace (with any leftover step pods), the
  database and the secrets. Export the database first if you want the pipeline history (Lab 17),
  and clean up the forge side (table above).


## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. Many are declared only to mirror the foundation: `Woodpecker_GKE/main.tf` does not pass them on, so changing them has no effect — those rows say so.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `175` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `application_database_name` | `"gkeappdb"` | Yes | **Inert**: the database is always named after `SERVICE`. |
| `application_database_user` | `"gkeappuser"` | Yes | **Inert**: the user is always named after `SERVICE`. |
| `application_description` | see `variables.tf` | Yes | **Inert here** (not passed on); the wrapper's `description` (Lab 3) is the live field. |
| `application_display_name` | `"App_GKE Application"` | Yes | **Inert here** (not passed on); the wrapper's `display_name` (Lab 3) sets the dashboard title. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | **Inert here** (not passed on); the Foundation default `ALWAYS_ALLOW` applies. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | **Inert here** (not passed on; the Woodpecker configuration sets `/cloudsql`, unused on GKE where the proxy listens on loopback). |
| `container_build_config` | see `variables.tf` | Yes | **Inert here** (not passed on); the Woodpecker configuration supplies its own build (Dockerfile in the shared Woodpecker scripts, `WOODPECKER_VERSION` build argument). |
| `container_image` | `""` | Yes | **Inert here** (not passed on); the image is always built. |
| `container_image_source` | `"custom"` | Yes | **Inert here** (not passed on); the Woodpecker configuration always builds a custom image. |
| `container_protocol` | `"http1"` | Yes | **Inert here** (not passed on); the Service speaks HTTP/1.1. |
| `container_resources` | see `variables.tf` | Yes | **Inert here** (not passed on); use `cpu_limit` / `memory_limit` (Lab 4). |
| `database_type` | `"POSTGRES"` | **No** | **Inert here** (not passed on); the Woodpecker configuration fixes PostgreSQL 15. |
| `enable_postgres_extensions` | `false` | Yes | **Inert here** (not passed on); the Woodpecker configuration sets it off, and `db-init` creates `uuid-ossp` itself. |
| `job_execution_wait_timeout` | `900` | Yes | **Inert here** (not passed on); App_GKE's own default applies. |
| `network_name` | `""` | Yes | **Inert here** (not passed on); network discovery is automatic. |
| `postgres_extensions` | `[]` | Yes | **Inert here** (not passed on). |
| `prereq_subnet_cidr_override` | `""` | **No** | **Inert here** (not passed on). |
| `sql_instance_base_name` | `"app-sql"` | Yes | **Inert here** (not passed on). |
| `sql_instance_name` | `""` | **No** | **Inert here** (not passed on); the Services_GCP instance is discovered. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | **Inert here** (not passed on). |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic |
| Lab 7 — StatefulSet / PVC | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Move the shared NFS mount, prove files survive a restart, and see why NFS is also what provides Redis |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK |
| Lab 16 — Database Backend | Expose Woodpecker's database connection under extra env-var names, run a real password rotation, and see why the entrypoint makes a restart sufficient |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see what a restore needs |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the app database |
| Lab 19 — Access & Networking | Put the app behind the Gateway API load balancer with a zero-config `nip.io` HTTPS certificate (or your own domain) and control its static IP |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 21 — Cloud Armor, CDN & Redis | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, see what `enable_cdn` does and does not do, and see what the Redis settings inject |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
