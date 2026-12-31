---
title: "Documenso on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Documenso on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Documenso on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Documenso_GKE)**

## Overview

**Estimated time:** 45–90 minutes

Documenso is an open-source DocuSign alternative — a Next.js + Prisma
application for sending, signing, and managing e-signature documents. This lab
takes you through the full operational lifecycle of the **Documenso on GKE
Autopilot** module on Google Cloud: deploy it, access and verify it, run it
day-to-day, observe it, diagnose common problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**, not
on Documenso product features. For the complete list of provisioned services and
every configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/Documenso_GKE) —
this lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster, access the running workload, and sign in
  as its administrator.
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Documenso (GKE)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the
   inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/Documenso_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform deploys the workload into the GKE Autopilot cluster, provisions a
   Cloud SQL (PostgreSQL 15) database with its Secret Manager secrets
   (`NEXTAUTH_SECRET`, `NEXT_PRIVATE_ENCRYPTION_KEY`,
   `NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY`, the first administrator's password,
   and the database password), a Cloud Storage `data` bucket, an NFS mount, a
   Gateway with a reserved static IP, builds the custom container image, and runs
   two one-shot jobs: `db-init` (creates the database and its user) and
   `documenso-first-admin` (creates the tables and the first administrator).
   Documents are kept in the database; an `uploads` bucket with its own access
   key is created only when you set `enable_s3_storage = true`. First deploys take
   roughly **20–35 minutes** (Cloud SQL creation dominates).

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep documenso | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the workload is running and find its external address. Documenso
   defaults `enable_custom_domain = true`, so a Gateway with a reserved static
   IP is provisioned automatically; if `application_domains` is left empty, a
   `nip.io` hostname based on that IP is used:

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   With the default settings the site is reached through a Gateway with a Google-managed
   certificate. The certificate typically takes 10–60 minutes to become active; until then
   HTTPS does not answer. If you set `application_domains`, use your own domain as `URL`.

2. Confirm the service responds. The Gateway checks the pod on `/api/health`; the
   startup probe is an HTTP `GET /` with a generous ~10-minute budget:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/health"   # expect 200
   ```

3. Open `$URL` in a browser. Sign-up is closed. Sign in as
   the administrator the module made: the address is `admin_email`
   (`admin@example.com` unless you set it) and the password is in the secret
   named by the output `admin_password_secret`:

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~documenso-admin-password" --format="value(name)" | head -1)"
   ```

   A site that already had an account when it was updated keeps its own accounts.

   To let people register themselves, set `registration_open = true` via **Update**.

4. Set `webapp_url` to the stable domain/IP via **Update**. Until it is set
   explicitly, the entrypoint re-derives `NEXTAUTH_URL`/`NEXT_PUBLIC_WEBAPP_URL`
   from the platform-injected `GKE_SERVICE_URL` on every boot.

5. **Signing certificate.** With no certificate supplied, the app self-signs a
   throwaway `.p12` at boot so document signing works end-to-end for testing —
   but the signature is not trusted by PDF readers. For anything beyond this
   lab, supply a real certificate (see Task 3, step 5).

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployment, pods, and storage:

   ```bash
   kubectl get deploy,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on the deployment details page —
   the module owns the workload spec, so scaling is a configuration change, not a
   manual `kubectl scale` (a manual edit would be reverted on the next apply).
   Documenso defaults to `min_instance_count = 0` and `max_instance_count = 3`;
   the autoscaler keeps at least one pod even with a minimum of 0. Session affinity (`ClientIP`) is set by default to
   keep a client routed to the same pod.

3. **Update the application version** by changing the version input in the RAD platform
   and applying it via **Update**; a new image builds (from
   `docker.io/documenso/documenso:${DOCUMENSO_VERSION}`) and the pods
   are recreated: with the default `enable_nfs = true` the old pod stops before the
   new one starts, so expect a short interruption. Prisma migrations run
   automatically, in the `documenso-first-admin` job and on container start —
   there is no separate migrate job to run.

4. **Manage secrets, storage, and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~documenso"
   kubectl get jobs -n "$NS"          # db-init, documenso-first-admin (removed a day after they finish)
   ```

5. **Wire a production signing certificate** (recommended before real use): set
   `secret_environment_variables` to map `NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS`
   (a base64-encoded `.p12`) and `NEXT_PRIVATE_SIGNING_PASSPHRASE` to secrets in
   Secret Manager, then apply via **Update**. Never regenerate
   `NEXT_PRIVATE_ENCRYPTION_KEY` in place afterward — it decrypts data already
   stored in Postgres; rotate only through the secondary-key slot.

6. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --filter="databaseVersion~POSTGRES" --format="value(name)" | head -1)
   # Role and database are tenant-prefixed (e.g. documensodemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^documenso" --limit=1)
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
platform-level diagnostics and do not change with Documenso releases.

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs. The startup
  probe is HTTP `GET /` with a ~10-minute budget (cold start plus first-boot
  Prisma migrations count against it); the liveness probe is HTTP `GET /` with
  a 60s initial delay, so a healthy-but-slow first boot can still look like a
  restart if the budget is exceeded.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret materialised into the namespace, and the `db-init` and
  `documenso-first-admin` jobs completed. `enable_cloudsql_volume` defaults
  `true` on this module (the cloud-sql-proxy sidecar), which the entrypoint's
  connection logic expects — leave it enabled. The entrypoint builds the database
  address at start and logs each step:
  ```bash
  kubectl logs -n "$NS" deploy/<service-name> -c documenso | grep -E 'DATABASE_URL|WEBAPP_URL|Database|certificate'
  ```
- **Initialisation job failed:** inspect the job and its pod logs:
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name> --all-containers
  ```
- **Pending pod / no external address:** check `kubectl describe pod` events for resource
  or quota issues, and confirm the Gateway has an
  address (`kubectl get gateway -n "$NS"`).
- **Image pull errors:** confirm the image exists in Artifact Registry and the node
  service account can pull it.

See the Configuration Guide's *Configuration Pitfalls & Sensible Defaults*
section for setting-specific gotchas (including never rotating `NEXT_PRIVATE_ENCRYPTION_KEY` in place).

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, Cloud SQL database, Secret Manager secrets, GCS buckets, and
Artifact Registry images. Resources owned by **Services_GCP** (the VPC, GKE
cluster, shared Cloud SQL, NFS server, registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys the GKE workload, Cloud SQL (PostgreSQL 15), secrets, a storage bucket, an NFS mount, static IP/Gateway, and runs DB init and the job that creates the administrator |
| 2 — Access & verify | Manual | Connect to the cluster; service responds; sign in as the administrator; note the self-signed cert caveat |
| 3 — Operate | Manual | Inspect workload, scale, update version, manage secrets/storage, wire a production signing cert, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and (optional) uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, database, init-job, scheduling, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
