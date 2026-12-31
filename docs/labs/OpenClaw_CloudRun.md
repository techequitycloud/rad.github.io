---
title: "OpenClaw on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy OpenClaw on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# OpenClaw on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/OpenClaw_CloudRun)**

## Overview

**Estimated time:** 45–90 minutes

OpenClaw is a multi-tenant AI agent gateway for running isolated, persistent AI assistants
backed by Anthropic models, with dedicated GCS-Fuse workspaces and optional Telegram or
Slack channel integration. This lab takes you through the full operational lifecycle of the
**OpenClaw on Cloud Run** module on Google Cloud: deploy it, access and verify it, run it
day-to-day, observe it, diagnose common problems, and tear it down.

The lab focuses on operating the **Cloud Run module and the Google Cloud platform**, not on
OpenClaw product features. For the complete list of provisioned services and every
configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/OpenClaw_CloudRun) —
this lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Access and verify the running service.
- Perform day-2 operations — inspect, scale, update, and manage secrets and backups.
- Observe the service with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, Serverless VPC Access, Artifact Registry,
  and shared service accounts this module depends on). You do not need to deploy
  this yourself first — the platform automatically detects whether it already
  exists in the target project and provisions it before this module if not (see
  Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** authenticated: `gcloud auth login` and `gcloud auth application-default login`.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input in the Configuration Guide — including the scaling and version inputs in the Day-2 tasks — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Task 1 — Deploy the module [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **OpenClaw (Cloud Run)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the
   inputs. An Anthropic API key is required on the first deploy — set it in the
   corresponding input field. Configure only what else you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/OpenClaw_CloudRun)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform builds a custom container image (layering `entrypoint.sh` onto the
   upstream OpenClaw image), creates a GCS workspace bucket mounted at `/data` via
   GCS Fuse, stores the Anthropic API key and gateway token in Secret Manager, and
   deploys the Cloud Run service. OpenClaw requires no Cloud SQL or init job — agent
   state lives entirely on GCS. First deploys take roughly **10–20 minutes** (Cloud
   Build dominates).

3. When it completes, discover the resources with name-agnostic filters:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~openclaw" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Task 2 — Access & verify [Manual]

1. By default, `ingress_settings = "all"` makes the service directly reachable at its
   `run.app` URL — no proxy or tunnel needed. If you set `ingress_settings = "internal"`
   (restricting the service to VPC traffic, e.g. when fronting it with an OpenClaw router),
   use the `gcloud` proxy instead:

   ```bash
   gcloud run services proxy "$SERVICE" \
     --region="$REGION" --project="$PROJECT" --port=8080
   # Access at http://localhost:8080
   ```

2. Confirm the service is healthy:

   ```bash
   curl -s "$SERVICE_URL/health"   # expect {"status":"ok"}
   ```

3. Retrieve the gateway token from Secret Manager to authenticate API calls:

   ```bash
   GW_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~openclaw~gateway-token" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$GW_SECRET" --project="$PROJECT"
   ```

   The gateway token is the credential used by OpenClaw clients and integrations. The
   Anthropic API key can similarly be retrieved from its Secret Manager secret if needed
   (filter on `~openclaw~anthropic-api-key`).

4. Open the service's address in a browser and enter the gateway token. OpenClaw then asks
   for a one-time approval of this browser and shows the command to run. Allow a shell once,
   reload the page, enter the token again, and paste the page's command into the shell:

   ```bash
   gcloud beta run services update "$SERVICE" --project="$PROJECT" --region="$REGION" --ssh
   gcloud beta run services ssh "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --container=<application_name>
   openclaw devices approve <id>
   ```

   The page connects by itself. The approval survives restarts.

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the service and its revisions** (each deploy creates an immutable
   revision; traffic shifts to the newest healthy one):

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on the deployment details page —
   the module owns the service spec, so scaling is a configuration change, not a
   manual `gcloud` edit (a manual edit would be reverted on the next apply). Note that
   OpenClaw is stateful; keep `max_instance_count = 1` per tenant unless sticky
   routing is in place.

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new image builds and a new revision rolls out.

4. **Manage secrets and backups:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~openclaw"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # scheduled backup jobs
   ```

5. **Inspect the GCS workspace** that holds the agent's files:

   ```bash
   BUCKET=$(gcloud storage buckets list --project="$PROJECT" \
     --filter="name~openclaw~storage" --format="value(name)" --limit=1)
   gcloud storage ls "gs://${BUCKET}/"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Logs Explorer filter:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and CPU
   / memory utilisation. The module also provisions an **uptime check** (when enabled);
   confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with OpenClaw releases.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its
  logs for startup errors. The startup probe targets `GET /health` on port 8080 and
  allows roughly 2 minutes for GCS Fuse mount and Node.js startup.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **GCS Fuse mount failure:** confirm the workspace bucket exists and that the
  runtime service account has Storage Object Admin on it. The service requires
  Gen2 execution environment — Gen1 does not support GCS Fuse and will silently fail.
- **Anthropic API errors (401):** confirm the `anthropic-api-key` secret has a
  valid version. Retrieve and verify it via Secret Manager.
- **Gateway token errors:** if clients receive auth failures after a secret rotation,
  the service must be updated to pick up the new token value.
- **Skills repository clone failure:** an unreachable or non-existent `skills_repo_url`
  / `skills_repo_ref` causes the container to fail at startup. Check Cloud Logging for
  `skill-library` entries and correct the URL/ref in the RAD platform.
- **Image build failed:** review Cloud Build history for the failed build's log.
- **403 / permission errors:** verify the runtime service account's IAM roles.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service, GCS
workspace bucket, Secret Manager secrets, and Artifact Registry images. Resources owned
by **Services_GCP** (the VPC, shared registry) are managed separately and are not
removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module builds the image, provisions the GCS workspace, stores secrets, and deploys Cloud Run |
| 2 — Access & verify | Manual | Proxy or public access; health check passes; gateway token retrieved |
| 3 — Operate | Manual | Inspect revisions, scale, update version, manage secrets/backups, inspect GCS workspace |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose revision, GCS Fuse, Anthropic API, gateway token, skills-sync, and IAM issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
