---
title: "Ntfy on GKE Autopilot"
description: "Configuration reference for deploying Ntfy on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Ntfy_GKE.md @ 2ea88681 sha256:2493001b031d -->

# Ntfy on GKE Autopilot {#ntfy-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Ntfy_GKE.png" alt="Ntfy on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

ntfy est un serveur de notifications push pub/sub open source sous licence Apache 2.0
écrit en Go. Les applications publient des messages via une API REST/HTTP simple et les clients les
reçoivent instantanément via des flux WebSocket ou Server-Sent-Events (SSE) — aucune base de données
externe n'est requise. Ce module déploie ntfy sur **GKE Autopilot** au-dessus de la
fondation [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et
Kubernetes.

Ce guide se concentre sur les services cloud utilisés par ntfy et sur la manière de les explorer
et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs
à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —
veuillez vous référer au [guide de la fondation App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## What Ntfy costs on RAD, and how that compares {#what-ntfy-costs-on-rad-and-how-that-compares}

**Ntfy on RAD's GKE Autopilot module costs about US$40–113 a month, with the module fee charged once in RAD credits.** GKE Autopilot suits Ntfy that must stay up, scale across pods or run beside other Kubernetes workloads; for the lowest cost, the [Cloud Run module](Ntfy_CloudRun.md) runs the same Ntfy for about US$51 a month. If you only need it occasionally — a demo, a seasonal project, something you're evaluating — a RAD-managed project can be deleted and restored within 30 days at no extra charge instead of paying for it to sit idle. See **Pause it for free**, below. Figures are as at 8 October 2026; sources are listed at the end of this section.

### What you pay on RAD {#what-you-pay-on-rad}

RAD deploys **Ntfy**, which is open source, so there is no licence fee per user. You pay for
three things:

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 40 credits (US$4 at the top-up price) | 36 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$40 a month** for the default configuration (table below) — more if this isn't your only Autopilot cluster | Metered hourly in credits; RAD publishes **70 credits a day**, about 2,100 a month (about US$210 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second set of them.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 1x vCPU / 0.5 GiB | US$34.29 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$40** (about US$113 if this isn't your only Autopilot cluster) |

### How it compares {#how-it-compares}

| Option | Price | Who runs it |
|---|---|---|
| ntfy.sh, Supporter | $6/month ($5 billed annually) | The ntfy maintainer's own hosted instance. 2,500 messages/day, 3 reserved topics |
| ntfy.sh, Pro | $12/month ($10 billed annually) | 20,000 messages/day, 10 reserved topics |
| ntfy.sh, Business | $25/month ($20 billed annually) | 50,000 messages/day, 50 reserved topics, phone calls |
| **RAD, Cloud Run, your own project** | **About US$51**, plus US$4 once per deployment | RAD's automation, in your project |
| **RAD, Cloud Run, a RAD-managed project** | **About 750 credits (US$60–75)** | RAD |
| RAD, GKE Autopilot | See the [GKE guide](Ntfy_GKE.md) | RAD |

ntfy's own maintainer sells exactly this — a hosted copy of the same open-source server — so it is the fairest comparison available. **The free, self-hosted version has no message cap at all**, which is the usual reason to self-host rather than subscribe: a busy integration can outgrow even the Business plan's 50,000 messages/day, while RAD's own project has no such ceiling.

### Pause it for free: delete a RAD-managed project, restore it when you need it {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

If Ntfy runs in **a project RAD manages for you**, you have a second option that goes well
beyond scaling to zero: **delete the whole project, and restore it within 30 days for close to
nothing.** This suits Ntfy you only need occasionally — a demo, an evaluation, a seasonal
project — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google to
  delete the project. Google does not remove the project immediately: it keeps it, recoverable,
  for 30 days. Because billing is already unlinked, nothing is charged while it waits. Unlike
  deleting one module, this does not tear down the cluster or the compute resource
  one by one — the whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can restore
  it. RAD asks Google to undelete the project and reattaches its billing account, then asks you to
  run **Update** on each deployment to confirm everything came back. Because nothing was
  individually destroyed, that Update finds the same resources already there — it is a check, not a
  rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$210 a month of keeping it running.** Deploy Ntfy, use
  it for a while, delete the project. Restore it next time you want it, confirm with Update, and
  delete it again when you're done. You pay only for the module fee once and whatever
  time Ntfy was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only manages billing
  for), and you restore it yourself within the 30 days — after that, Google deletes it for good.
  Restoring is admitted like creating a new project: your purchased credit balance must still clear
  the tier's floor (100 credits for the sandbox tier most study and demo use fits). Google says most
  services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups don't survive.** Backups are written to a bucket inside the
  project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the
  module sets it), so do not count on it once you delete the project — even though the project
  itself is recoverable for 30 days. If you've customised Ntfy and want to keep that work, copy a
  backup out (to Google Drive, or a bucket outside the project) before you delete. For a default
  installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

The option above only applies to a RAD-managed project; **in your own project, or once the 30-day
window has passed, the way to stop paying is to delete the deployment and deploy it again when you
need it.**

- **What a redeploy costs.** The module fee again (builds are included): 40 credits (US$4.00) in your own project, or 36
  credits in a RAD-managed one. Deleting saves money once Ntfy would otherwise sit unused for
  about 3 days or more in your own project (about US$1.34 a
  day), or about 1 day or more in a RAD-managed one (70 credits a
  day).
- **Most of the running cost is usually the database and any shared file/cache VM.** They stop only
  when nothing else in the project uses them, so deleting Ntfy while something else shares the
  project saves only this app's own compute part.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment and are deleted
  with it, so copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments {#lab-sessions-and-managed-environments}

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets
  Ntfy in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs Ntfy for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low, billing
  pauses and the data is kept, so nobody receives an unexpected charge. At the end the partner hands
  the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by
  card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the 30-day recovery window and what it says about Cloud Storage objects without soft delete; RAD fees and the daily-credit estimates from [radmodules.dev/pricing](https://radmodules.dev/pricing); [ntfy.sh](https://ntfy.sh/). Prices change; check each source before relying on a figure.

## 1. Overview {#1-overview}

ntfy runs as a single Go web workload. The deployment wires together a deliberately
small set of Google Cloud services — ntfy has no database, cache, or object-storage
dependency of its own:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Single Go Deployment, 1 vCPU / 512 MiB by default |
| Database | **None** | `database_type = "NONE"`; message cache is a local SQLite file, no Cloud SQL provisioned |
| Persistence | Disk of its own (default) or NFS | SQLite cache at `/var/cache/ntfy/cache.db` |
| Object storage | **None** | ntfy stores nothing in Cloud Storage |
| Cache / queue | **None** | No Redis; ntfy uses an in-process message bus |
| Secrets | Secret Manager | No auto-generated secrets; only user-supplied `secret_environment_variables` |
| Ingress | Cloud Load Balancing | External LoadBalancer Service; optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **No database is provisioned.** `database_type = "NONE"` — ntfy keeps its message
  cache in a local SQLite file. The database-related variables exist for
  completeness but are inert unless you deliberately opt in to an external database.
- **A disk of its own by default.** The SQLite cache at `/var/cache/ntfy/cache.db` lies on
  a 10 GiB disk (`stateful_pvc_enabled = true`), so messages that a phone has not fetched
  yet survive a restart. The module uses a StatefulSet for it. Two other choices: the
  shared disk (`enable_nfs = true`), or no disk (`stateful_pvc_enabled = false`), where
  the messages are lost when the pod restarts.
- **Single replica by default** (`min_instance_count = 1`, `max_instance_count = 1`).
  A subscriber's stream is anchored to the pod that holds it and there is no shared
  message bus, so scaling out is not the default. Keep max at 1 unless you place a
  shared cache/broker behind ntfy.
- **Exposed via a LoadBalancer Service** (`service_type = "LoadBalancer"`,
  `reserve_static_ip = true`, `enable_custom_domain = true`), so publishers and
  subscribers can reach it from outside the cluster.
- **The health endpoint is `/v1/health`**, which returns `{"healthy":true}` with HTTP
  200 as soon as the server binds its port.
- **The GKE variant runs on its own tenant namespace.** `Ntfy_GKE` appends `-gke` to
  `tenant_id`, so it can run alongside `Ntfy_CloudRun` on the same tenant
  without a naming collision.
- **Access control is a post-deploy step.** ntfy ships with open access; configure
  users and topic ACLs afterwards via its CLI or `NTFY_AUTH_*` environment variables.

---

## 2. Google Cloud Services & How to Explore Them {#2-google-cloud-services--how-to-explore-them}

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the ntfy workload {#a-gke-autopilot--the-ntfy-workload}

ntfy pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. By default the workload is a `StatefulSet` with a single replica and
a 10 GiB disk of its own for the message history.

- **Console:** Kubernetes Engine → Workloads → select the ntfy workload to see pods
  and events. Kubernetes Engine → Services & Ingress shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl get statefulset -n "$NAMESPACE"          # when stateful_pvc_enabled = true
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Persistence — the SQLite message cache {#b-persistence--the-sqlite-message-cache}

ntfy has **no Cloud SQL instance**. Its message cache is a local SQLite file at
`NTFY_CACHE_FILE` (`/var/cache/ntfy/cache.db`), created by the entrypoint on boot.
It survives a pod restart in one of two places:

- **A disk of its own (the default):** `stateful_pvc_enabled = true` with
  `stateful_pvc_mount_path = "/var/cache/ntfy"`.
- **The shared disk:** `enable_nfs = true`. It is mounted at the same path and then takes
  the place of the disk.

With both off, the messages are lost at every restart.

- **Console:** Filestore → Instances (NFS); Kubernetes Engine → Storage →
  PersistentVolumeClaims (block PVC).
- **CLI:**
  ```bash
  kubectl get pvc -n "$NAMESPACE"                                   # StatefulSet PVCs
  kubectl exec -n "$NAMESPACE" <pod> -- ls -l /var/cache/ntfy       # cache location
  ```

See [App_GKE](App_GKE.md) for the NFS and StatefulSet PVC models.

### C. Secret Manager {#c-secret-manager}

ntfy generates **no** secrets at deploy time — there is no database password or
encryption key to manage. Secret Manager is used only if you supply your own via
`secret_environment_variables` (for example an `NTFY_AUTH_*` value or an upstream
push credential).

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### D. Networking & ingress {#d-networking--ingress}

By default the workload is exposed through an external Cloud Load Balancing IP via a
LoadBalancer Service. A custom domain with a Google-managed certificate can be
enabled, and a static IP is reserved by default so the address survives redeploys.
If clients use HTTP/2 streaming, set `container_protocol = "h2c"`.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP details.

### E. Cloud Logging & Monitoring {#e-cloud-logging--monitoring}

Pod stdout/stderr flow to Cloud Logging; GKE metrics flow to Cloud Monitoring.
Optional uptime checks and alert policies are available. ntfy logs its listen
address and resolved cache path on startup.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Ntfy Application Behaviour {#3-ntfy-application-behaviour}

- **No first-deploy database setup.** ntfy has no external database and no migration
  step. The entrypoint prepares the SQLite cache directory and immediately execs
  `ntfy serve`. There is no `db-init` job by default.
- **Messages survive a restart** on the disk that the module makes by default, or on the
  shared disk with `enable_nfs = true`.
- **`imagePullPolicy = Always` for the custom image.** App_GKE sets this for
  custom-built/mirrored images so a rebuild-and-redeploy under an unchanged tag pulls
  the new layers rather than serving a stale node cache.
- **Health path.** Startup and liveness probes target `/v1/health`, which returns
  `{"healthy":true}` and HTTP 200 as soon as the server binds port 80. Verify from
  inside the cluster:
  ```bash
  kubectl run curl --rm -it --image=curlimages/curl -n "$NAMESPACE" -- \
    curl -s http://<service-name>.$NAMESPACE.svc.cluster.local/v1/health   # {"healthy":true}
  ```
- **Publish / subscribe smoke test** (against the external IP):
  ```bash
  EXTERNAL_IP=$(kubectl get svc <service-name> -n "$NAMESPACE" \
    -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
  curl -d "hello from ntfy" "http://$EXTERNAL_IP/mytopic"    # publish
  ```
- **Access is open until you lock it down.** By default any client can publish to and
  subscribe from any topic. Configure users and per-topic ACLs post-deploy via ntfy's
  CLI (`ntfy user add`, `ntfy access`) or the `NTFY_AUTH_*` environment variables.
- **Public base URL for attachments / web push.** If you use attachments or browser
  web-push, set `NTFY_BASE_URL` (via `environment_variables`) to the external URL so
  generated links resolve correctly.

---

## 4. Configuration Variables {#4-configuration-variables}

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for ntfy are listed; every other input is inherited
from [App_GKE](App_GKE.md) with its standard behaviour and defaults.

### Group 1 — Project & Identity {#group-1--project--identity}

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the workload and regional resources. |

### Group 2 / 3 — Deployment Environment & Application Identity {#group-2--3--deployment-environment--application-identity}

| Variable | Default | Description |
|---|---|---|
| `tenant_id` | `demo` | Short suffix; `Ntfy_GKE` appends `-gke` internally so it can coexist with the Cloud Run variant. |
| `application_name` | `ntfy` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | Image version tag; `latest` maps to a pinned `v2.39.0` base. Pin `v2.x.y` in production. |

### Group 4 — Runtime & Scaling {#group-4--runtime--scaling}

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | `custom` builds the wrapper image via Cloud Build; `prebuilt` deploys an image directly. |
| `min_instance_count` | `1` | Minimum replicas (GKE has no scale-to-zero). |
| `max_instance_count` | `1` | **Keep at 1** — streams are pod-local with no shared broker. |
| `container_resources` | `{ cpu_limit="1000m", memory_limit="512Mi" }` | Per-pod CPU/memory. |
| `container_port` | `80` | ntfy listens on port 80. |
| `container_protocol` | `http1` | Set `h2c` for end-to-end HTTP/2 streaming. |
| `workload_type` | `Deployment` | With the disk (the default) the module uses a `StatefulSet`, whatever is set here. |
| `enable_cloudsql_volume` | `false` | Off — ntfy has no database. |
| `enable_image_mirroring` | `true` | Mirror the ntfy image into Artifact Registry. |

### Group 5 — Identity-Aware Proxy (IAP) {#group-5--identity-aware-proxy-iap}

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in. **Blocks unauthenticated publish/subscribe.** Needs `iap_oauth_client_id` / `_secret`. |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 6 — Environment Variables & Secrets {#group-6--environment-variables--secrets}

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra `NTFY_*` settings (e.g. `NTFY_BASE_URL`, `NTFY_AUTH_DEFAULT_ACCESS`). |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name (optional; none required). |

### Group 6 — GKE Cluster {#group-6--gke-cluster}

| Variable | Default | Description |
|---|---|---|
| `gke_cluster_name` | `""` | Leave empty to auto-discover the Services_GCP cluster. |
| `service_type` | `LoadBalancer` | How the Service is exposed. |
| `session_affinity` | `None` | Set `ClientIP` to pin a client's stream to one pod if you scale replicas. |

### Group 7 — StatefulSet (durable message history) {#group-7--statefulset-durable-message-history}

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | A disk of its own for the message cache, on by default. Not used when the shared disk is mounted at the same path (`enable_nfs = true`). |
| `stateful_pvc_size` | `10Gi` | Per-pod PVC storage size. |
| `stateful_pvc_mount_path` | `/var/cache/ntfy` | Mount path; matches `NTFY_CACHE_FILE`'s directory. |
| `stateful_pvc_storage_class` | `standard-rwo` | StorageClass for the PVC. |

### Group 9 — Reliability Policies {#group-9--reliability-policies}

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Minimum pods available during voluntary disruptions. |

### Group 10 — Observability & Health {#group-10--observability--health}

| Variable | Default | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/v1/health` | Startup probe. ntfy becomes healthy within seconds. |
| `health_check_config` | HTTP `/v1/health` | Liveness probe. |
| `uptime_check_config` | disabled | Optional Cloud Monitoring uptime check. |

### Group 13 / 14 — Filesystem & Cloud Storage {#group-13--14--filesystem--cloud-storage}

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | Enable to back the SQLite cache with NFS for durable history (alternative to a PVC). |
| `nfs_mount_path` | `/var/cache/ntfy` | NFS mount path. |
| `storage_buckets` | `[]` | Not required — ntfy uses no object storage. |

### Group 16 — Database Backend {#group-16--database-backend}

| Variable | Default | Description |
|---|---|---|
| `database_type` | `NONE` | ntfy has no external database; leave `NONE`. |
| `application_database_name` / `application_database_user` | `ntfy` | Inert unless an external database is deliberately enabled. |

### Group 15 — Redis Cache {#group-15--redis-cache}

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Not required — ntfy has no Redis dependency. |

### Group 19 — Custom Domain, Static IP & Networking {#group-19--custom-domain-static-ip--networking}

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Ingress for custom hostnames + managed certificate. |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |

All other inputs follow standard [App_GKE](App_GKE.md) behaviour.

---

## 5. Outputs {#5-outputs}

These values are returned on a successful deployment and are the quickest way to
locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach ntfy. |
| `database_instance_name` / `database_name` / `database_user` | Database identifiers — empty for the default `NONE` engine. |
| `database_password_secret` / `database_host` / `database_port` | Database endpoint fields — unused for `NONE`. |
| `storage_buckets` | Created Cloud Storage buckets (none by default). |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` / `db_import_job` | Names of any setup and import jobs (none by default). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD GitHub details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 6. Configuration Pitfalls & Sensible Defaults {#6-configuration-pitfalls--sensible-defaults}

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_GKE](App_GKE.md) foundation engine, which validates values *and combinations* at plan time — IAP with no OAuth credentials, `enable_cloudsql_volume = true` with `database_type = "NONE"`, `min_instance_count > max_instance_count`, `quota_memory_*` without binary units. The GKE variant's own `validation.tf` enforces these guards. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `stateful_pvc_enabled` / `enable_nfs` | Keep one of them on (the disk is on by default) | High | With both off, all messages are lost on every pod restart. |
| `stateful_pvc_mount_path` | `/var/cache/ntfy` | High | Mounting the PVC anywhere other than the `NTFY_CACHE_FILE` directory persists the wrong path and the cache stays ephemeral. |
| `max_instance_count` | `1` | High | Scaling beyond 1 splits subscribers across pods with no shared bus, so a message published to one pod is not delivered to subscribers on another. |
| `enable_cloudsql_volume` | `false` | High | Setting `true` with `database_type = "NONE"` starts an Auth Proxy sidecar with no instance to reach — rejected by the plan-time guard. |
| `session_affinity` | `ClientIP` if you scale | High | Without stickiness, a reconnecting subscriber lands on a different pod and misses cached messages held by the original pod. |
| `enable_iap` | only when auth-gated | High | IAP requires Google sign-in for every request, blocking unauthenticated publish/subscribe. |
| `min_instance_count` | `1` | High | GKE requires min ≥ 1; the validation guard rejects invalid values, and 0 would leave no pod to hold streams. |
| `NTFY_BASE_URL` | Actual external URL | Medium | Unset, attachment and web-push links resolve to the wrong host. |
| ntfy access control | Configure post-deploy | Medium | Left default, any client can publish to and subscribe from any topic on a public IP. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are bytes and block all pod scheduling in the namespace. |
| `enable_pod_disruption_budget` | `true` | Medium | Disabling allows GKE to evict all pods simultaneously during maintenance. |
| `application_version` | Pin `v2.x.y` in prod | Low | `latest` maps to a pinned base (`v2.39.0`); pin explicitly to control upgrades. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see **[App_GKE](App_GKE.md)**.
ntfy-specific application configuration shared with the Cloud Run variant is
described in **[Ntfy_Common](Ntfy_Common.md)**.

## Related guides {#related-guides}

- [Lab pratique : Ntfy sur GKE Autopilot](../labs/Ntfy_GKE.md) — déployez-le pas à pas, avec les écrans de la console et les commandes à chaque étape.
- [Ntfy sur Google Cloud Run](Ntfy_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Ntfy Common — Shared Application Configuration](Ntfy_Common.md) — la configuration partagée par les deux cibles de déploiement.
