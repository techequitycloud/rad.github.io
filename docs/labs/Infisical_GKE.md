---
title: "Infisical on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Infisical on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Infisical on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Infisical_GKE)**

## Overview

**Estimated time:** 45–75 minutes

Infisical is an open-source, end-to-end encrypted secrets management platform:
teams and CI/CD pipelines store, inject, and rotate application secrets from a
single platform. This lab takes you through the full operational lifecycle of the
**Infisical on GKE Autopilot** module on Google Cloud: deploy it, access and
verify it, run it day-to-day, observe it, diagnose common problems, and tear it
down.

The lab focuses on operating the **GKE module and the Google Cloud platform**,
not on Infisical product features. For the complete list of provisioned services
and every configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/Infisical_GKE) —
this lab deliberately does not duplicate that detail so it stays accurate over
time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Access and verify the running service, and bootstrap the first admin account.
- Perform day-2 operations — inspect, scale, update, and manage secrets and backups.
- Observe the service with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL, Artifact
  Registry, and shared service accounts this module depends on). You do not need
  to deploy this yourself first — the platform automatically detects whether it
  already exists in the target project and provisions it before this module if
  not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** authenticated: `gcloud auth login` and `gcloud auth application-default login`.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input in the Configuration Guide — including the scaling and version inputs in the Day-2 tasks — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Task 1 — Deploy the module [Automated]

1. In the RAD platform, open **Solutions → Solution Catalog → RAD modules**, then open **Infisical (GKE)** from the **Platform Modules** list, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review
   the inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/Infisical_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status
   page with real-time logs.

2. The platform provisions the GKE workload (a stateless `Deployment` behind a
   Gateway with a reserved static IP), a Cloud SQL (PostgreSQL 15)
   database, its Secret Manager secrets (`ENCRYPTION_KEY`, `AUTH_SECRET`,
   `ADMIN_PASSWORD`, and the database password), builds the custom container
   image, and runs the `db-init` job. First deploys take roughly **20–35
   minutes** (Cloud SQL creation, the custom image build, and the Gateway
   dominate).

3. When it completes, get cluster credentials and discover the resources:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NAMESPACE=$(kubectl get ns -o name | grep infisical | sed 's|namespace/||' | head -1)
   SERVICE=$(kubectl get svc -n "$NAMESPACE" -o name | grep infisical | sed 's|service/||' | head -1)
   GW_IP=$(kubectl get gateway -n "$NAMESPACE" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "Namespace: $NAMESPACE"
   echo "Service:   $SERVICE"
   echo "URL: $URL"
   ```

   A new certificate can take up to an hour. Until then `https` does not answer; use
   `kubectl port-forward` to the Service if you do not want to wait.

---

## Task 2 — Access & verify [Manual]

1. Confirm the service is healthy and connected to its database. Infisical
   exposes an unauthenticated status endpoint:

   ```bash
   curl -s "$URL/api/status"   # expect HTTP 200 with a JSON body
   ```

2. **Check that the site has its administrator.** The server creates it while it
   starts; until then anybody who opens the site could sign up as its administrator:

   ```bash
   curl -s "$URL/api/v1/admin/config" | grep -o '"initialized":[a-z]*'   # expect true
   ```

   An empty `site_url` means the address the platform gives the site. Set it only
   for a custom domain.

3. Retrieve the generated admin password and log in at `$URL`:

   ```bash
   gcloud secrets versions access latest \
     --secret="$(gcloud secrets list --project="$PROJECT" \
       --filter="name~infisical-admin-password" --format='value(name)')" \
     --project="$PROJECT"
   ```

   The admin email is the module's `admin_email` input (default
   `admin@example.com`). If the account still doesn't exist, check the
   job's pod logs (Task 5).

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload and its pods:**

   ```bash
   kubectl get pods,svc,hpa -n "$NAMESPACE"
   kubectl logs -n "$NAMESPACE" deploy/"$SERVICE" --tail=100
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on
   the deployment details page — the module owns the workload spec, so scaling is
   a configuration change, not a manual `kubectl` edit.

3. **Update the application version tag** by changing `application_version` in
   the RAD platform and applying it via **Update**; a new image builds and a new
   rollout begins. `"latest"` maps to a pinned known-good release as the
   Dockerfile build arg.

4. **Manage secrets and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~infisical"
   kubectl get jobs -n "$NAMESPACE"   # db-init + admin-bootstrap
   ```

5. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. infisicaldemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^infisical" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
     --project="$PROJECT" --limit 50
   ```

2. **Monitoring** — review GKE workload metrics (CPU/memory utilisation, HPA
   scaling) and Cloud SQL metrics. The module can provision an **uptime check**
   via `uptime_check_config`; if enabled, confirm it is green under Monitoring →
   Uptime checks.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Infisical releases.

- **Pod not Ready / CrashLoopBackOff:** the startup and liveness probes target
  HTTP `/api/status`, which only returns 2xx once the database (and Redis, if
  enabled) connections are healthy — allow the default generous delay/threshold
  on first boot.
  ```bash
  kubectl describe pod -n "$NAMESPACE" -l app=infisical
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE" --tail=200
  ```
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`,
  the DB password secret exists, and the `db-init` job completed. Confirm the
  Cloud SQL Auth Proxy sidecar container is running (`enable_cloudsql_volume =
  true`).
- **The site has no administrator** (`"initialized":false` in Task 2; the deployment
  then ends with an error that names `admin-bootstrap`): look for
  `[admin-bootstrap]` in the site's log. The server tries for 10 minutes after each
  start.
  ```bash
  kubectl logs -n "$NAMESPACE" "deployment/$SERVICE" --all-containers --tail=-1 | grep admin-bootstrap
  ```
- **`REDIS_URL` / `REDIS_SENTINEL_HOSTS` / `REDIS_CLUSTER_HOSTS` must be defined
  crash on boot:** confirm `enable_redis` was forwarded correctly and, if
  `redis_auth` is set, that the Redis secret propagated.
- **Image build failed:** review Cloud Build history for the failed build's log.
- **IAM / Workload Identity errors:** verify the workload service account's IAM
  roles and Workload Identity binding.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas (including the critical rule never to rotate `ENCRYPTION_KEY` after first
boot, and the `site_url` requirement above).

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon
(**Delete**). Delete runs `terraform destroy` and is irreversible (the
deployment record is retained for history). If a deployment is stuck and the RAD
platform can no longer manage it (for example after manual changes that conflict
with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from
RAD's records **without** destroying the cloud resources (it makes RAD forget the
deployment). Delete removes everything the module created — the GKE workload and
Service, the reserved static IP, Cloud SQL database, and Secret Manager secrets.
Resources owned by **Services_GCP** (the VPC, GKE cluster, shared Cloud SQL,
registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module provisions the GKE workload, Cloud SQL (PostgreSQL 15), secrets, builds the custom image, and runs `db-init` |
| 2 — Access & verify | Manual | Health check passes; log in with the generated admin password |
| 3 — Operate | Manual | Inspect pods, scale, update version, manage secrets/jobs, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review GKE/Cloud SQL metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, database, init-job, build, and IAM issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
