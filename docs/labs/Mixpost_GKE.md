---
title: "Mixpost on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Mixpost on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Mixpost on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Mixpost_GKE)**

## Overview

**Estimated time:** 45–90 minutes

Mixpost is an open-source, self-hosted social media scheduling and management
platform — a Buffer/Hootsuite alternative for composing, scheduling, publishing,
and analysing posts across multiple social accounts from one dashboard. This lab
takes you through the full operational lifecycle of the **Mixpost on GKE
Autopilot** module on Google Cloud: deploy it, access and verify it, run it
day-to-day, observe it, diagnose common problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**, not
on Mixpost product features. For the complete list of provisioned services and
every configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/Mixpost_GKE) —
this lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster and access the running workload.
- Perform day-2 operations — inspect, scale, update, and manage secrets and storage.
- Understand why this variant keeps at least one pod always running, and what
  that means for scheduled post publishing.
- Observe the workload with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL,
  NFS/Redis host, Artifact Registry, and shared service accounts this module
  depends on). You do not need to deploy this yourself first — the platform
  automatically detects whether it already exists in the target project and
  provisions it before this module if not (see Task 1).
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Mixpost (GKE)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the
   inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/Mixpost_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform deploys the workload into the GKE Autopilot cluster (the prebuilt
   `inovector/mixpost` image — no custom build), provisions a Cloud SQL
   (MySQL 8.0) database with its Secret Manager secrets (the Laravel `APP_KEY`,
   the first account's password and the database password), a Cloud Storage
   bucket, mirrors the prebuilt image into Artifact Registry, and runs two
   one-shot jobs: `db-init` creates the application database and user via the
   Cloud SQL Auth Proxy sidecar, and `first-account` creates the first account. First
   deploys take roughly **15–30 minutes** (Cloud SQL creation dominates).

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep mixpost | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the workload is running and find its external address:

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   The pod-level startup and liveness probes are both **TCP on port 80**
   (Mixpost answers `/` with a `302` redirect that an HTTP kubelet probe would
   otherwise follow into a dead end at `:443`), so a `1/1 Running` pod is the
   right health signal here rather than an HTTP probe result.

2. Confirm the service responds:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # expect 200 or 302
   ```

3. Open `$URL` in a browser and sign in. The job `first-account` created
   the only account before the site was public: the email is the input
   `mixpost_admin_email` (default `admin@example.com`) and the password is
   generated. Read it (the output `admin_password_secret` names the secret), and
   change it after the first sign-in:

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~mixpost.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployment, pods, and PVCs:

   ```bash
   kubectl get deploy,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on the deployment details page —
   the module owns the workload spec, so scaling is a configuration change, not a
   manual `kubectl scale` (a manual edit would be reverted on the next apply).
   The maximum is 1 by default: every container runs Mixpost's scheduler and
   queue workers, so with more than one a scheduled post can be handled more
   than once. Raise `max_instance_count` only if you accept that.
   Session affinity (`ClientIP`) is set by default to keep a client routed to the
   same pod. Because the workload is NFS-backed, updates roll out with the
   `Recreate` strategy (the old pod is terminated before the new one starts) to
   avoid two pods deadlocking on the shared NFS volume and database.

3. **Understand why this variant defaults to always-on.** Unlike the Cloud Run
   variant's cold-start default, this module keeps `min_instance_count = 1` —
   at least one pod is always running, so the supervisord-managed Laravel
   scheduler and queue worker publish scheduled social posts without any
   external Cloud Scheduler wiring. Scaling this to `0` stops scheduled
   publishing entirely; do not do so if scheduled posting is in use.

4. **Update the application version** by changing the version input in the RAD platform
   and applying it via **Update**; a new image is pulled and the pod is recreated —
   there is no separate migration job, since the image runs
   `php artisan migrate --force` on every boot.

5. **Manage secrets, storage, and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~mixpost"
   kubectl get jobs -n "$NS"          # db-init job
   ```

6. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. mixpostdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^mixpost" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Logs Explorer filter:
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — open the GKE / Kubernetes dashboards and review pod CPU and
   memory utilisation, restart counts, and request metrics. The module can provision
   an **uptime check** (when enabled); review Monitoring → Uptime checks and
   Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Mixpost releases.

- **Pod not Ready / restart loop despite the app serving fine on `:80`:**
  confirm `startup_probe_config` / `health_check_config` are still `type =
  "TCP"` — switching them to HTTP reintroduces the 302-redirect trap (the
  kubelet's HTTP probe follows Mixpost's redirect to `https://<pod-ip>:443`,
  where nothing listens).
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **`db-init` job hangs indefinitely:** confirm `enable_cloudsql_volume = true`
  (required on GKE). Disabling it makes the job's `quitquitquit` shutdown POST
  miss the not-yet-started Auth Proxy sidecar, hanging the job forever.
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<db-init-job-name>
  ```
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`
  and the DB password secret materialised into the namespace via the Secret
  Store CSI driver.
- **Scheduled posts not publishing:** confirm `min_instance_count >= 1` — scaling
  to `0` stops the in-pod scheduler and queue worker.
- **Pending pod / no external IP:** check `kubectl describe pod` events for resource
  or quota issues, and confirm the LoadBalancer Service has an assigned IP
  (`reserve_static_ip = true` keeps it stable across redeploys).
- **Login credentials unknown:** the job `first-account` creates the account
  `mixpost_admin_email` with the generated password (Task 2). It does nothing on a
  site that already has an account, and the secret does not follow a password you
  change in Mixpost.
- **The site does not start and its log says it has no account:** the job
  `first-account` failed. Read its log, then run **Update** again.
- **Image pull errors:** confirm the mirrored image exists in Artifact Registry
  and the node service account can pull it.

See the Configuration Guide's *Configuration Pitfalls & Sensible Defaults*
section for setting-specific gotchas (including the critical rule never to
rotate `APP_KEY` after first boot, and the immutability of
`application_database_name` / `application_database_user`).

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, Cloud SQL database, Secret Manager secrets, GCS buckets, and
Artifact Registry images. Resources owned by **Services_GCP** (the VPC, GKE
cluster, shared Cloud SQL, NFS/Redis host, registry) are managed separately and
are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys the GKE workload, Cloud SQL (MySQL 8.0), secrets, storage bucket, and runs `db-init` via the Auth Proxy sidecar |
| 2 — Access & verify | Manual | Connect to the cluster; TCP probes healthy; sign in as `mixpost_admin_email` with the generated password and change it |
| 3 — Operate | Manual | Inspect workload, scale, update version, confirm always-on scheduling, manage secrets/storage, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and (optional) uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod probe, `db-init`, database, scheduling, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
