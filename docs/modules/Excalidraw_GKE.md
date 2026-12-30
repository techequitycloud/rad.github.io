---
title: "Excalidraw on GKE Autopilot"
description: "Configuration reference for deploying Excalidraw on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Excalidraw on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Excalidraw_GKE.png" alt="Excalidraw on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Excalidraw is an open-source (MIT) virtual whiteboard for sketching hand-drawn-style
diagrams, wireframes, and quick collaborative drawings. The self-hosted distribution
is a **static single-page application served by nginx** — there is no backend,
database, or user accounts, and drawings are stored in the visitor's own browser. This
module deploys that static frontend on **GKE Autopilot** on top of the
[App_GKE](App_GKE.md) foundation, which provisions and manages the shared Google Cloud
and Kubernetes infrastructure.

This guide focuses on the cloud services Excalidraw uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every GKE application — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC Service Controls, and the deployment lifecycle — refer to
the [App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What Excalidraw costs on RAD, and how that compares

**In a Google Cloud project you own, Excalidraw on RAD's GKE Autopilot module costs about US$24 a month, plus US$4 once per deployment and no per-user licence.** For the lowest cost, the [Cloud Run module](Excalidraw_CloudRun.md) runs the same Excalidraw for about US$17 a month. Excalidraw is a static, open-source whiteboard for hand-drawn-style diagrams, with no database, Redis or persistent storage of its own. Figures are as at 8 October 2026; sources are listed at the end of this section.

If this runs in a project RAD manages for you, it can be deleted and restored within 30 days at no extra charge instead of sitting there running — so an occasional-use deployment costs a few dollars a month, not the US$186 a month it costs to keep running there. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 40 credits (US$4 at the top-up price) | 36 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$24 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **62 credits a day**, about 1,860 a month (about US$186 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 0.5 vCPU / 0.5 GiB, running all the time | US$18 |
| Cloud NAT gateway and IP address | US$5 |
| Cloud Storage for backups | US$1 |
| **Total** | **about US$24** |


GKE's free tier covers the management fee of one Autopilot or zonal cluster per billing account, so the total above assumes this is that cluster; otherwise add about US$73 a month.

### How it compares

We could not find a commercial managed/SaaS plan specifically for Excalidraw itself as at 8 October 2026, so the honest comparison is against running it yourself:

| Option | Per month | Who runs it |
|---|---|---|
| Hetzner CPX22 (2 vCPU/4GB) | ~US$24 | You: OS, updates, backups, security patches |
| DigitalOcean 2 vCPU/4GB Droplet | US$24 | You: OS, updates, backups, security patches |
| GCP Compute Engine e2-standard-2 (2 vCPU/8GB) | ~US$49 | You: OS, updates, backups, security patches |
| **RAD, GKE Autopilot, your own project** | **US$24**, plus US$4 once | RAD's automation, in your project |
| RAD, Cloud Run | about US$17; see the [Cloud Run guide](Excalidraw_CloudRun.md) | RAD |

Excalidraw's own footprint here (0.5 vCPU / 0.5 GiB) is lighter than that reference box, so a smaller, cheaper tier from the same providers would comfortably run it too.

- **RAD is usually not cheaper in cash than a bare VPS — the difference is what is managed for you.** A VPS price does not include the admin's own time for backups, security patches and OS upgrades; RAD's managed Cloud SQL (where this app uses a database), Secret Manager and monitoring cover that instead.
- **Excalidraw is a static, open-source whiteboard for hand-drawn-style diagrams, with no database, Redis or persistent storage of its own.** That shapes which column matters: predictable, hands-off operation is worth more to most teams running this kind of tool than shaving a few dollars off the monthly bill.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Excalidraw runs in **a project RAD manages for you**, you have an option beyond scaling down: **delete the whole project, and restore it within 30 days for close to nothing.** This suits a deployment you only need occasionally — studying for a certification, a demo, a seasonal need — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google to delete the project. Google does not remove it immediately: it keeps it, recoverable, for 30 days, and because billing is already unlinked, nothing is charged while it waits. Unlike deleting one module, this does not tear down GKE Autopilot one by one — the whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can restore it. RAD asks Google to undelete the project and reattaches its billing account, then asks you to run **Update** on each deployment to confirm everything came back. Because nothing was individually destroyed, that Update finds the same resources already there — it is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$186 a month of keeping it running.** Deploy Excalidraw, use it for a session, delete the project. Restore it next time you want it, confirm with Update, and delete it again when you're done. You pay only for the module fee once and whatever hours it was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only manages billing for), and you restore it yourself within the 30 days — after that, Google deletes it for good. Restoring is admitted like creating a new project: your purchased credit balance must still clear the tier's floor (100 credits for the sandbox tier most study/demo use fits). Google says most services are fully working again within 36 hours of a restore.

### Pay only while you use it, the other way: delete and redeploy

GKE keeps at least one pod running, so Excalidraw never scales to zero on its own. The option above only applies to a RAD-managed project; **in your own project, or once the 30-day window has passed, the way to stop paying is to delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 40 credits (US$4.00). Deleting saves money if Excalidraw would otherwise sit unused for about 6 days or more in your own project (about US$0.80 a day), or about 1 day or more in a RAD-managed one (62 credits a day).
- **Note your settings.** RAD does not recreate a deleted deployment for you; you enter the settings again when you deploy.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets Excalidraw in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own. Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs the app for a client from a ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low, billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD's own fees and daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanism. Prices change; check each source before relying on a figure.

## 1. Overview

Excalidraw runs as a single stateless nginx web workload. Because the app has no
backend, the deployment wires together only a minimal set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Static nginx pods on **port 80**, horizontally autoscaled; billed for requested CPU/memory |
| Container image | Artifact Registry | Thin custom build `FROM excalidraw/excalidraw`, mirrored into the project registry |
| Database | _None_ | Excalidraw has no backend — no Cloud SQL instance is created |
| Object storage | _None_ | No GCS bucket is provisioned; drawings live in the browser |
| Cache & queue | _None_ | No Redis, no message queue |
| Secrets | _None_ | No encryption keys, JWT secrets, or DB passwords — Secret Manager is unused |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **Fully stateless — no data is stored server-side.** Drawings persist in each
  browser's local storage and are exported/imported as `.excalidraw` files. Pod
  rescheduling, redeploys, and scaling lose **no** server data because there is none.
- **Minimum 1 replica is maintained** (GKE does not support scale-to-zero) to keep the
  whiteboard always reachable. The wrapper pins `min_instance_count = 1`.
- **Deployment workload, not StatefulSet.** There is no per-pod persistent volume —
  every pod serves the same static bundle, so a plain `Deployment` is used and pods are
  fully interchangeable.
- **Fixed port 80.** The nginx listener is baked into the image; `container_port`
  defaults to 80 and should not be changed.
- **No Cloud SQL, Secret Manager, Redis, NFS, or GCS.** The corresponding foundation
  features are inert for this app — enabling them provisions unused infrastructure.
- **External LoadBalancer by default** so the whiteboard is browser-reachable; a
  reserved static IP keeps the address stable across redeploys.
- **Legacy `homeserver_url` / `homeserver_name` inputs.** Carried over from the
  Element template and still injected as `HOMESERVER_URL` / `HOMESERVER_NAME`, which the
  static SPA ignores. They are hidden from the deploy form.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Excalidraw workload

Excalidraw pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. Horizontal Pod Autoscaling sizes the deployment between the minimum
(`1`) and maximum replica counts. Because every pod is identical and stateless, scaling
out is safe with no coordination.

- **Console:** Kubernetes Engine → Workloads → select the Excalidraw workload for pods,
  revisions, and events. Kubernetes Engine → Services & Ingress shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100      # nginx access/error logs
  kubectl describe hpa -n "$NAMESPACE"                                # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type are managed.

### B. Artifact Registry — the container image

The Excalidraw image is a thin custom build `FROM excalidraw/excalidraw` that Cloud
Build produces and pushes into the project's Artifact Registry (`enable_image_mirroring
= true`). App_GKE sets `imagePullPolicy=Always` for custom-built/mirrored images so a
rebuilt tag is always re-pulled.

- **Console:** Artifact Registry → Repositories.
- **CLI:**
  ```bash
  gcloud artifacts repositories list --project "$PROJECT" --location "$REGION"
  gcloud artifacts docker images list <repo-path> --include-tags
  gcloud builds list --project "$PROJECT" --region "$REGION" --limit 5
  # Confirm the digest running in the cluster matches the freshly built image:
  kubectl get pod -n "$NAMESPACE" -o jsonpath='{.items[0].status.containerStatuses[0].imageID}'
  ```

### C. Database, Secret Manager, Cloud Storage, Redis — not used

Excalidraw provisions **none** of these. There is no Cloud SQL instance, no Secret
Manager secret, no GCS bucket, and no Redis for this deployment. The following will
return empty results for the app — that is expected:

```bash
gcloud sql instances list --project "$PROJECT" --filter="name~excalidraw"   # (none)
gcloud secrets list --project "$PROJECT" --filter="name~excalidraw"          # (none)
gcloud storage buckets list --project "$PROJECT" --filter="name~excalidraw"  # (none)
```

Live collaboration works, but through Excalidraw's own hosted room server
(`oss-collab.excalidraw.com`, end-to-end encrypted), not a service in your project —
see the defaults above. Hosting collaboration yourself would need a source build of the
frontend and a separate `excalidraw-room` server, which this module does **not** deploy.

### D. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP. A custom
domain with a Google-managed certificate can be enabled, and a static IP can be reserved
so the address survives redeploys. Cloud CDN is a good fit for the static assets.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP details.

### E. Cloud Logging & Monitoring

Pod stdout/stderr (nginx logs) flow to Cloud Logging; GKE metrics flow to Cloud
Monitoring. Optional uptime checks and alert policies are available; a public root-path
uptime check is a natural health signal for the static frontend.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Excalidraw Application Behaviour

- **No first-deploy setup.** There is no database, no init job, and no migrations. A pod
  is Ready as soon as nginx starts serving the static bundle — usually within a second
  or two.
- **No accounts, no login, no server persistence.** The self-hosted frontend has no
  authentication and stores nothing server-side. Each user's drawings live in **their
  own browser's local storage**; use **Export** (`.excalidraw`, PNG, or SVG) to save or
  share work.
- **Pods are interchangeable.** Every replica serves the identical static bundle, so
  requests need no session affinity and scaling out requires no coordination — unlike
  the stateful application modules.
- **Some optional features use Excalidraw's own hosted services.** The upstream bundle
  wires live collaboration (`oss-collab.excalidraw.com` and Firebase), "Export to link"
  (`json.excalidraw.com`), the AI text-to-diagram and diagram-to-code features
  (`oss-ai.excalidraw.com`) and the shape-library browser (`libraries.excalidraw.com`)
  to Excalidraw's servers, not to anything in your project. Nothing is contacted on a
  plain page load — only when a user invokes the feature — and collaboration is
  end-to-end encrypted, but that content does leave the project. The URLs are compiled
  into the frontend at build time, so this module cannot redirect them; self-hosting
  collaboration would need a source build plus an `excalidraw-room` server.
- **Health path.** Startup and liveness probes target the root `/`, which nginx answers
  with `200` immediately. Verify from inside the cluster or via the LoadBalancer IP:
  ```bash
  kubectl port-forward -n "$NAMESPACE" deploy/<service-name> 8080:80
  curl -sI http://localhost:8080/ | head -1        # expect: HTTP/1.1 200 OK
  ```
- **Version upgrades are a rebuild + redeploy.** Bumping `application_version` rebuilds
  the image from a new `excalidraw/excalidraw` tag and rolls out new pods; because there
  is no state, upgrades and rollbacks are trivial and non-destructive.
- **Vestigial env vars.** `HOMESERVER_URL` / `HOMESERVER_NAME` are injected (Element
  carry-over) but ignored by the static SPA. Confirm/inspect env with:
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep HOMESERVER
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for Excalidraw are listed; every other input is inherited from
[App_GKE](App_GKE.md) with its standard behaviour and defaults.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `excalidraw` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | Excalidraw build to run. Excalidraw publishes no numbered releases of its image, only the moving tag `latest`. `latest` means that tested build, fixed by its digest, so a site does not change on its own. To move to another build or release, take a backup, set its exact tag and apply. |
| `homeserver_url` / `homeserver_name` | `""` | Legacy Element carry-over, hidden from the form — ignored by the Excalidraw SPA. |

All other inputs follow standard App_GKE behaviour.

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | Keep `custom` — the thin build mirrors the static image into Artifact Registry. With `custom`, `container_image` is ignored; it is read only with `prebuilt`. |
| `container_port` | `80` | nginx listener port; baked into the image — do not change. |
| `container_resources` | `cpu_limit=500m`, `memory_limit=512Mi` | A static file server needs little; the request drives Autopilot billing. |
| `min_instance_count` | `1` | Forced to `1` by the wrapper — GKE has no scale-to-zero; keeps the whiteboard reachable. |
| `max_instance_count` | `3` | Maximum replicas; safe to raise since pods are stateless. |
| `enable_image_mirroring` | `true` | Mirror the Excalidraw image into Artifact Registry. |

All other inputs follow standard App_GKE behaviour.

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra plain-text env vars. The static SPA reads none at runtime; overrides are rarely useful. |
| `secret_environment_variables` | `{}` | Unused — Excalidraw needs no secrets. |

All other inputs follow standard App_GKE behaviour.

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Exposes an external IP so the whiteboard is browser-reachable. |
| `workload_type` | `null` (resolves to `Deployment`) | Stateless — pods are interchangeable. Left `null`, App_GKE resolves it to `Deployment` because `stateful_pvc_enabled` also defaults to `null`/`false` for Excalidraw; explicitly setting `stateful_pvc_enabled = true` would auto-resolve this to `StatefulSet` instead (unnecessary for Excalidraw). |

All other inputs follow standard App_GKE behaviour.

### Group 7 — StatefulSet / Groups 13–16 — NFS, Storage, Redis, Database

These groups are **inert** for Excalidraw: there is no per-pod PVC to template
(`stateful_pvc_enabled` should stay `false`), no NFS, no GCS bucket, no Redis, and no
database (`database_type = NONE`). Leaving them at their defaults provisions no unused
infrastructure. All other inputs follow standard App_GKE behaviour.

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Put Google sign-in in front of Excalidraw to restrict who can reach the whiteboard. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access when IAP is enabled. |

All other inputs follow standard App_GKE behaviour.

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to locate
and explore the running resources. Storage/database/secret outputs are present for
interface parity with other modules but resolve to empty values here.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach Excalidraw. |
| `storage_buckets` | Created Cloud Storage buckets — empty for Excalidraw. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` | Setup job names — empty for Excalidraw. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD GitHub details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the
> [App_GKE](App_GKE.md) foundation engine, which validates values *and combinations* at
> plan time — an out-of-range port, a StatefulSet without a PVC, IAP with no authorized
> identities, memory quota values without binary unit suffixes. Invalid configuration
> fails the **plan** with a clear, named error before any resource is created.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `container_port` | `80` | High | The image's nginx listens only on 80; a mismatched port means the startup probe never passes and the pod never becomes Ready. |
| `container_image_source` | `custom` | High | Switching to `prebuilt` without a mirrored image fires `build_and_push_application_image` with no Dockerfile / points at an unbuilt path. |
| `min_instance_count` | N/A — hardcoded to `1` | Low | `excalidraw.tf` always overrides the config to `min_instance_count = 1` regardless of this variable's value (there is no plan-time guard rejecting `0` — App_GKE itself permits `0` for scale-to-zero-capable apps). Setting this variable to `0` has no effect and will not reduce cost; a resident pod keeps the whiteboard reachable at all times. |
| `service_type` | `LoadBalancer` | Medium | `ClusterIP` makes Excalidraw unreachable from outside the cluster. |
| `application_version` | `latest` (the tested build) or an exact tag | Medium | Excalidraw build to run. Excalidraw publishes no numbered releases of its image, only the moving tag `latest`. `latest` means that tested build, fixed by its digest, so a site does not change on its own. To move to another build or release, take a backup, set its exact tag and apply. |
| `stateful_pvc_enabled` / `enable_redis` / database inputs | leave default (off) | Low | Enabling them provisions PVCs/Redis/Cloud SQL that Excalidraw never uses — wasted cost, no benefit. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Medium | Bare integers are treated as bytes and block all pod scheduling in the namespace (only relevant if you enable resource quotas). |
| `homeserver_url` / `homeserver_name` | leave blank | Low | Vestigial Element inputs; setting them has no effect on the Excalidraw SPA. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud CDN, Cloud Armor, IAP, Binary
Authorization, VPC-SC, and image mirroring — see **[App_GKE](App_GKE.md)**.
Excalidraw-specific application configuration shared with the Cloud Run variant is
described in **[Excalidraw_Common](Excalidraw_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Excalidraw on GKE Autopilot](../labs/Excalidraw_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Excalidraw on Google Cloud Run](Excalidraw_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Excalidraw Common — Shared Application Configuration](Excalidraw_Common.md) — the configuration shared by both deployment targets.
