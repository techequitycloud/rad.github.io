---
title: "Crawl4AI on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Crawl4AI on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Crawl4AI on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Crawl4AI_GKE)**

## Overview

**Estimated time:** 45–90 minutes

Crawl4AI is an open-source LLM-friendly web crawler and scraper designed for AI
teams building RAG pipelines, knowledge bases, and monitoring workflows. This lab
takes you through the full operational lifecycle of the **Crawl4AI on GKE
Autopilot** module on Google Cloud: deploy it, access and verify it, run it
day-to-day, observe it, diagnose common problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**,
not on Crawl4AI product features. For the complete list of provisioned services
and every configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/Crawl4AI_GKE) —
this lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster and access the running workload.
- Perform day-2 operations — inspect, scale, update, and manage secrets.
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Crawl4AI (GKE)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the
   inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/Crawl4AI_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform deploys the workload into the GKE Autopilot cluster, mirrors the
   container image into Artifact Registry, provisions a Horizontal Pod
   Autoscaler (one pod by default), and publishes the service through a Gateway. Crawl4AI has no
   external database and no initialisation job — first deploys complete faster
   than database-backed modules.

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep crawl4ai | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the workload is running and find its address. On first pod
   start, supervisord must boot Redis then Gunicorn — allow up to 60 seconds
   before the health check responds:

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   curl -s "$URL/health"   # expect {"status":"ok"}
   ```

   A new certificate can take up to an hour. Until then `https` does not answer; use
   `kubectl port-forward` to the Service if you do not want to wait.

2. Crawl4AI has no user accounts. Every request that crawls needs the site's key,
   which the module generates and keeps in Secret Manager:

   ```bash
   TOKEN=$(gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" \
       --filter="name~crawl4ai AND name~api-token" --format="value(name.basename())" --limit=1)")
   ```

3. Do what the application is for: crawl a page. Without the key the answer is **401**;
   with it, the page comes back as text:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" -X POST "$URL/crawl" \
     -H "Content-Type: application/json" -d '{"urls": ["https://example.com"]}'      # expect 401
   curl -s -X POST "$URL/crawl" -H "Authorization: Bearer $TOKEN" \
     -H "Content-Type: application/json" -d '{"urls": ["https://example.com"]}' \
     | grep -o "Example Domain" | head -1                                            # expect: Example Domain
   ```

   The page at `$URL/playground/` opens without a sign-in, but its requests
   need the same key.

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployment, pods, HPA, and (if enabled) persistent
   volumes:

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Scale** by changing the min/max instance inputs in the RAD platform and
   applying it via **Update** — the module owns the workload spec, so scaling is a
   configuration change, not a manual `kubectl scale` (a manual edit would be
   reverted on the next apply). The default is one pod (`max_instance_count = 1`):
   the job queue (Redis) lives inside each container, so with more than one pod a
   job started on one cannot be found on another. Raise the maximum only if you
   accept that.

3. **Update the application version** by changing the version input in the RAD
   UI and applying it via **Update**; a new image is mirrored and a rolling update replaces the
   pods.

4. **Manage secrets** (LLM API keys and the optional JWT secret are stored in
   Secret Manager if supplied at deploy time):

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~crawl4ai"
   ```

5. Crawl4AI is **fully stateless** — it has no database, no backup job, and no
   persistent storage by default. Task results live in the embedded in-pod Redis
   and are lost on pod restart. No database session is needed.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Logs Explorer filter:
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — open the GKE / Kubernetes dashboards and review pod CPU and
   memory utilisation, restart counts, and HPA scaling events. The module can
   also provision an **uptime check** (polling `/health`); when enabled, review
   Monitoring → Uptime checks and Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Crawl4AI releases.

- **Pod not Ready / CrashLoopBackOff:** the startup probe hits `/health` after
  a 40-second initial delay to allow supervisord to boot Redis then Gunicorn.
  Inspect events and logs for startup errors:
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **OOM / Chromium crashes:** Chromium requires at least 4 GiB per pod. Review
  logs for `OOMKilled` events and increase `container_resources.memory_limit`
  in the RAD platform.
- **Pending pod / no address:** check `kubectl describe pod` events for
  resource or quota issues, and confirm the Gateway has an address
  (`kubectl get gateway -n "$NS"`) (`kubectl get svc -n "$NS"`).
- **LLM extraction returns empty results:** check that any required LLM API keys
  were supplied via `secret_environment_variables` and that the secrets have
  materialised into the namespace.
  ```bash
  gcloud secrets list --project="$PROJECT" --filter="name~crawl4ai"
  kubectl get secrets -n "$NS"
  ```
- **Image pull errors:** confirm the image exists in Artifact Registry and the
  node service account can pull it.

See the Configuration Guide's *Configuration Pitfalls* section for
setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes
workload and namespace, Secret Manager secrets (if any were provisioned), and
Artifact Registry images. Crawl4AI provisions no database, so there is no Cloud
SQL instance to delete. Resources owned by **Services_GCP** (the VPC, GKE
cluster, shared registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys the GKE workload, mirrors image, provisions HPA and Gateway |
| 2 — Access & verify | Manual | Connect to the cluster; health check passes at `/health`; playground accessible |
| 3 — Operate | Manual | Inspect workload, scale, update version, manage secrets |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod health, OOM, scheduling, LLM keys, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
