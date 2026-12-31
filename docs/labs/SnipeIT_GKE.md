---
title: "SnipeIT on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy SnipeIT on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# SnipeIT on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/SnipeIT_GKE)**

## Overview

**Estimated time:** 45–90 minutes

Snipe-IT is a free, open-source IT asset and inventory management system for
tracking hardware, software licences, accessories, and consumables, with
asset check-in/out, audit logging, depreciation, and a full REST API. This
lab takes you through the full operational lifecycle of the **Snipe-IT on
GKE Autopilot** module on Google Cloud: deploy it, access and verify it, run
it day-to-day, observe it, diagnose common problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud
platform**, not on Snipe-IT product features. For the complete list of
provisioned services and every configuration input (organised by group), see
the [Configuration Guide](https://docs.radmodules.dev/docs/modules/SnipeIT_GKE) —
this lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster and access the running workload, and sign in as the generated administrator.
- Perform day-2 operations — inspect, scale, update, and manage secrets and storage.
- Observe the workload with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL, Artifact
  Registry, and shared service accounts this module depends on). You do not need
  to deploy this yourself first — the platform automatically detects whether it
  already exists in the target project and provisions it before this module if
  not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed; `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input in the Configuration Guide — including the scaling and version inputs in the Day-2 tasks — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Task 1 — Deploy the module [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Snipe-IT (GKE)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the
   inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/SnipeIT_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform deploys the workload into the GKE Autopilot cluster running the
   official `snipe/snipe-it` PHP/Apache image (no custom build), provisions a
   Cloud SQL for MySQL 8.0 database with its Secret Manager secrets (the
   Laravel `APP_KEY`, the administrator's password and the database password), a folder on the
   project's NFS file server mounted at `/var/lib/snipeit` for uploaded asset
   images/signatures/barcodes, a Cloud Storage `snipeit-uploads` bucket, and
   runs three ordered initialisation jobs (`db-init`, `migrate`, then
   `snipe-prepare`, which creates the first administrator). First
   deploys take roughly **20–35 minutes** (creating Cloud SQL
   dominates).

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NAMESPACE=$(kubectl get ns -o name | grep snipeit | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NAMESPACE"
   kubectl get all -n "$NAMESPACE"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the workload is running and find its public address. By default
   (`enable_custom_domain = true`) that is a Gateway with an HTTPS address on
   `nip.io`; it is also the deployment's output `service_url`:

   ```bash
   kubectl get pods,svc,gateway -n "$NAMESPACE"
   GW_IP=$(kubectl get gateway -n "$NAMESPACE" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

2. Confirm the service is healthy. `/health` is Snipe-IT's unauthenticated
   health page; `/` answers with a redirect to the login page. A new
   certificate can take up to an hour before HTTPS answers:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"   # expect 200
   ```

3. Sign in. The `snipe-prepare` job has already created the first
   administrator, so there is no setup wizard and no open sign-up. The username
   is **`admin`** and its email is `admin_email` (default `admin@example.com`).
   The generated password is in the secret
   `secret-<tenant><hash>-snipeit-admin-password` (output
   `admin_password_secret`):

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~snipeit-admin-password" --format="value(name.basename())" --limit=1)"; echo
   ```

   Open `$URL` in a browser and sign in. The secret holds the first password
   only; it does not follow a change made in Snipe-IT. A site that was set up
   earlier keeps its own administrator. If a redirect lands on the wrong host,
   compare `APP_URL` with the address you're browsing to: the container sets it
   at each start from the deployment's own address (`GKE_SERVICE_URL`).

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployment, pods, and persistent volume claims:

   ```bash
   kubectl get deploy,pods,pvc -n "$NAMESPACE"
   kubectl describe deploy -n "$NAMESPACE"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on
   the deployment details page — the module owns the workload spec, so
   scaling is a configuration change, not a manual `kubectl scale` (a manual
   edit would be reverted on the next apply). `min_instance_count` and
   `max_instance_count` both default to `1`; scaling beyond one replica
   without verified shared-NFS/session-driver behaviour risks split sessions
   and lock contention. Session affinity (`ClientIP`) is set by default so a
   client's requests reach the same pod.

3. **Update the application version** by changing the version input in the RAD
   platform and applying it via **Update**; a new image is pulled and a
   rolling update replaces the pods. Set `application_version` to an exact
   `snipe/snipe-it` release tag (the default is `v8.8.7`) rather than a
   moving tag such as `v8-latest`.

4. **Manage secrets, storage, and jobs:**

   ```bash
   kubectl get secrets -n "$NAMESPACE"
   gcloud secrets list --project="$PROJECT" --filter="name~snipeit"
   kubectl get jobs -n "$NAMESPACE"          # db-init, migrate and snipe-prepare
   ```

   Never rotate the `APP_KEY` secret after first boot — it invalidates every
   active session and any application data Snipe-IT encrypted with the old key.

5. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. snipeitdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^snipeit" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^snipeit" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NAMESPACE" deploy/"$(kubectl get deploy -n "$NAMESPACE" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Logs Explorer filter:
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — open the GKE / Kubernetes dashboards and review pod CPU and
   memory utilisation, restart counts, and request metrics. `uptime_check_config`
   is **disabled by default** for this module — enable it in the deployment
   inputs if you want a provisioned uptime check and check-failure alert under
   Monitoring → Uptime checks / Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Snipe-IT releases.

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs. The startup
  probe is TCP on the container port (30 s initial delay, ~5-minute failure
  window) to allow first-boot DB setup; the liveness probe is HTTP `GET /health`
  (300 s initial delay) — a connection failure to MySQL will keep the pod
  from becoming Ready.
  ```bash
  kubectl describe pod -n "$NAMESPACE" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NAMESPACE" <pod> --previous       # logs from the crashed container
  ```
- **Database connection errors:** confirm the Cloud SQL instance is
  `RUNNABLE`. This variant reaches Cloud SQL via the **Auth Proxy sidecar on
  `127.0.0.1:3306`** (`enable_cloudsql_volume = true`); confirm the sidecar
  container is running alongside the app container in the pod.
- **Initialisation job failed:** inspect the job and its pod logs for each
  job in the chain (`db-init` runs first, then `migrate`, then `snipe-prepare`):
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl logs -n "$NAMESPACE" job/<migrate-job-name>
  kubectl logs -n "$NAMESPACE" job/<snipe-prepare-job-name>
  ```
  Without an administrator the site does not start: the pod's log then says
  that the site is not set up yet. Repair the job and run **Update** again.
- **Redirects land on the wrong host:** almost always an `APP_URL` mismatch —
  confirm the container's `APP_URL` matches the host you're browsing to.
- **Uploads/asset images disappear after a restart:** confirm `enable_nfs =
  true` and that the NFS file server is running and reachable from the pod.
- **Pending pod / no external IP:** check `kubectl describe pod` events for
  resource or quota issues, and confirm the Gateway has an
  address (`kubectl get gateway -n "$NAMESPACE"`).
- **Image pull errors:** confirm the image exists in Artifact Registry and the
  node service account can pull it.

See the Configuration Guide's *Configuration Pitfalls* section for
setting-specific gotchas (including the critical rule never to rotate
`APP_KEY` after first boot, and the `upload_max_filesize ≤ post_max_size` /
`min_instance_count ≤ max_instance_count` plan-time guards).

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, Cloud SQL database, Filestore (NFS) instance, Secret Manager
secrets, GCS buckets, and Artifact Registry images. Resources owned by
**Services_GCP** (the VPC, GKE cluster, shared Cloud SQL, registry) are
managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys the GKE workload, Cloud SQL (MySQL 8.0), NFS, secrets, storage bucket, and runs `db-init` → `migrate` → `snipe-prepare` |
| 2 — Access & verify | Manual | Connect to the cluster; health check passes; sign in as the generated administrator |
| 3 — Operate | Manual | Inspect workload, scale, update version, manage secrets/storage, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and (optional) uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, database, init-job, sign-in address, and NFS/scheduling issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
