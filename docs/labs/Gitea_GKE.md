---
title: "Gitea on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Gitea on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Gitea on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Gitea_GKE)**

## Overview

**Estimated time:** 45–90 minutes

Gitea is a lightweight, self-hosted Git service and software forge — repository hosting, issues, pull requests, code review, and a package registry from a single Go binary. This lab takes you through the full operational lifecycle of the **Gitea on GKE Autopilot** module on Google Cloud: deploy it, access and verify it, run it day-to-day, observe it, diagnose common problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**, not on Gitea product features. For the complete list of provisioned services and every configuration input (organised by group), see the [Configuration Guide](https://docs.radmodules.dev/docs/modules/Gitea_GKE) — this lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster and access the running workload.
- Access the forge, sign in as administrator, and verify health.
- Perform day-2 operations — inspect, scale, update, and manage secrets and NFS-backed storage.
- Observe the workload with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL, Cloud
  Filestore (NFS), Artifact Registry, and shared service accounts this module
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Gitea (GKE)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the
   inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/Gitea_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform deploys the workload into the GKE Autopilot cluster, provisions a
   Cloud SQL (PostgreSQL 15) database with its Secret Manager secrets (auto-generated
   `SECRET_KEY` and `INTERNAL_TOKEN`, plus the database password), a shared network folder (NFS) mounted at `/mnt/nfs` for repositories, Git LFS objects, and
   attachments (no GCS buckets are created for this module), builds the thin custom
   image over `gitea/gitea` via Cloud Build, and runs a one-shot, PostgreSQL-only
   database-initialisation job. First deploys take roughly **20–35 minutes** (Cloud
   SQL and Filestore creation dominate).

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep gitea | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the workload is running and find its address:

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   A new certificate can take up to an hour. Until then `https` does not answer; use
   `kubectl port-forward` to the Service if you do not want to wait.

2. Confirm the service is healthy. Both the startup and liveness probes target
   `GET /api/healthz`, which Gitea serves unauthenticated with HTTP 200 once it has
   finished booting:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/healthz"
   ```

3. Open `$URL` in a browser. The first-run web installer is skipped
   (`INSTALL_LOCK=true`: the settings are environment variables). Sign in as `siteadmin` with the generated password:

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~gitea.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Change the password in the user settings. Registration is closed, so strangers cannot create an
   account; you add people under **Site Administration → Accounts**. To let everybody register, set
   `registration = "open"`.

4. Leave `public_url` empty to use the address of the site; Gitea then prints correct clone
   URLs. With your own domain, set `public_domain` and `public_url` to it.

5. Create a test repository in the UI and clone it over **HTTPS** — only the HTTP
   port is wired into the Kubernetes Service; the image's own `sshd` is not exposed,
   so SSH clone URLs are not reachable:

   ```bash
   git clone "$URL/<your-user>/<test-repo>.git"
   ```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployment, pods, and persistent volume claims:

   ```bash
   kubectl get deploy,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on the
   deployment details page — the module owns the workload spec, so scaling is a
   configuration change, not a manual `kubectl scale` (a manual edit would be
   reverted on the next apply). Defaults are min `0` / max `3`. Because repository
   data lives on shared NFS rather than per-pod storage, running more than one
   replica is generally safe for stateless HTTP requests, but Git's own locking and
   any in-flight background jobs are not explicitly coordinated across replicas by
   this module — keep `max_instance_count` conservative unless verified. Session
   affinity (`ClientIP`) is set by default to keep a client routed to the same pod.

3. **Update the application version** by changing `application_version` in the RAD
   platform and applying it via **Update**; Cloud Build rebuilds the image and a new
   rollout replaces the pods. **Expect a brief outage during the rollout, not a
   hang:** because this app is NFS-backed, the Deployment's rollout strategy is
   `Recreate` rather than the default `RollingUpdate` — the foundation deliberately
   terminates the existing pod before starting the replacement rather than running
   both against the same NFS volume and Cloud SQL database simultaneously (a
   surge pod under `RollingUpdate` would never become Ready, wedging the rollout
   indefinitely). A short gap in availability during an update is therefore expected,
   safe behaviour — watch it complete with:

   ```bash
   kubectl rollout status deploy/<service-name> -n "$NS"
   ```

4. **Manage secrets, storage, and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~gitea"
   kubectl get jobs -n "$NS"          # db-init and any scheduled backup jobs
   gcloud filestore instances list --project="$PROJECT"
   kubectl exec -n "$NS" deploy/<service-name> -- df -h /mnt/nfs
   ```

5. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. giteademo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^gitea" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^gitea" --limit=1)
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
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Logs Explorer filter:
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — open the GKE / Kubernetes dashboards and review pod CPU and
   memory utilisation, restart counts, and request metrics, plus the Cloud SQL and
   Filestore dashboards for the database and NFS share. The module can provision an
   **uptime check** (when enabled); review Monitoring → Uptime checks and
   Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Gitea releases.

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs. The startup and
  liveness probes both target `/api/healthz`; a connection failure to PostgreSQL
  will keep the pod from becoming Ready.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **`lookup $(DB_HOST): no such host` or unresolved database vars in logs:** the
  stock upstream image was deployed instead of the custom build. `container_image_source`
  must be `custom` — the platform entrypoint that composes `GITEA__database__*`
  from the injected `DB_HOST`/`DB_IP` only exists in the custom build.
- **Database connection errors:** confirm the Cloud SQL (PostgreSQL 15) instance is
  `RUNNABLE`, the DB password secret materialised into the namespace, and the
  `db-init` job completed. `database_type` must stay on a Postgres value — the
  bundled `db-init.sh` is hard-coded to `psql`, so a MySQL value passes validation
  but leaves the database uninitialized.
- **Initialisation job failed:** inspect the job and its pod logs:
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<db-init-job-name>
  ```
- **Update/rollout appears stuck:** confirm the rollout strategy is `Recreate` (expected for this NFS-backed app) and that the previous pod actually terminated before assuming a real hang:
  ```bash
  kubectl get deploy -n "$NS" -o jsonpath='{.spec.strategy.type}'
  kubectl get pods -n "$NS" -w
  ```
  A genuine hang (pod stuck `Terminating` past its grace period, or the new pod
  stuck `Pending`/`Init`) points at a different cause — check NFS mount health and
  node scheduling, not the update mechanism itself.
- **Broken clone URLs / redirects to `localhost`:** an empty `public_url` means the
  address of the site. If you use your own domain, set `public_domain` and `public_url` to it via
  **Update**.
- **SSH clone fails:** expected — only the HTTP port is wired into the Kubernetes
  Service. Use HTTPS remotes with a Gitea access token.
- **NFS mount / repositories missing:** verify `enable_nfs = true`, that the
  Filestore instance is available, and that the pod's PVC is `Bound`:
  ```bash
  kubectl get pvc -n "$NS"
  kubectl exec -n "$NS" deploy/<service-name> -- df -h /mnt/nfs
  ```
- **Pending pod / no address:** check `kubectl describe pod` events for resource
  or quota issues, and confirm the Gateway has an address
  (`kubectl get gateway -n "$NS"`).
- **Image pull errors:** confirm the image exists in Artifact Registry and the node
  service account can pull it.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas (including the critical rule never to change `SECRET_KEY` or
`INTERNAL_TOKEN` after first boot).

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, Cloud SQL database, Secret Manager secrets, and the Filestore
(NFS)-held repository data. Resources owned by **Services_GCP** (the VPC, GKE
cluster, shared Cloud SQL, registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys the GKE workload, Cloud SQL (PostgreSQL 15), NFS (Filestore), secrets, builds the image, and runs DB init |
| 2 — Access & verify | Manual | Connect to the cluster; health check passes; signed in as administrator |
| 3 — Operate | Manual | Inspect workload, scale, update version (Recreate rollout — brief downtime, not a hang), manage secrets/NFS, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, database, init-job, rollout, clone-URL, NFS, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
