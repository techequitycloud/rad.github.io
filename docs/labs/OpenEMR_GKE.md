---
title: "OpenEMR on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy OpenEMR on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# OpenEMR on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/OpenEMR_GKE)**

## Overview

**Estimated time:** 45–90 minutes

OpenEMR is the world's most widely adopted open-source Electronic Health Records (EHR)
and practice management system, used by healthcare providers across 100+ countries. This
lab takes you through the full operational lifecycle of the **OpenEMR on GKE Autopilot**
module on Google Cloud: deploy it, access and verify it, run it day-to-day, observe it,
diagnose common problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**, not on
OpenEMR product features. For the complete list of provisioned services and every
configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/OpenEMR_GKE) — this lab
deliberately does not duplicate that detail so it stays accurate over time.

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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **OpenEMR (GKE)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the inputs.
   Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/OpenEMR_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform deploys the workload into the GKE Autopilot cluster, provisions a
   Cloud SQL (MySQL 8.0) database with its Secret Manager secrets, a folder on the shared
   disk (NFS) for the `sites/` directory, Redis for PHP session storage, builds the
   container image, and runs three one-shot initialisation jobs in sequence: `nfs-init`
   (NFS directory setup), `db-init` (MySQL user and database creation), and
   `openemr-install` (installs the schema and creates the administrator `admin`). **First deploys
   take roughly 20–40 minutes** (Cloud SQL creation and OpenEMR schema installation
   both contribute).

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep openemr | head -1 | cut -d/ -f2)
   PREFIX="${NS#openemr}"     # tenant prefix: tenant_id and an 8-character hash
   echo "Cluster: $CLUSTER   Namespace: $NS   Prefix: $PREFIX"
   kubectl get all -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the workload is running and find its address. By default (`enable_custom_domain = true`)
   OpenEMR is behind a Gateway with its own IP address, a `nip.io` host name and a Google-managed
   certificate:

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://${IP//./-}.nip.io"
   echo "OpenEMR: $URL"
   ```

   The certificate typically takes 10–60 minutes on a new site.

   Each OpenEMR pod has two containers (the application and the Cloud SQL Auth Proxy
   sidecar), so `READY` shows `2/2` when fully running.

2. Confirm the service is healthy. OpenEMR's liveness probe checks the login page, so
   HTTP 200 on this path means Apache, PHP-FPM, and the database connection are all
   operational:

   ```bash
   curl -s -o /dev/null -w "%{http_code}" \
     "${URL}/interface/login/login.php"
   # expect: 200
   ```

   Allow up to **20 minutes** after the first deploy for the `openemr-install` job and
   schema installer to complete before this check passes.

3. **Sign in.** The `openemr-install` job already created the administrator, so there is no setup
   page. The user name is `admin`; the generated password is in the secret
   `secret-<PREFIX>-openemr-admin-password` (output `admin_password_secret_id`):

   ```bash
   gcloud secrets versions access latest --secret="secret-${PREFIX}-openemr-admin-password" --project="$PROJECT"; echo
   ```

   Open `$URL/interface/login/login.php`, sign in and change the password. The secret keeps the first
   password; a change inside OpenEMR does not update it.

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployment, pods, and (if enabled) the horizontal
   autoscaler and persistent volumes:

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on the deployment details page —
   the module owns the workload spec, so scaling is a configuration change, not a
   manual `kubectl scale` (a manual edit would be reverted on the next apply). Note
   that increasing replicas above 1 requires Redis session sharing to be operational;
   `session_affinity = ClientIP` also pins browsers to one pod.

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new image builds, the `openemr-install` job upgrades the database, and new pods replace the old ones. An older release than the installed one is refused, and moving from OpenEMR 7 to 8 needs `allow_openemr_8_upgrade = true` and a backup first.

4. **Manage secrets, storage, and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~openemr"
   kubectl get jobs -n "$NS"          # …-nfs-init, …-db-init, …-openemr-install
   ```

   The database password is always injected as `MYSQL_PASS` — the generic
   `db_password_env_var_name` module input is a Foundation-mirrored field this
   module does not forward, so setting it has no effect. Likewise, several other
   inputs (`container_port`, `database_type`,
   `application_database_name`/`application_database_user`, `db_name`/`db_user`) change nothing:
   the database and its user are named after the deployment. See the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/OpenEMR_GKE) for
   the full list.

5. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. openemrdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^openemr" --limit=1)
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
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" \
     -c openemr --tail=50
   ```

   To inspect the Cloud SQL Auth Proxy sidecar separately:

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" \
     -c cloud-sql-proxy --tail=20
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
platform-level diagnostics and do not change with OpenEMR releases.

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs. Note that the startup
  probe is **TCP** on port 80; a failure here means the port is not open yet — the
  `openemr-install` job or schema installer may still be running.
  ```bash
  kubectl describe pod -n "$NS" <pod>        # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> -c openemr --previous   # logs from the crashed container
  ```
- **Pod looks permanently hung during first boot, but isn't crashing:** before
  assuming the app is broken, distinguish a genuinely stalled boot from an
  impractically slow one. Confirmed on OpenEMR: its first-boot permission-hardening
  pass runs a recursive `find`/`chmod` sweep over `vendor/`/`node_modules/` (tens of
  thousands of files), which can look identical to a hang from logs alone. Because GKE
  gives you a live shell — unlike Cloud Run — you can check the pod's actual process
  state directly:
  ```bash
  kubectl exec -n "$NS" <pod> -- ps aux
  ```
  If the sweep (or another setup step) still shows as a running process, the boot is
  just slow, not stalled — let it continue. If no such process is running and the pod
  is not making progress, treat it as a genuine hang and investigate logs/events instead.
- **Initialisation jobs failed:** inspect each job and its pod logs:
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" "job/$NS-nfs-init"
  kubectl logs -n "$NS" "job/$NS-db-init"
  kubectl logs -n "$NS" "job/$NS-openemr-install"
  ```
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret materialised into the namespace, and all three init jobs completed.
- **Pod stops with `[setup] STOPPED, nothing was changed`:** OpenEMR found data in the database or on
  the shared disk, but no installed site. It never installs over existing data; the message says what
  to restore.
- **Pending pod / no address:** check `kubectl describe pod` events for resource
  or quota issues, and `kubectl describe gateway -n "$NS"` for the address and the certificate.
- **Image pull errors:** confirm the image exists in Artifact Registry and the node
  service account can pull it.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload and
namespace, Cloud SQL database, Secret Manager secrets, GCS
buckets, and Artifact Registry images. Resources owned by **Services_GCP** (the VPC,
GKE cluster, shared Cloud SQL, shared disk, registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys the GKE workload, Cloud SQL MySQL, NFS, Redis, secrets, and runs nfs-init, db-init, and openemr-install jobs |
| 2 — Access & verify | Manual | Connect to the cluster; login page returns HTTP 200; sign in with admin credentials from Secret Manager |
| 3 — Operate | Manual | Inspect workload, scale, update version, manage secrets/storage, DB access |
| 4 — Observe | Manual | Query Cloud Logging (app + Auth Proxy containers); review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, TCP startup probe, database, three-stage init-job sequence, scheduling, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
