---
title: "Uptime Kuma on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Uptime Kuma on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Uptime Kuma on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/UptimeKuma_GKE)**

## Overview

**Estimated time:** 45–90 minutes

Uptime Kuma is a self-hosted uptime monitoring tool for websites, APIs, TCP ports, and DNS records, with status pages and 90+ notification channels. This lab takes you through the full operational lifecycle of the **Uptime Kuma on GKE Autopilot** module on Google Cloud: deploy it, access and verify it, run it day-to-day, observe it, diagnose common problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**, not on Uptime Kuma product features. For the complete list of provisioned services and every configuration input (organised by group), see the [Configuration Guide](https://docs.radmodules.dev/docs/modules/UptimeKuma_GKE) — this lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster, find the Uptime Kuma workload, and verify it is healthy.
- Explain why this module has no Cloud SQL instance and why all durable state lives on a single Filestore (NFS) share.
- Perform day-2 operations — inspect the workload, understand why it must stay at a single replica, update the version, and check the NFS-backed data.
- Observe the workload with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues, including the SQLite-over-NFS journal-mode fix this module ships by default.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Filestore/NFS
  networking, Artifact Registry, and shared service accounts this module depends
  on). You do not need to deploy this yourself first — the platform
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **UptimeKuma (GKE)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the
   inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/UptimeKuma_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform schedules the workload onto the GKE Autopilot cluster, provisions no
   Cloud SQL instance (`database_type = "NONE"`), creates one Secret Manager secret
   (the first administrator password), and runs no database-initialisation job —
   Uptime Kuma stores everything in an
   embedded SQLite database that it creates itself on first boot. The platform
   mounts a Filestore (NFS) share at the fixed container path `/app/data`. Because
   `container_image_source = "custom"` (the default), a Cloud Build step first
   builds a thin image `FROM louislam/uptime-kuma` that patches the hardcoded SQLite
   `journal_mode` from `WAL` to `DELETE` — WAL's shared-memory locking is unsafe on
   the NFS-backed `/app/data` volume this app uses (see Task 3.5) — and the built
   image is then mirrored into Artifact Registry (`enable_image_mirroring = true`).
   Because there is no database to provision, this deploy is dominated by the Cloud
   Build step, Autopilot node scheduling, and the NFS mount rather than by Cloud SQL
   creation — expect it to complete noticeably faster than database-backed GKE
   modules, but not as fast as a truly prebuilt-image module.

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep uptimekuma | head -1 | cut -d/ -f2)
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

2. Confirm the service is healthy. Both the startup and liveness probes are a plain
   HTTP `GET /` on port `3001` — Uptime Kuma's native port:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # expect 200
   ```

   The startup probe is deliberately generous (30 s initial delay, 10 s period, 30
   failure threshold — up to several minutes), which covers first-boot SQLite
   schema creation on a fresh NFS volume.

3. Read the administrator password. At its start, before the site is public, the
   container creates the user `admin` with a generated password. The deployment's
   **Outputs** show `admin_password_secret`, the name of the Secret Manager secret
   that holds it:

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Open `$URL` in a browser and sign in as `admin` with that
   password. You can then change it in Uptime Kuma.

4. Add a first monitor (e.g. an HTTPS check against a site you own) and watch it
   turn green.

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployment, pods, and the NFS-backed PVC:

   ```bash
   kubectl get deploy,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Do not scale beyond one replica.** Both `min_instance_count` and
   `max_instance_count` default to `1` and should stay there — Uptime Kuma's
   embedded SQLite database is single-writer, and every pod would otherwise share
   the same NFS-mounted database file. Unlike modules that scale via a Redis-backed
   queue, there is no supported way to run more than one Uptime Kuma replica
   against the same data volume.

3. **Update the application version** by changing the version input in the RAD
   platform and applying it via **Update**. Because this module is NFS-backed, the
   Foundation sets the Deployment's update strategy to `Recreate` rather than the
   default `RollingUpdate` — the running pod is fully terminated before the
   replacement starts, rather than surging a second pod that would otherwise write
   the same SQLite file concurrently. Expect a short gap in monitoring coverage
   during the update, not a seamless rolling replace.

4. **Secrets and init jobs** — the module creates one secret, the first
   administrator password, and no init jobs:

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~uptimekuma"   # the first administrator password
   kubectl get jobs -n "$NS"                                             # expect none by default
   ```

5. **Verify the persistent state lives on Filestore (NFS), not ephemeral disk,**
   and back it up:

   ```bash
   gcloud filestore instances list --project="$PROJECT"
   kubectl exec -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" -- ls -la /app/data
   ```

   Export a backup from the Uptime Kuma UI (Settings → Backup) periodically, in
   addition to any Filestore snapshot policy.

   **SQLite over NFS — fixed by the module's custom build.** Uptime Kuma
   unconditionally sets `PRAGMA journal_mode = WAL` on every boot (hardcoded in
   `server/database.js`, not configurable via env var). WAL relies on
   shared-memory byte-range locking between the DB file and its `-wal` sidecar,
   which NFS does not reliably provide — this combination previously produced
   observed `SQLITE_CORRUPT` errors **even when the Filestore/NFS mount itself
   was correctly configured**. This module now defaults
   `container_image_source = "custom"` (see Task 1.2), which builds a thin image
   `FROM louislam/uptime-kuma` that source-patches the PRAGMA to `DELETE` mode —
   DELETE only needs standard whole-file locking, which NFS handles correctly.
   Do not override `container_image_source` to `"prebuilt"`: that skips the patch
   and re-exposes the WAL/NFS corruption risk. The UI export/backup step above is
   still good practice for disaster recovery, but is no longer compensating for a
   known corruption risk under normal operation.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Logs Explorer filter:
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — open the GKE / Kubernetes dashboards and review pod CPU and
   memory utilisation and restart counts (a restarting pod is the fastest signal
   that monitoring coverage has gaps). The module can optionally provision a
   Cloud Monitoring **uptime check** against Uptime Kuma's own `GET /` endpoint
   (`uptime_check_config.enabled = false` by default) — an outside-in signal that
   your monitoring system is itself up. This is separate from the monitors you
   configure inside the Uptime Kuma UI.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Uptime Kuma releases.

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs. The liveness
  probe is HTTP `GET /` on port `3001`; a workload that never opens that port
  will fail Ready.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Pending pod / NFS not mounting:** confirm the Filestore instance is
  `READY` and the PVC is `Bound` before assuming an application bug:
  ```bash
  gcloud filestore instances list --project="$PROJECT"
  kubectl get pvc -n "$NS"
  kubectl describe pod -n "$NS" <pod>          # look for mount errors in Events
  ```
- **"database is corrupted" / SQLITE_CORRUPT in logs:** see the Task 3.5 note
  above. This module's custom build already patches SQLite's journal mode from
  `WAL` to `DELETE`, so first confirm `container_image_source = "custom"` was
  actually applied — check `gcloud builds list --project="$PROJECT"` for the
  build and `kubectl exec -n "$NS" deploy/<name> -- grep journal_mode
  /app/server/database.js` to confirm the deployed image has `DELETE`, not
  `WAL`. If it shows `"prebuilt"` in `deploy.tfvars` or the grep still shows
  `WAL`, that is the root cause — fix `container_image_source` and redeploy. If
  the patch is confirmed applied and corruption still occurs, restore from the
  most recent Uptime Kuma backup, or delete the SQLite file under `/app/data`
  and let Uptime Kuma recreate its schema on next boot (monitor history is lost
  back to the last backup).
- **Monitors show gaps in history:** confirm the pod has not been restarting
  (`kubectl get pods -n "$NS"` restart count) and that only one replica is
  running — `max_instance_count` above `1` risks lock contention on the shared
  SQLite file, which can itself present as gaps or corruption.
- **No address:** check `kubectl describe pod` events for resource or quota
  issues, and confirm the Gateway has an address
  (`kubectl get gateway -n "$NS"`).
- **Image pull errors / stale image:** this module builds a custom image via
  Cloud Build (`container_image_source = "custom"`, the default) and pushes it
  to Artifact Registry — confirm the build succeeded
  (`gcloud builds list --project="$PROJECT"`), the image exists in Artifact
  Registry, and the node service account can pull it. If the build never runs,
  check `deploy.tfvars` for a `container_image_source` override to `"prebuilt"`
  — that silently skips the build and deploys the unpatched upstream image
  (see Task 3.5).
- **Update seems to cause downtime:** expected — see the `Recreate` strategy
  note in Task 3.3. This is a deliberate trade-off to avoid two pods writing the
  SQLite file at once, not a stuck rollout.

See the Configuration Guide's *Configuration Pitfalls* section for
setting-specific gotchas (including why `enable_nfs`, `nfs_mount_path`, and
`max_instance_count` are marked Critical/High risk).

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, and the Filestore NFS share (including the SQLite database with all
monitors and history — export a backup first if you want to keep them). There is no
Cloud SQL instance, Secret Manager secret, or GCS bucket to clean up by default.
Resources owned by **Services_GCP** (the VPC, GKE cluster, shared Filestore
networking, registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys the GKE workload with a Filestore NFS mount at `/app/data` and builds/mirrors a custom image patched for NFS-safe SQLite — no Cloud SQL or init jobs |
| 2 — Access & verify | Manual | Connect to the cluster; health check passes; sign in as `admin` with the generated password |
| 3 — Operate | Manual | Inspect workload, keep replica count at 1, update version (Recreate strategy), verify and back up NFS-backed SQLite state |
| 4 — Observe | Manual | Query Cloud Logging; review pod restarts and CPU/memory; optionally monitor the monitor |
| 5 — Troubleshoot | Manual | Diagnose pod, NFS-mount, SQLite-over-NFS corruption, scheduling, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
