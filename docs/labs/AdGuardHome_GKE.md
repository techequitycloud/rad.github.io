---
title: "AdGuardHome on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy AdGuardHome on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# AdGuardHome on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/AdGuardHome_GKE)**

> ⚠️ **CRITICAL — this module does not serve DNS.** AdGuard Home's core value
> (network-wide DNS ad/tracker blocking) requires clients to query it on port
> 53 (TCP+UDP), which this module's standard HTTP(S) Gateway pattern cannot
> expose. This lab deploys and verifies AdGuard Home's **web admin console
> only** — do not expect it to act as a working DNS resolver for real clients.

## Overview

**Estimated time:** 45–60 minutes

AdGuard Home is an open-source, network-wide DNS ad- and tracker-blocking
server with a web admin console for managing filter lists, custom rules, and
per-client settings. This lab takes you through the full operational
lifecycle of the **AdGuard Home on GKE Autopilot** module — deploying its web
admin console, verifying it, running it day-to-day, observing it, diagnosing
common problems, and tearing it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**,
not on AdGuard Home's DNS-filtering features (which are not reachable in this
deployment shape). For the complete list of provisioned services and every
configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/AdGuardHome_GKE) —
this lab deliberately does not duplicate that detail so it stays accurate over
time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster and access the running admin console (and understand what it cannot do — serve real DNS).
- Perform day-2 operations — inspect, scale, update, and manage storage.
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **AdGuard Home
   (GKE)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set
   `project_id`, and review the inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/AdGuardHome_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment
   status page with real-time logs.

2. The platform deploys the workload into the GKE Autopilot cluster,
   provisions two Cloud Storage buckets (`conf` and `work`, mounted via GCS
   Fuse CSI), and builds the custom container image. There is no database and
   no init job, so this deploy is faster than most modules in this
   catalogue — typically **5–10 minutes**.

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep adguardhome | head -1 | cut -d/ -f2)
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
   echo "URL: $URL   (web admin console ONLY — not a DNS resolver)"
   ```

   A new certificate can take up to an hour. Until then `https` does not answer; use
   `kubectl port-forward` to the Service if you do not want to wait.

2. Confirm the service responds:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' "$URL/"   # expect 200
   ```

3. Read the generated administrator password from Secret Manager:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~adguardhome-admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Open `$URL` in a browser and sign in as `admin` with that
   password (AdGuard Home's own login, not a RAD-managed one). There is no
   setup wizard: the module created the administrator at the first start,
   before the site could be reached, and set the web UI port to 3000 (**keep
   it 3000** — see the Pitfalls note below). Keep the password safe: anyone
   who can read the secret can sign in as `admin`.

4. Confirm the configuration is kept: sign out and refresh the page — you
   should land on the login page, and the same password still works. The
   configuration is written to the persistent `conf` GCS volume, so it is not
   lost on a pod restart.

5. **Remember:** this deployment's DNS server function is not reachable —
   only the web admin console you just signed in to is. Do not configure real
   devices to use this service's IP as their DNS server.

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload:**

   ```bash
   kubectl get deploy,pods -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update**
   on the deployment details page — the module owns the workload spec, so
   scaling is a configuration change, not a manual `kubectl scale` (a manual
   edit would be reverted on the next apply).

3. **Update the application version** by changing the version input in the
   RAD platform and applying it via **Update**; a new image builds and a
   rolling update replaces the pod.

4. **Inspect storage:**

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~adguardhome"
   kubectl describe pod -n "$NS" -l app=adguardhome | grep -A5 Mounts
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Look for the entrypoint's DNS-scope reminder banner near the start of a
   fresh pod's logs. Logs Explorer filter:
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — open the GKE / Kubernetes dashboards and review pod CPU
   and memory utilisation and restart counts. The module can provision an
   **uptime check** (when enabled); review Monitoring → Uptime checks.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit.

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Pod stops becoming Ready after the web UI port was changed in
  `AdGuardHome.yaml`:** this is the module's #1 known pitfall — the platform's
  health probe and public URL are fixed at `container_port` (3000). The module
  sets AdGuard Home's own web UI port to 3000 at the first start. If it was
  changed away from 3000 later, set it back (edit `AdGuardHome.yaml` on the
  `conf` bucket) or set `container_port` to match.
- **Pod does not start and the log says `AdGuard Home was not started`:** the
  configuration folder cannot be read, or the site is new and the
  administrator password did not reach the pod. Check the `conf` mount and
  that the administrator password secret exists (Task 2, step 3).
- **Configuration not persisting across pod restarts:** confirm the `conf`
  and `work` GCS buckets exist and are mounted (`kubectl describe pod` →
  Mounts section) — check that no `gcs_volumes` entry of your own is named
  `conf` or `work`; such an entry replaces the module's mount.
- **"Is this actually blocking ads on my network?"** No — this deployment's
  DNS server is not reachable from outside the cluster's Service (which only
  forwards the admin console's HTTP port). This is expected; see the CRITICAL
  note at the top of this guide.
- **Pending pod / no address:** check `kubectl describe pod` events for
  resource or quota issues, and confirm the Gateway has an address
  (`kubectl get gateway -n "$NS"`).
- **Image pull errors:** confirm the image exists in Artifact Registry and
  the node service account can pull it.

See the Configuration Guide's *Configuration Pitfalls* section for
setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon
(**Delete**). Delete runs `terraform destroy` and is irreversible (the
deployment record is retained for history). If a deployment is stuck and the
RAD platform can no longer manage it (for example after manual changes that
conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the
deployment from RAD's records **without** destroying the cloud resources (it
makes RAD forget the deployment). This removes everything the module created —
the Kubernetes workload and namespace, GCS buckets (`conf`, `work`), and
Artifact Registry images. Resources owned by **Services_GCP** (the VPC, GKE
cluster, registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys the GKE workload, two GCS buckets (`conf`, `work`), and builds the container image |
| 2 — Access & verify | Manual | Connect to the cluster; health check passes; sign in as `admin` with the generated password; confirm config persists |
| 3 — Operate | Manual | Inspect workload, scale, update version, inspect storage |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, port-mismatch, storage, and scheduling issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
