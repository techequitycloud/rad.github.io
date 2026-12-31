---
title: "Ghost on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Ghost on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Ghost on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Ghost_GKE)**

## Overview

**Estimated time:** 45–90 minutes

Ghost is a modern open-source publishing platform for blogs, newsletters, and membership sites. This lab takes you through the full operational lifecycle of the **Ghost on GKE Autopilot** module on Google Cloud: deploy it, access and verify it, run it day-to-day, observe it, diagnose common problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**, not on Ghost product features. For the complete list of provisioned services and every configuration input (organised by group), see the [Configuration Guide](https://docs.radmodules.dev/docs/modules/Ghost_GKE) — this lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster and access the running workload.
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Ghost (GKE)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the inputs.
   Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/Ghost_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform deploys the workload into the GKE Autopilot cluster, provisions a
   Cloud SQL (MySQL 8.0) database with its Secret Manager secrets, an NFS
   share for shared content, a dedicated `ghost-content` GCS bucket, builds the
   container image, and runs two one-shot jobs: `db-init` creates the database and its
   user, and `ghost-first-owner` creates Ghost's tables and the owner account before the
   site is public. First deploys take roughly **20–35 minutes** (Cloud SQL creation
   dominates), plus the time for the HTTPS certificate (Task 2).

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep ghost | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the workload is running and find its public address. The site is published through a
   Gateway with a Google-managed certificate on a `<ip-with-dashes>.nip.io` hostname
   (`enable_custom_domain = true`); the Service itself is `ClusterIP`. Session affinity is
   set to `ClientIP` so that admin and membership sessions are pinned to one pod:

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export URL="https://$(echo "$GW_IP" | tr . -).nip.io"   # the dashed form is the one the certificate covers
   echo "$URL"
   ```

   The certificate typically takes 10–60 minutes to become active on a new deployment; until then
   the address can refuse TLS or answer `404`/`502`.

2. Ghost's health path is `/`, which returns HTTP 200 once Ghost has started and
   connected to its database:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"
   ```

3. Open `$URL/ghost` in a browser to reach the Ghost admin area. The `ghost-first-owner` job
   created the owner before the site was public, so no setup page appears. Sign in with
   `admin@example.com` (the `admin_email` setting) and the generated password, stored in the
   secret `secret-<tenant><hash>-ghost-admin-password` (output `admin_password_secret`):

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~ghost-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Change the password and the address under your profile; the secret keeps the first password only.
   No mail server is set by default, so Ghost signs you in with the password alone. Once `SMTP_HOST`
   is set, Ghost mails a code at every sign-in from a browser it does not know, so use an address
   you read.

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployment, pods, and (if enabled) the horizontal
   autoscaler and persistent volumes:

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Scale** — normally this is a configuration change (the module owns the workload spec, so a
   manual `kubectl scale` would be reverted on the next apply) via the min/max instance inputs and
   **Update** on the deployment details page. The `max_instance_count` variable defaults to 1, because Ghost does not
   support several instances; each would run its own scheduler for scheduled posts and
   newsletters. Check the limits in force with `kubectl get hpa -n "$NS"` (minimum 1 and maximum 1
   with the defaults).

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new image builds and new pods replace the old ones. Ghost migrates its database when the new version starts, and an older release does not run on a migrated database, so take a backup first and do not set an older version afterwards.

4. **Manage secrets, storage, and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~ghost"
   kubectl get jobs -n "$NS"          # db-init, ghost-first-owner and any scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~ghost"
   ```

5. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. ghostdemo1a2b3c4d) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^ghost" --limit=1)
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

2. **Monitoring** — open the GKE / Kubernetes dashboards and review pod CPU and memory
   utilisation, restart counts, and request metrics. The module also provisions an
   **uptime check** (when enabled); review Monitoring → Uptime checks and
   Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Ghost releases.

- **Pod not Ready / CrashLoopBackOff:** the startup probe gives Ghost about
  three minutes to start, because it migrates its database after a version change. Ghost also
  refuses to start while the site has no owner (`this site has no owner yet` in the log); then
  look at the `ghost-first-owner` job. Inspect
  events and logs before concluding the pod has failed:
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Database connection errors:** confirm the Cloud SQL (MySQL 8.0) instance is
  `RUNNABLE`, the DB password secret materialised into the namespace, and the
  `db-init` and `ghost-first-owner` jobs completed successfully.
- **Initialisation job failed:** inspect the job and its pod logs:
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **NFS mount / content not shared across pods:** confirm `enable_nfs = true`, the
  NFS server (by default a Compute Engine VM of **Services_GCP**) is running, and the `nfsserver` network tag is present on the
  nodes.
- **Pending pod / no external IP:** check `kubectl describe pod` events for resource
  or quota issues, and confirm the Gateway has an address (`kubectl get gateway -n "$NS"`).
- **Image pull errors:** confirm the image exists in Artifact Registry and the node
  service account can pull it. The `container_image_source` must be `custom` — the
  upstream Ghost image lacks the entrypoint that maps DB credentials.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, Cloud SQL database, Secret Manager secrets, GCS buckets (including the
`ghost-content` bucket), and Artifact Registry images. Resources
owned by **Services_GCP** (the VPC, GKE cluster, shared Cloud SQL instance, NFS server, registry) are
managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys the GKE workload, Cloud SQL (MySQL 8.0), NFS, GCS bucket, secrets, and creates the database and the owner |
| 2 — Access & verify | Manual | Connect to the cluster; health check passes; sign in to the Ghost admin area as the owner |
| 3 — Operate | Manual | Inspect workload, scale, update version, manage secrets/storage/jobs, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, database, init-job, NFS, scheduling, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
