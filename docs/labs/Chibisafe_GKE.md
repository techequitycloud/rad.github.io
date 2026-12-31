---
title: "Chibisafe on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Chibisafe on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Chibisafe on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Chibisafe_GKE)**

## Overview

**Estimated time:** 45–90 minutes

Chibisafe is a self-hosted file and image uploader with drag-and-drop uploads,
albums, and a public API. This module deploys the **full Chibisafe stack** —
the chibisafe-server backend, the Next.js web UI and a Caddy reverse proxy,
combined in one custom-built image and listening on port 8000 — as a single
workload on **GKE Autopilot**, by
default a StatefulSet backed by a 20Gi block PersistentVolumeClaim mounted at
`/data` — a better fit than GCS Fuse for a single-writer SQLite application.
This lab takes you through the full operational lifecycle of the **Chibisafe
on GKE Autopilot** module: deploy it, access and verify it, run it day-to-day,
observe it, diagnose common problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**,
not on Chibisafe product features. For the complete list of provisioned
services and every configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/Chibisafe_GKE) —
this lab deliberately does not duplicate that detail so it stays accurate over
time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster and access the Chibisafe web UI.
- Understand why the health probes target `/api/health` instead of `/`, and
  which probe variables actually control the deployed pod.
- Perform day-2 operations — inspect the StatefulSet, manage the optional
  admin secret, and understand the storage/scaling constraints.
- Observe the workload with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact Registry,
  and shared service accounts this module depends on). You do not need to deploy
  this yourself first — the platform automatically detects whether it already
  exists in the target project and provisions it before this module if not (see
  Task 1).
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

1. In the RAD platform, open **Solutions → Solution Catalog → RAD modules**, then open **Chibisafe (GKE)** from the **Platform Modules** list, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review
   the inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/Chibisafe_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment
   status page with real-time logs.

2. The platform builds and pushes the custom chibisafe-server image (pinned to
   `v6.7.0` unless you set a specific version), and deploys it into the GKE
   Autopilot cluster. Because `stateful_pvc_enabled = true` by default, the
   workload type auto-resolves to a **StatefulSet** with a 20Gi
   `standard-rwo` block PVC mounted at `/data`. A `storage` Cloud Storage
   bucket is always provisioned too, but is left **unmounted** while the PVC
   default is active (it only mounts at `/data` if you disable the PVC). An
   admin-password secret is also created in Secret Manager (`enable_api_key =
   true`, the default) and delivered as a native Kubernetes Secret. `enable_custom_domain
   = true` by default, so a Kubernetes Gateway is provisioned even before you
   set a domain. No Cloud SQL instance is created — `database_type` is fixed
   to `NONE`. First deploys typically take **10–20 minutes** (the custom image
   build dominates; there is no Cloud SQL instance to provision).

3. Connect to the cluster and discover the namespace with name-agnostic
   filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep chibisafe | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the workload is running. Note this is a **StatefulSet**, not a
   Deployment:

   ```bash
   kubectl get pods,svc,statefulset,pvc -n "$NS"
   ```

2. **Health probe path — fixed, but know the layout.** `Chibisafe_GKE`'s
   `startup_probe`/`liveness_probe` variables (Group 10) default to
   **`/api/health`**, matching the CloudRun variant: it passes through the
   in-container Caddy proxy to the backend and returns a literal 200
   `{"status":"yes"}`, whereas `/` is served by the web UI and does not
   exercise the backend. A fresh deploy on a current module
   version should reach `Ready` without any override. Two things to know:
   - This *was* a latent bug — an earlier version of `Chibisafe_GKE` left
     `startup_probe`/`liveness_probe` at the inherited `/` default and, when
     the image shipped the backend alone (no route at `/`), pods sat in a
     perpetual not-Ready / crash-restart loop. It has since been
     fixed at the variable-default level; you should not need a workaround.
   - `health_check_config`/`startup_probe_config` (also in Group 10) still
     default to `/` and always will — they are declared for foundation
     mirroring only and are **never forwarded** to `App_GKE`. Overriding them
     has **no effect** on the deployed probe; the variables that actually
     matter are `startup_probe`/`liveness_probe`.

   If you still see the symptom below on a fresh deploy, treat it as a real
   regression rather than the historical known issue — check the pod's actual
   `startup_probe`/`liveness_probe` values with `kubectl describe`:

   ```bash
   kubectl describe pod -n "$NS" <pod-name>
   # Events will show: Readiness probe failed / Liveness probe failed:
   # HTTP probe failed with statuscode: <non-200>
   # -> compare against the pod spec's actual probe path:
   kubectl get pod -n "$NS" <pod-name> -o jsonpath='{.spec.containers[0].livenessProbe.httpGet.path}'
   ```

3. Once the pod is `Ready`, find the site's address. By default
   (`enable_custom_domain = true`) a Gateway publishes it; without your own
   `application_domains` the address is `https://<ip-with-dashes>.nip.io`:

   ```bash
   kubectl get svc,gateway,httproute -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   A new certificate can take up to an hour. Until then `https` does not answer; use
   `kubectl port-forward` to the Service if you do not want to wait.

4. Verify the health endpoint (port 8000 is Caddy, which proxies `/api/*` to
   the backend) and the web UI, from within the cluster or once externally
   reachable:

   ```bash
   kubectl exec -n "$NS" <pod-name> -- wget -qO- http://localhost:8000/api/health
   # or, once externally reachable:
   curl -s "$URL/api/health"   # expect HTTP 200, {"status":"yes"}
   curl -s -o /dev/null -w '%{http_code}\n' "$URL/"   # expect 200 — the Chibisafe web UI
   ```

5. Open the workload's address in a browser — the Chibisafe web UI loads
   (dashboard, login, uploads, albums). The REST API lives under `/api` (the
   module's `api_url` output) and uploaded files are served by name. The owner
   account is `admin`. Its password is generated (`enable_api_key = true`, the
   default). The deployment's **Outputs** show `chibisafe_api_key_secret_id`, the
   name of the Secret Manager secret that holds it:

   ```bash
   gcloud secrets versions access latest --secret=<chibisafe_api_key_secret_id> --project="$PROJECT"
   ```

   Sign in as `admin` with that password. You can then change it in the dashboard.

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — StatefulSet, pods, and PVC:

   ```bash
   kubectl get statefulset,pods,pvc -n "$NS"
   kubectl describe statefulset -n "$NS"
   ```

2. **Do not scale beyond one replica.** `min_instance_count = max_instance_count
   = 1` by default and this is a hard requirement: Chibisafe is a
   single-writer SQLite application, and even though each StatefulSet replica
   gets its own PVC, scaling risks split writers and inconsistent state.

3. **Update the application version** by changing the `application_version`
   input in the RAD platform and applying it via **Update**; the image is
   rebuilt with the pinned `CHIBISAFE_VERSION` build arg and the StatefulSet
   pod is replaced.

4. **Manage the optional admin secret and inspect stored state** — SQLite,
   uploads, and logs live directly on the pod's PVC (there is no database
   client to connect with):

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~chibisafe"
   kubectl exec -n "$NS" <pod-name> -- ls -la /data/database /data/uploads /data/logs
   kubectl exec -n "$NS" <pod-name> -- df -h /data
   ```

5. **Note the unmounted storage bucket.** A `storage` Cloud Storage bucket is
   always provisioned alongside the PVC, but stays unmounted while
   `stateful_pvc_enabled = true` (the default) — this is expected, not an
   error:

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~chibisafe"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer (note the StatefulSet
   naming, unlike a Deployment):

   ```bash
   kubectl logs -n "$NS" statefulset/"$(kubectl get statefulset -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Logs Explorer filter:
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — open the GKE / Kubernetes dashboards and review pod CPU
   and memory utilisation, restart counts (watch for the health-probe issue
   above manifesting as repeated restarts), and PVC disk usage. Keep an eye on
   the regional `SSD_TOTAL_GB` quota if you are running other stateful modules
   alongside Chibisafe — `standard-rwo` is SSD-backed by default. An uptime
   check is available but **disabled by default**
   (`uptime_check_config.enabled = false`).

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Chibisafe releases.

- **Pod stuck not-Ready / crash-restart loop:** `startup_probe`/`liveness_probe`
  default to `/api/health` (see Task 2), so this should not occur on a fresh
  deploy. If `kubectl describe pod` shows probe failures against path `/`,
  something has overridden `startup_probe`/`liveness_probe` — revert them to
  `/api/health`, which exercises the proxy and backend. Check `environment_variables`/probe overrides in your deployment
  config; do **not** bother overriding `health_check_config`/
  `startup_probe_config`, they are inert and never reach the pod spec.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows probe failures
  kubectl logs -n "$NS" <pod> --previous       # confirm the process actually started
  kubectl get pod -n "$NS" <pod> -o jsonpath='{.spec.containers[0].livenessProbe.httpGet.path}'
  ```
- **PVC stuck `Pending` / `Quota 'SSD_TOTAL_GB' exceeded`:** the default
  `standard-rwo` StorageClass is SSD-backed and draws a tight regional quota.
  Override `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) — Chibisafe's
  SQLite/media write pattern does not need SSD IOPS. Reclaiming quota requires
  deleting the PVC/namespace; scaling to zero does not release it.
- **Gateway / managed certificate never attaches:** confirm
  `application_domains` is populated — `enable_custom_domain = true` is on by
  default but the Gateway has no hostname to bind a certificate to until you
  set one.
- **Data appears to reset after a redeploy:** confirm `stateful_pvc_enabled`
  is still `true` and `stateful_pvc_mount_path` is still `/data` — the
  entrypoint's relocation symlinks are hard-coded to that path.
- **Image pull errors:** confirm the image exists in Artifact Registry and the
  node service account can pull it.

See the Configuration Guide's *Configuration Pitfalls* section for
setting-specific gotchas (including the health-probe variable layout above,
the SSD quota trade-off, and the inert `enable_redis` / `container_port`
variables).

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the StatefulSet workload
and namespace, its PVC, the Cloud Storage bucket, and the
admin-password secret. There is no Cloud SQL database to remove — none was
ever created. Resources owned by **Services_GCP** (the VPC, GKE cluster,
Artifact Registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module builds the custom image and deploys a StatefulSet with a 20Gi block PVC at `/data`, an unmounted GCS bucket, and an admin-password secret — no Cloud SQL |
| 2 — Access & verify | Manual | Connect to the cluster; confirm the `/api/health` probes let the pod reach Ready; the Chibisafe web UI loads at `/`; sign in as `admin` with the generated password |
| 3 — Operate | Manual | Inspect the StatefulSet/PVC, update version, manage the admin secret, inspect SQLite/uploads/logs on the PVC; never scale past 1 replica |
| 4 — Observe | Manual | Query Cloud Logging; review pod/PVC metrics and optional uptime check |
| 5 — Troubleshoot | Manual | Diagnose probe-path regressions, PVC/SSD quota, Gateway/certificate, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes the StatefulSet, PVC, bucket, and optional secret |
