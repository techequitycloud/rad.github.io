---
title: "Komga on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Komga on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Komga on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Komga_GKE)**

## Overview

**Estimated time:** 45–90 minutes

Komga is a fast, self-hosted comics/manga reading server — a web reading UI, OPDS
feeds, collections, read lists, and full-text search, built on Kotlin/Java (Spring
Boot) with an embedded SQLite database. This lab takes you through the full
operational lifecycle of the **Komga on GKE Autopilot** module on Google Cloud:
deploy it, access and verify it, run it day-to-day, observe it, diagnose common
problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**, not
on Komga product features. For the complete list of provisioned services and every
configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/Komga_GKE) — this
lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster, access the running workload, and sign in as the administrator that the module created.
- Perform day-2 operations — inspect the StatefulSet and PVC, update, and manage storage.
- Observe the workload with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact Registry,
  and shared service accounts this module depends on — Komga itself needs no
  Cloud SQL). You do not need to deploy this yourself first — the platform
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Komga (GKE)**
   from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set
   `project_id`, and review the inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/Komga_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status
   page with real-time logs.

2. The platform deploys Komga as a **StatefulSet** (auto-selected because
   `stateful_pvc_enabled = true`) into the GKE Autopilot cluster with a per-pod
   block PVC mounted at `/config`, builds a thin image on top of
   the official `gotson/komga` image with Cloud Build, and
   exposes it through the Gateway API with a reserved static IP. There is **no
   database to provision and no init job to wait on** — Komga manages its own
   embedded SQLite database. First deploys typically finish in **8–12 minutes**,
   plus the image build.

3. Connect to the cluster and discover the namespace with a name-agnostic filter:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep komga | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get statefulset,pvc,pods,svc -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the pod is running and find the external address:

   ```bash
   kubectl get pods,svc,gateway,httproute -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" \
     -o jsonpath='{.items[0].status.addresses[0].value}' 2>/dev/null)
   export SERVICE_URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "Service URL: $SERVICE_URL"
   ```

2. Confirm the service is healthy. Komga exposes a public, unauthenticated Spring
   Boot Actuator health endpoint that returns `200 {"status":"UP"}` once the
   server is serving:

   ```bash
   kubectl port-forward -n "$NS" svc/<service-name> 25600:25600 &
   curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:25600/actuator/health   # expect 200
   ```

   Or, once the Gateway has an address, hit it directly:
   `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/actuator/health"`.

   Note: the versioned `/api/v1/actuator/health` path is a **different, auth-gated**
   endpoint and returns `401` — this is expected and not a fault.

3. Open the service URL in a browser. The module already created the
   administrator, so nobody else can claim the site. Read the password (the
   secret's name is also the deployment output `admin_password_secret`), sign in
   with the email from `admin_email` (default `admin@example.com`), and change
   the password in Komga:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~komga AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

4. This module only persists Komga's **state** directory (`/config` — settings,
   the embedded SQLite database, search index, thumbnail cache) on the PVC. It
   does not provision the actual library content. To read anything, add your own
   `gcs_volumes` (or enable NFS) pointing at your comics/manga files, then log
   in and add that path as a **library** inside the Komga UI and trigger a scan.

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload and its storage:**

   ```bash
   kubectl get statefulset,pvc,pods -n "$NS"
   kubectl describe statefulset -n "$NS"
   kubectl describe pvc -n "$NS"
   gcloud compute disks list --project="$PROJECT" --filter="name~komga"
   ```

2. **Do not scale beyond one replica.** `min_instance_count` and
   `max_instance_count` both default to `1`. Komga has no clustering or
   shared-storage coordination — running more than one replica against the
   same PVC is unsafe and risks corrupting the SQLite library index.

3. **Storage is a real block PVC by default** — `stateful_pvc_enabled = true`,
   `stateful_pvc_size = "20Gi"`, storage class `standard-rwo` (SSD-backed,
   drawing the project's `SSD_TOTAL_GB` quota). This is deliberate: gcsfuse's
   lack of real file locking corrupts SQLite WAL files, so GKE's block PVC is
   the safer default compared with
   [Komga_CloudRun](https://docs.radmodules.dev/docs/modules/Komga_CloudRun),
   which has no block-PVC option and must use GCS Fuse. If SSD quota is tight,
   consider `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) — Komga's I/O
   needs don't require SSD IOPS.

4. **Update the application version** by changing the `application_version`
   input in the RAD platform and applying it via **Update** — Cloud Build
   rebuilds the image on the corresponding `gotson/komga` tag and the pod is
   replaced.

5. **Inspect the (normally unmounted) storage bucket:**

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~komga"
   ```

   `Komga_Common` always creates a `storage` bucket, but with the default
   block-PVC layout it exists and is **not mounted** — it is only mounted at
   `/config` via GCS Fuse if you set `stateful_pvc_enabled = false`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" statefulset/<service-name> --tail=50
   ```

   Logs Explorer filter:
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — open the GKE / Kubernetes dashboards and review pod CPU and
   memory utilisation (watch memory closely during large library scans — the
   Lucene index and thumbnail cache are held in the JVM heap), restart counts, and
   PVC disk usage. An optional **uptime check** against `/actuator/health` can be
   enabled (`uptime_check_config`, disabled by default for this module); if
   enabled, review Monitoring → Uptime checks and Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Komga releases.

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs. The startup
  probe targets `/actuator/health` with a generous failure budget (10 attempts).
  Confirm the probe was not accidentally pointed at the auth-gated
  `/api/v1/actuator/health` (always 401, regardless of app health).
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **PVC stuck `Pending`:** check for `SSD_TOTAL_GB` quota exhaustion (a common
  issue on quota-constrained projects — Komga's default `standard-rwo` class
  is SSD-backed); switch to `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) if
  needed.
- **Library/data missing after a redeploy:** confirm the PVC (not the unmounted
  `storage` bucket) was preserved — the PVC is the entirety of Komga's durable
  state under the default layout, and it survives pod restarts but not PVC
  deletion.
- **Pending pod / no external IP:** check `kubectl describe pod` events for
  resource or quota issues, and confirm the Gateway/HTTPRoute has an assigned
  address.
- **Slow or failing library scans:** check for OOM in the logs; raise
  `memory_limit` (and optionally `jvm_heap_max`) for very large libraries.
- **Image pull errors:** confirm the image exists in Artifact Registry (Cloud
  Build builds it there, on top of `gotson/komga`) and the node service
  account can pull it.

See the Configuration Guide's *Configuration Pitfalls* section for
setting-specific gotchas (including why `max_instance_count` must stay at `1`
and why `enable_redis` is forced off for this module).

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, the block PVC holding Komga's entire state (SQLite database,
search index, settings), and the unmounted Cloud Storage bucket. Resources owned
by **Services_GCP** (the VPC, GKE cluster, Artifact Registry) are managed
separately and are not removed here. Because the PVC **is** the library index
and reading progress, make sure you have a backup or export you care about
before deleting.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys a StatefulSet with a block PVC mounted at `/config`; no database, no init job |
| 2 — Access & verify | Manual | Connect to the cluster; health check passes; sign in with the password from Secret Manager, then add a library |
| 3 — Operate | Manual | Inspect the StatefulSet/PVC, keep replicas at 1, update version, manage storage class |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and optional uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, PVC/quota, memory, scheduling, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources, including the PVC holding Komga's entire state |
