---
title: "Zitadel on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Zitadel on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Zitadel on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Zitadel_GKE)**

## Overview

**Estimated time:** 45–90 minutes

Zitadel is an open-source, cloud-native identity and access management (IAM) platform
providing OpenID Connect, OAuth 2.0, SAML, and user/organization management. This lab
takes you through the full operational lifecycle of the **Zitadel on GKE Autopilot**
module on Google Cloud: deploy it, access and verify it, run it day-to-day, observe it,
diagnose common problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**, not on
Zitadel's own IAM configuration (organizations, projects, OIDC/SAML applications). For
the complete list of provisioned services and every configuration input (organised by
group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/Zitadel_GKE) — this lab
deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster, access the running workload, and sign in with the seeded
  admin account.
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Zitadel (GKE)** from the
   **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the
   inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/Zitadel_GKE) documents
   every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time
   logs.

2. The platform deploys the workload into the GKE Autopilot cluster, provisions a Cloud
   SQL for PostgreSQL 15 database with its Secret Manager secrets (`ZITADEL_MASTERKEY`
   and the initial admin password, plus the database password), a Cloud Storage bucket,
   builds the container image, and runs a one-shot database-initialisation job
   (`db-init`) that creates the application database and role via a Cloud SQL Auth Proxy
   sidecar — Zitadel then creates its own schema on first boot via
   `zitadel start-from-init`. First deploys take roughly **20–35 minutes** (Cloud SQL
   creation dominates), and the first boot itself can take an additional **7–8 minutes**
   for schema setup and migrations before the health probe passes.

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep zitadel | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the workload is running and find its address (a static IP is
   reserved by default so the address survives redeploys):

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   A new certificate can take up to an hour. Until then `https` does not answer; use
   `kubectl port-forward` to the Service if you do not want to wait.

2. Confirm the service is healthy. Zitadel exposes an unauthenticated health endpoint:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' "$URL/debug/healthz"   # expect 200
   ```

3. Retrieve the seeded initial admin password from Secret Manager:

   ```bash
   gcloud secrets versions access latest \
     --secret="secret-<resource_prefix>-zitadel-admin-password" --project="$PROJECT"
   ```

   (Find the exact secret name with `gcloud secrets list --project="$PROJECT"
   --filter="name~zitadel"` if you don't already know the resource prefix.)

4. Open `$URL` in a browser and sign in to the Console with username
   `zitadel-admin@zitadel.<external domain>` (the short name `zitadel-admin` alone may be answered with "User could
   not be found") and the password from the previous step. Zitadel seeds this account
   with `PASSWORDCHANGEREQUIRED = false`, so you can sign in immediately. Once signed in,
   create a real administrator, then disable or restrict the seeded `zitadel-admin`
   account and configure your organizations, projects, and OIDC/SAML applications.

5. **Check the external domain.** Zitadel builds its login and token addresses from
   `ZITADEL_EXTERNALDOMAIN`. The start script takes it from the address of the site, so there is
   nothing to set by hand. The pod's log shows the value, which has to match the host in `$URL`:

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" \
     --all-containers | grep EXTERNALDOMAIN
   ```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployment, pods, and disruption budget:

   ```bash
   kubectl get deploy,pods,pdb -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on the
   deployment details page — the module owns the workload spec, so scaling is a
   configuration change, not a manual `kubectl scale` (a manual edit would be reverted on
   the next apply). GKE keeps a minimum of 1 replica (no scale-to-zero); it is safe to
   raise `max_instance_count` since all state lives in PostgreSQL. Session affinity
   (`ClientIP`) is set by default so Console UI sessions stick to a single pod.

3. **Update the application version** by changing the version input in the RAD platform
   and applying it via **Update**; a new image builds and a rolling update replaces the
   pods. Zitadel applies its own schema migrations idempotently on start — there is no
   separate migrate step to run.

4. **Manage secrets and storage:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~zitadel"
   kubectl get jobs -n "$NS"          # db-init job
   ```

   Do not rotate `ZITADEL_MASTERKEY` after first boot — it encrypts all data at rest, and
   rotating it makes previously-encrypted data (client secrets, key material)
   permanently unreadable. Secrets are delivered to the pod via the Secret Store CSI
   driver.

5. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. zitadeldemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^zitadel" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer. The `[cloud-entrypoint]` log lines
   show the resolved DB SSL mode and external domain — useful when diagnosing login
   failures:

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" \
     -c zitadel --tail=50
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" \
     -c zitadel | grep cloud-entrypoint
   ```

   Logs Explorer filter:
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — open the GKE / Kubernetes dashboards and review pod CPU and memory
   utilisation, restart counts, and request metrics. The module can provision an
   **uptime check** (when enabled); review Monitoring → Uptime checks and Alerting →
   Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Zitadel releases.

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs. The startup and
  liveness probes target `/debug/healthz` and allow roughly **7–8 minutes** on first
  boot for schema setup and migrations.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> -c zitadel --previous       # logs from the crashed container
  ```
- **Login / token exchange fails after deploy:** the OIDC issuer and Console redirects
  are built from `ZITADEL_EXTERNALDOMAIN`. The start script takes it from the
  address of the site. Compare it with the address in your browser:
  `grep cloud-entrypoint` in the logs shows it (see Task 2).
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the DB
  password secret materialised into the namespace, and the init job completed.
- **Initialisation job failed:** inspect the job and its pod logs. Note this job only
  creates the database/role — it does not create Zitadel's own schema (that happens
  in-container on start):
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Pending pod / no address:** check `kubectl describe pod` events for resource or
  quota issues, and confirm the Gateway has an address
  (`kubectl get gateway -n "$NS"`).
- **Image pull errors:** confirm the image exists in Artifact Registry and the node
  service account can pull it.

See the Configuration Guide's *Configuration Pitfalls & Sensible Defaults* section for
setting-specific gotchas (including the critical rule never to rotate
`ZITADEL_MASTERKEY` after first boot, and the mandatory PostgreSQL requirement).

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, Cloud SQL database, Secret Manager secrets, GCS buckets, and
Artifact Registry images. Resources owned by **Services_GCP** (the VPC, GKE
cluster, shared Cloud SQL, registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys the GKE workload, Cloud SQL (PostgreSQL 15), secrets, storage bucket, and runs DB init |
| 2 — Access & verify | Manual | Connect to the cluster; health check passes; sign in with the seeded `zitadel-admin` account; set `ZITADEL_EXTERNALDOMAIN` for external access |
| 3 — Operate | Manual | Inspect workload, scale, update version, manage secrets/storage, DB access |
| 4 — Observe | Manual | Query Cloud Logging (including `[cloud-entrypoint]` lines); review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, external-domain, database, init-job, scheduling, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
