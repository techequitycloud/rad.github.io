---
title: "App GKE Module \u2014 Configuration Guide"
description: "Configuration reference for deploying App on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# App GKE Module — Configuration Guide

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/App_GKE.png" alt="App GKE Module — Configuration Guide" style={{maxWidth: "100%", borderRadius: "8px"}} />

This guide describes every configuration variable available in the `App GKE` module, organized into functional groups. For each variable it explains the available options, the implications of each choice, and how to validate the resulting configuration in the Google Cloud Console or using `gcloud` and `kubectl` CLI commands.

---

## Deployed GCP Services

A fully configured `App GKE` deployment provisions and integrates the following GCP services:

- **GKE Autopilot** — Kubernetes cluster with automatic node management, Horizontal Pod Autoscaler (HPA), and optional Vertical Pod Autoscaler (VPA)
- **Kubernetes Deployments / StatefulSets** — Application workload controller with configurable replica scaling and rolling update strategy
- **Kubernetes Services** — Internal ClusterIP, external LoadBalancer, or NodePort exposure for the application
- **Cloud Build** — Container image build pipeline and CI/CD trigger connected to GitHub
- **Artifact Registry** — Container image repository with configurable cleanup policies and optional CMEK encryption
- **Cloud SQL** — PostgreSQL, MySQL, or SQL Server managed database instance with Cloud SQL Auth Proxy sidecar
- **Cloud Storage (GCS)** — Application buckets with optional GCS Fuse CSI Driver mounts inside pods
- **Cloud Filestore / NFS GCE VM** — Shared persistent NFS storage accessible by all pod replicas simultaneously
- **Secret Manager** — Secure storage for database passwords, GitHub tokens, and application secrets; injected into pods via the Secrets Store CSI Driver
- **Workload Identity** — Keyless GCP authentication for pods using projected service account tokens (no key files)
- **Cloud Monitoring** — Uptime checks, alert policies, and notification channels for `support_users`
- **Cloud Deploy** *(optional)* — Multi-stage progressive delivery pipeline with promotion gates and optional manual approvals
- **Cloud Armor** *(optional)* — WAF security policy attached to the GKE Gateway backend
- **Identity-Aware Proxy** *(optional)* — Google-identity authentication enforced at the Gateway layer
- **Certificate Manager** *(optional)* — Google-managed SSL certificates for custom domains via the GKE Gateway API
- **VPC Service Controls** *(optional)* — API perimeter restricting access to GCP services to within-VPC and approved identities

---

## Prerequisites

Before deploying App GKE:

1. **GCP project** with billing enabled.
2. **Services GCP module** (provides shared clusters, shared Cloud SQL, shared NFS, and shared Artifact Registry). You do not need to deploy this yourself first — the platform auto-provisions it before your deployment if it doesn't already exist in the target project. App GKE can also operate in fully inline self-contained mode without Services GCP (`require_services_gcp_module = false`), but every deployment then provisions its own VPC, GKE cluster, NFS VM, and Cloud SQL instance.
3. **IAM permissions**: The deploying service account requires broad project-level permissions (Project Editor or equivalent) to create GKE namespaces, Cloud SQL users, GCS buckets, and Secret Manager secrets.
4. **Secret Manager secrets** referenced in `secret_environment_variables` must exist before deployment — the deployment fails if a referenced secret is absent.
5. For **CI/CD** (`enable_cicd_trigger = true`): a GitHub repository and either a GitHub Personal Access Token (scopes: `repo`, `admin:repo_hook`) or a GitHub App installation ID.
6. For **IAP** (`enable_iap = true`): a pre-created OAuth 2.0 client (client ID and secret) from **APIs & Services → Credentials** and an OAuth consent screen configured.
7. For **backup import** (`enable_backup_import = true`): the backup file must be uploaded to the GCS backup bucket before deployment.

---

## Finding Your Site's Names

Every site gets its own names, so several can live in one project. The guides of the
individual apps write them as `<service-name>`, `SERVICE_NAME` and so on. All of them
are in the deployment's [Outputs](#outputs); from the command line:

```bash
kubectl get pods -A -l app=APPLICATION_NAME      # its namespace and pods
kubectl get deploy,sts,svc,cronjob,job -n NAMESPACE
gcloud secrets list --project=PROJECT_ID --filter="name~APPLICATION_NAME"
```

| Name | What it is | Example (`vikunja`, tenant `demo`) |
|---|---|---|
| Service name | `application_name` + `tenant_id` + a short code (output `service_name`) | `vikunjademo1a2b3c4d` |
| Namespace | the service name, unless `namespace_name` is set (output `namespace`) | `vikunjademo1a2b3c4d` |
| Workload | a Deployment or a StatefulSet with the service name. An app that keeps its data on its own disk is a StatefulSet: write `statefulset/` instead of `deploy/` | `statefulset/vikunjademo1a2b3c4d` |
| Container | `application_name`; next to it `cloud-sql-proxy` when the site reaches its database through the proxy (`enable_cloudsql_volume`) | `vikunja` |
| Label `app` | `application_name`, **not** the service name | `app=vikunja` |
| Additional services | service name + `-` + their name; label `component=` their name | `…-redis`, `component=redis` |
| Jobs and CronJobs | service name + `-` + the job's name (output `initialization_jobs`) | `vikunjademo1a2b3c4d-db-init` |
| Database and its user | normally the service name (outputs `database_name`, `database_user`, where the app lists them) | `vikunjademo1a2b3c4d` |
| Database password | a secret (output `database_password_secret`, or the list above) | `secret-cloudsql-…-vikunjademo1a2b3c4d` |
| Other secrets | `secret-` + output `resource_prefix` + `-` + `application_name` + `-` + the purpose | `secret-demo1a2b3c4d-vikunja-jwt-secret` |
| Buckets | `gcs-` + service name + `-` + the purpose (output `storage_buckets`) | `gcs-…-data` |

- **Web address.** App GKE makes a Gateway with routes, or without one a Service of type LoadBalancer; never an Ingress: `kubectl get gateway,httproute,svc -n NAMESPACE`.
- **File server.** By default a virtual machine: `gcloud compute instances list --filter="name~nfs"`. `gcloud filestore instances list` shows something only when Filestore was chosen.
- **Redis.** By default it runs on that same machine, is reachable only inside the network, and asks for a password; `gcloud redis instances list` is then empty. To see whether it answers (`NOAUTH` or `PONG` both mean yes; the address is `REDIS_HOST` in the pod):

  ```bash
  kubectl run redis-check --rm -i --restart=Never --image=redis:8 -n NAMESPACE -- redis-cli -h REDIS_HOST ping
  ```

- **Running SQL.** The database has only a private address, so `gcloud sql connect` cannot reach it. Use **Cloud SQL → your instance → Cloud SQL Studio** in the console, or a temporary pod. Studio needs the role Cloud SQL Studio User (`roles/cloudsql.studioUser`) or equal rights; on MySQL `root` cannot sign in there, so use the site's own user. The pod, for PostgreSQL:

  ```bash
  gcloud sql instances describe INSTANCE_NAME --format="value(ipAddresses[0].ipAddress)"   # DB_ADDRESS
  kubectl run sql --rm -it --restart=Never --image=postgres:17 -n NAMESPACE -- bash
  # in the pod; it asks for the password from the secret above:
  psql "host=DB_ADDRESS user=DATABASE_USER dbname=DATABASE_NAME sslmode=require"
  ```

  For MySQL:

  ```bash
  kubectl run sql --rm -it --restart=Never --image=mysql:8.4 -n NAMESPACE -- bash
  # in the pod:
  mysql -h DB_ADDRESS -u DATABASE_USER -p DATABASE_NAME
  ```

  Everything shown in such a session is also written to the pod's log. Look before you change: this is the live database.

---

## Group 0 — Module Metadata & Platform Wiring

These variables are consumed by the deployment platform rather than by the Terraform resources themselves. `explicit_secret_values` and `scripts_dir` are populated by an Application (wrapper) module — such as `Ghost_GKE` — that calls `App_GKE` as a child module; they should be left at their empty defaults when deploying `App_GKE` standalone.

| Variable | Type | Default | Description |
|---|---|---|---|
| `module_description` | `string` | *(module blurb)* | Human-readable description of the module's purpose, shown in the platform UI. Metadata only — do not modify unless customising the module for a fork. |
| `module_documentation` | `string` | `"https://docs.radmodules.dev/docs/modules/App_GKE"` | Link to the external documentation for this module, shown in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `list(string)` | `["Services_GCP"]` | Other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. |
| `module_services` | `list(string)` | `["GKE Autopilot", …]` | GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. |
| `credit_cost` | `number` | `0` | Platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. |
| `require_credit_purchases` | `bool` | `false` | When `true`, the module fee can be paid only from purchased credits (subscription or top-up), not from free awarded or event credits. |
| `enable_purge` | `bool` | `true` | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. Set `false` to retain resources after the module is removed, protecting against accidental data loss. Metadata only. |
| `public_access` | `bool` | `true` | Controls whether this module is publicly listed in the platform catalogue. Metadata only. |
| `require_services_gcp_module` | `bool` | `true` | When `true`, the deployment fails at plan time with a clear error if no `Services_GCP`-managed VPC network is detected in the project. `false` allows a standalone deployment with inline prerequisite resources. The application modules pass it on, except PeerTube, Plain Ledger, RadFarm, STL and the Sample application, which need `Services GCP`. With its own cluster the first installation takes two runs: the first makes the cluster, the second the application. |
| `shared_users` | `list(string)` | `[]` | Users who can view and deploy this module regardless of the `public_access` setting. |
| `technical_support_users` | `list(string)` | `[]` | Users responsible for providing technical support for this module. The deployment portal routes support requests to these addresses. Metadata only. |
| `resource_creator_identity` | `string` | `"rad-module-creator@YOUR_PLATFORM_PROJECT.iam.gserviceaccount.com"` | Service account used by Terraform to create and manage resources. Override with a project-specific service account for production deployments. Only the `App_GKE` foundation signs in as this account. The application's own resources and lookups use the account that runs the deployment, so that account needs the same rights in the project; naming another account here does not replace them. |
| `impersonation_service_account` | `string` | `""` | Service account to impersonate when shell scripts (discovery, image mirroring, NFS setup) call GCP APIs. Leave empty to use the account that runs the deployment. That account needs rights in the project in either case. |
| `job_execution_wait_timeout` | `number` | `900` | Maximum seconds a deployment waits for the database setup (`db-create`) job to complete before aborting, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. |
| `explicit_secret_values` | `map(string)` | `{}` | Raw secret values provided directly by a wrapper module. Keys must match entries in `secret_environment_variables`. When provided, the plan-time Secret Manager data source lookup is skipped for these keys, allowing the first apply to succeed before the secrets exist. |
| `scripts_dir` | `string` | `""` | Directory containing initialisation and utility scripts. Defaults to the module's built-in scripts directory when left blank. Override when a wrapper module supplies custom scripts. |
| `requires_services` | `object` | `{ create_postgres = true, create_network_filesystem = true, create_google_kubernetes_engine = true, … }` | Explicit map of the Services GCP-provisioned resources this module needs. The platform reads this map — not `module_services`, which is a human-readable list for the deployment-confirmation UI — to decide which Services GCP `create_*` toggles must be enabled when auto-provisioning or updating the shared Services GCP deployment for the destination project. Keys mirror Services GCP's own boolean variable names 1:1: `create_postgres`, `create_mysql`, `create_redis`, `create_network_filesystem`, `create_filestore_nfs`, `create_google_kubernetes_engine`, `create_firestore`, `enable_alloydb`. `create_redis` and `create_filestore_nfs` default to `false` because the automated deployment path uses the Compute Engine NFS+Redis VM (`create_network_filesystem`); managed Memorystore/Filestore is a manual post-deployment optimisation. |

---

## Group 1 — Project & Identity

These variables establish the GCP project context. They must be configured correctly before any deployment can succeed.

| Variable | Type | Default | Description |
|---|---|---|---|
| `project_id` | `string` | *(required)* | The GCP project ID where all resources are provisioned. All resource names, IAM bindings, and API calls are scoped to this project. Must be 6–30 lowercase characters starting with a letter. |
| `region` | `string` | `"us-central1"` | GCP region used when no Services GCP subnet mapping can be auto-discovered. Override for deployments outside `us-central1`. |

### Exploring in GCP — Group 1

**Google Cloud Console:**
- **Project confirmation:** The project name and ID are shown in the top navigation bar. Navigate to **Home → Dashboard** to confirm you are in the correct project.
- **GKE cluster region:** Navigate to **Kubernetes Engine → Clusters** to confirm the cluster region matches the expected deployment region.

**gcloud CLI:**
```bash
# Confirm the project exists and is active
gcloud projects describe PROJECT_ID

# List GKE clusters in the project
gcloud container clusters list --project=PROJECT_ID \
  --format="table(name,location,status,currentNodeCount)"
```

---

## Group 2 — Deployment Identity

These variables define the deployment environment suffix and shared notification settings applied across all resources.

| Variable | Type | Default | Description |
|---|---|---|---|
| `tenant_id` | `string` | `"demo"` | Short identifier appended to resource names (e.g. Kubernetes namespace, secrets, SQL instance) to distinguish this deployment from others in the same project. Use `prod`, `staging`, `dev`, or a tenant identifier. **Never change after initial deployment** — it is baked into every resource name. |
| `support_users` | `list(string)` | `[]` | Email addresses of recipients of Cloud Monitoring alert notifications (uptime failures, alert policy breaches). Adding addresses here does not grant any GCP IAM permissions. |
| `resource_labels` | `map(string)` | `{ env = "dev" }` | Key-value labels applied to all GCP resources created by this module. Use for cost attribution, environment tagging, and organisational policy enforcement. |

### Exploring in GCP — Group 2

**Google Cloud Console:**
- **Kubernetes namespace:** Navigate to **Kubernetes Engine → Workloads** and filter by namespace to find the namespace (by default it has the same name as the service, output `namespace`).
- **Labels:** Navigate to any resource (e.g. **Cloud Storage → Buckets → *your bucket*** → **Configuration**) to verify labels.
- **Monitoring notification channels:** Navigate to **Monitoring → Alerting → Notification channels** to confirm support user email addresses are registered.

**gcloud CLI:**
```bash
# List Kubernetes namespaces on the cluster
kubectl get namespaces --show-labels

# List Cloud Monitoring notification channels
gcloud beta monitoring channels list --project=PROJECT_ID \
  --format="table(displayName,type,labels.email_address)"
```

---

## Group 3 — Application Identity

These variables define the identity of the application being deployed. They control how the application is named across GCP services and Kubernetes resources.

| Variable | Type | Default | Description |
|---|---|---|---|
| `application_name` | `string` | `"gkeapp"` | Internal identifier for the application. Used as the base name for the Kubernetes Deployment, namespace, Artifact Registry repository, and Secret Manager secrets. Must start with a lowercase letter, 1–20 characters. **Never change after initial deployment.** |
| `application_display_name` | `string` | `"App_GKE Application"` | Human-readable name shown in the platform UI and monitoring dashboards. Can be updated freely at any time without affecting resource names. |
| `application_description` | `string` | `"App_GKE Custom Application…"` | Brief description of the application's purpose. Populated into Kubernetes deployment annotations and platform documentation. |
| `application_version` | `string` | `"1.0.0"` | Version tag applied to the container image and used for deployment tracking. Incrementing this value triggers a new image build and rollout when `container_image_source` is `custom`. For images that are built or mirrored, the pods name the image by its digest (`…@sha256:…`), not by this tag, so a restart after a rejected or failed update starts the version that was running before. With `enable_cicd_trigger = true` the pipeline sets the image and the tag is used. If the image is no longer in Artifact Registry, the plan stops with a message; choose another version to build it again. |

### Exploring in GCP — Group 3

**Google Cloud Console:**
- **Deployment name:** Navigate to **Kubernetes Engine → Workloads** to confirm the deployment is listed with the expected name derived from `application_name`.
- **Artifact Registry repository:** Navigate to **Artifact Registry → Repositories** to confirm a repository named after `application_name` exists.
- **Image versions:** Click the repository to view all tagged image versions.

**gcloud CLI:**
```bash
# Confirm the Kubernetes Deployment exists
kubectl get deployment APPLICATION_NAME -n NAMESPACE

# List tagged images for the application in Artifact Registry
gcloud artifacts docker images list \
  REGION-docker.pkg.dev/PROJECT_ID/APPLICATION_NAME \
  --include-tags \
  --format="table(image,tags,createTime)"

# List Secret Manager secrets associated with the application
gcloud secrets list --project=PROJECT_ID \
  --filter="name:APPLICATION_NAME" \
  --format="table(name,createTime)"
```

---

## Group 4 — Runtime & Scaling

> **Choosing runtime & scaling.** **Image source:** `"custom"` builds from your repo via Cloud Build (needs the GitHub connection); `"prebuilt"` deploys an existing image URI and *requires* `container_image` (enforced at plan time). **Scaling:** on Autopilot you pay per pod resource request, so `min_instance_count`/`max_instance_count` (the HPA bounds — min must not exceed max, enforced) directly drive both availability and cost; set `min` ≥ 1 for latency-sensitive services, and size `container_resources` to real usage since Autopilot bills the request, not the node. **Workload shape** is decided in Groups 6–7: a stateless `Deployment` scales horizontally and freely; a `StatefulSet` (auto-selected by `stateful_pvc_enabled`) gives stable identity + per-pod persistent storage but constrains scaling — choose it only when the workload genuinely needs stable storage or identity.

These variables control how the application container is sourced, built, deployed, and scaled on GKE Autopilot.

| Variable | Type | Default | Description |
|---|---|---|---|
| `deploy_application` | `bool` | `true` | When `true`, the Kubernetes workload is deployed. Set to `false` to provision supporting infrastructure (VPC, database, storage) without deploying the application container. Useful for staged rollouts or infrastructure-first workflows. On an installed site it takes the application away and keeps the data: the namespace with its disks, the address with its certificates, the database and the buckets stay, and `true` brings the application back. After that a site needs about 8 minutes until it answers again, some of it after the update has ended (two measurements); until then visitors see errors. The kept address costs a little while the site is off. With Cloud Deploy, every stage keeps its disks and its database as well; after `true` the first stage comes back by itself, and each later stage with the next promotion to it. While a site is off, neither it nor its stages get a nightly backup; the last backups stay, because the nightly job is what removes old ones. A site with a cluster of its own refuses it. |
| `container_image_source` | `string` | `"custom"` | Determines how the container image is sourced. `prebuilt` deploys an existing image URI directly; `custom` uses Cloud Build to build the image from source. |
| `container_image` | `string` | `""` | Full URI of the container image to deploy. Required when `container_image_source` is `prebuilt` or `enable_image_mirroring` is `true`. Examples: `us-docker.pkg.dev/my-project/my-repo/app:v1.0`, `nginx:latest`. |
| `container_build_config` | `object` | `{ enabled = true }` | Cloud Build configuration when `container_image_source` is `custom`. Key fields: `enabled`, `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `enable_image_mirroring` | `bool` | `true` | Mirrors the container image from its source registry into Artifact Registry before deployment. Strongly recommended for external public images to avoid rate limits and enforce provenance. |
| `min_instance_count` | `number` | `1` | Minimum number of pod replicas to keep running at all times (HPA `minReplicas`). Set to `0` for scale-to-zero (not recommended for latency-sensitive production workloads). |
| `max_instance_count` | `number` | `3` | Maximum number of pod replicas allowed to run concurrently (HPA `maxReplicas`). Acts as a cost ceiling. Ensure `max × connections_per_pod` does not exceed Cloud SQL `max_connections`. |
| `container_port` | `number` | `8080` | TCP port the application listens on inside the container. The Kubernetes Service routes all traffic to this port. Must exactly match the port your application server binds to. |
| `container_protocol` | `string` | `"http1"` | HTTP protocol version for the Kubernetes Service backend. `http1` is standard HTTP/1.1; `h2c` is HTTP/2 cleartext (required for gRPC). When `h2c` is set, the Service port advertises `appProtocol: kubernetes.io/h2c`. |
| `container_resources` | `object` | `{ cpu_limit = "1000m", memory_limit = "512Mi" }` | CPU and memory resource requests and limits for the container. GKE Autopilot bills by requested resources — set accurate requests. Accepts Kubernetes quantity notation (`1000m`, `512Mi`, `1Gi`). Optional fields: `cpu_request`, `mem_request`, `ephemeral_storage_limit`, `ephemeral_storage_request`. A changed size is applied at the next update and restarts the app. Autopilot may round it up. |
| `timeout_seconds` | `number` | `300` | Maximum duration in seconds the load balancer waits for a backend pod response before returning a 504 timeout. Valid range: 0–3600. |
| `enable_vertical_pod_autoscaling` | `bool` | `false` | Enables Vertical Pod Autoscaling (VPA), which automatically adjusts CPU and memory requests based on observed usage. Recommended for GKE Autopilot where accurate requests reduce cost. Do not combine with HPA on the same CPU/memory metric. |
| `enable_cloudsql_volume` | `bool` | `true` | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod, exposing the database on `127.0.0.1` via a Unix socket. The secure recommended path for Cloud SQL connectivity. |
| `cloud_sql_proxy_version` | `string` | `"2-alpine"` | Version tag for the Cloud SQL Auth Proxy sidecar image. Pin to a digest for immutable deployments. The proxy image is mirrored into Artifact Registry automatically. |
| `cloudsql_volume_mount_path` | `string` | `"/cloudsql"` | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. Your application's database connection string must reference this path. |
| `service_annotations` | `map(string)` | `{}` | Custom annotations applied to the Kubernetes Service resource. Use for advanced GKE or load balancer configuration not exposed as first-class settings. |
| `service_labels` | `map(string)` | `{ env = "dev" }` | Custom labels applied specifically to the Kubernetes Service resource, in addition to `resource_labels`. |
| `deployment_timeout` | `number` | `1800` | Maximum seconds the platform waits for the Kubernetes Deployment or StatefulSet rollout to complete during deployment. Increase for clusters that pull large images or pods with long startup times. |

### Exploring in GCP — Group 4

**Google Cloud Console:**
- **Deployment & scaling:** Navigate to **Kubernetes Engine → Workloads → *your deployment*** to view the deployment, its replica count, and HPA configuration.
- **Container image:** In the workload details, select the **YAML** tab to view the container spec including the image URI and resource limits.
- **Artifact Registry images:** Navigate to **Artifact Registry → Repositories → *application_name*** to view available image tags.
- **HPA status:** Navigate to **Kubernetes Engine → Workloads** and look for `HorizontalPodAutoscaler` resources in the same namespace.

**gcloud CLI / kubectl:**
```bash
# Describe the Kubernetes Deployment
kubectl describe deployment APPLICATION_NAME -n NAMESPACE

# View HPA configuration and current replica counts
kubectl get hpa -n NAMESPACE

# Describe the HPA for scaling details
kubectl describe hpa APPLICATION_NAME -n NAMESPACE

# List pod resource requests/limits
kubectl get pods -n NAMESPACE -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[*].resources.requests.cpu,\
MEM_REQ:.spec.containers[*].resources.requests.memory,\
CPU_LIM:.spec.containers[*].resources.limits.cpu,\
MEM_LIM:.spec.containers[*].resources.limits.memory"

# List container images in Artifact Registry
gcloud artifacts docker images list \
  REGION-docker.pkg.dev/PROJECT_ID/APPLICATION_NAME \
  --include-tags --format="table(image,tags,createTime)"
```

---

## Group 5 — Environment Variables & Secrets

**Which secrets the running application gets.** The containers of the application get the application's own secrets and its
database password. They do not get the root password of the database server, and not the secrets that only a setup job needs
(for example the first administrator's password): those go to the jobs that create the database, back it up, restore it and
rotate passwords. An application that needs such a secret while it runs must name it among its own secrets.

Before this change every GKE deployment with a database had the root password of the shared database server in its container,
as a variable and as a file. If you think one of your GKE applications was broken into before you updated it, change the root
password of the database server (Cloud SQL console, user `postgres` or `root`) and store the new value as a new version of the
secret `secret-<instance>-root-password`. There is no automatic rotation of the root password.

The jobs of the app run as an account of their own (`jobs-sa-<tenant>`, Kubernetes account `<prefix>-jobs`), and only that account
may read the root password in Secret Manager. Update the apps before `Services_GCP`: see
[Services_GCP](Services_GCP.md), "Upgrading: jobs have an account of their own".

These variables control how configuration and sensitive credentials are delivered to running pods.

| Variable | Type | Default | Description |
|---|---|---|---|
| `environment_variables` | `map(string)` | `{}` | Plain-text environment variables injected into the GKE pod at runtime. Use for non-sensitive configuration such as feature flags, log levels, or API endpoints. Never store passwords or tokens here. |
| `secret_environment_variables` | `map(string)` | `{}` | Secret Manager secret references injected as environment variables into the pod via Kubernetes `valueFrom`. Map key is the environment variable name; map value is the Secret Manager secret name. The plaintext value is never stored in configuration or state. |
| `secret_rotation_period` | `string` | `"2592000s"` | How frequently Secret Manager publishes a rotation notification via Pub/Sub. Specified in seconds with an `s` suffix (e.g. `"2592000s"` for 30 days). Does not automatically rotate the secret — a rotation handler must be implemented separately. |
| `secret_propagation_delay` | `number` | `30` | Seconds to wait after a secret is created or updated before proceeding. Allows Secret Manager global replication to complete before pods attempt to read the secret value. Increase if deployments fail with secret-not-found errors. |

> **Which visitor is it?** Behind Google's front ends every request reaches the app from a Google address; the visitor's own address stands in `X-Forwarded-For`. An app that counts wrong passwords per address must know this, or one person locks the sign-in for everybody. Write one of these placeholders into the setting that the app has for it: `$(VISITOR_PROXIES)` (the addresses whose headers count, as a list with commas), `$(VISITOR_HOPS)` (how many entries at the end of the header Google wrote: 2 with the Gateway, 0 without), or `$(VISITOR_HOPS_PLUS_ONE)` for an image with a web server of its own in front. The module fills them in and includes the load balancer's own address. Never let an app trust every proxy (`*`, `true`): a visitor could then make an address up.

### Exploring in GCP — Group 5

**Google Cloud Console:**
- **Kubernetes Secret contents (CSI):** Navigate to **Kubernetes Engine → Workloads → *your deployment* → YAML** to view the `env` and `envFrom` blocks showing secret references.
- **Secret Manager secrets:** Navigate to **Security → Secret Manager** to view all secrets, their versions, rotation schedules, and access policies.
- **Secret IAM access:** In Secret Manager, click a secret → **Permissions** to confirm the GKE workload service account has `Secret Accessor` permissions. The account has no project-level Secret Manager role: this module grants it each secret the SecretSync reads (the application's secrets, secrets named only in an initialization job's `secret_env_vars`, and each Cloud Deploy stage's DB password), and `Services GCP` grants the Cloud SQL root password.

**gcloud CLI / kubectl:**
```bash
# View environment variables on a running pod
kubectl exec -n NAMESPACE POD_NAME -- env | sort

# List Kubernetes Secrets in the namespace
kubectl get secrets -n NAMESPACE

# List Secret Manager secrets for the application
gcloud secrets list --project=PROJECT_ID \
  --filter="name:APPLICATION_NAME" \
  --format="table(name,createTime)"

# View the rotation config for a specific secret
gcloud secrets describe SECRET_NAME \
  --project=PROJECT_ID --format="yaml(rotation,labels)"

# Confirm the GKE workload SA has Secret Accessor access
gcloud secrets get-iam-policy SECRET_NAME \
  --project=PROJECT_ID \
  --format="table(bindings.role,bindings.members)"
```

---

## Group 6 — GKE Backend Config

These variables control how the application is exposed within the Kubernetes cluster and how it is wired to the GKE cluster and network.

| Variable | Type | Default | Description |
|---|---|---|---|
| `gke_cluster_name` | `string` | `""` | Name of the GKE cluster to deploy into. Leave empty to auto-discover a Services GCP-managed cluster using `gke_cluster_selection_mode`. |
| `gke_cluster_selection_mode` | `string` | `"primary"` | Strategy for selecting the target GKE cluster when `gke_cluster_name` is not set. `primary` targets the first discovered Services GCP-managed cluster; `round-robin` distributes across multiple clusters; `explicit` requires `gke_cluster_name` to be set. Not shown in the form: this setting has no effect; the platform finds the cluster by itself. |
| `namespace_name` | `string` | `""` | Kubernetes namespace in which to deploy the application resources. Leave empty to auto-generate from `application_name` and `tenant_id`. An installed site keeps its name: an update that changes `namespace_name`, `application_name`, `tenant_id` or the project stops in the plan, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `workload_type` | `string` | `null` | Kubernetes workload controller. `Deployment` for stateless applications; `StatefulSet` for applications requiring stable network identities or persistent per-pod storage. Defaults to `Deployment` when null. Setting `stateful_pvc_enabled = true` automatically resolves to `StatefulSet`. |
| `service_type` | `string` | `"LoadBalancer"` | Kubernetes Service type. `LoadBalancer` provisions a GCP load balancer with an external IP; `ClusterIP` for internal-only access; `NodePort` exposes on a static port across all nodes. While a Gateway is in use (custom domain, CDN or Cloud Armor), `LoadBalancer` is created as `ClusterIP` so the Gateway — with any IAP or Cloud Armor on it — is the only public entry. |
| `service_port` | `number` | `80` | Port exposed on the Kubernetes Service (the port clients connect to). Set to match the application's native port when clients must connect on that specific port. |
| `extra_service_ports` | `list(object)` | `[]` | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod (for example ClickHouse, which serves HTTP on `8123` while its native protocol is on `9000`). Each entry defines `name`, `port`, optional `target_port` (defaults to `port`), and optional `protocol` (defaults to `TCP`). Names must be unique — Kubernetes requires a distinct name for every port in a multi-port Service, and this is enforced at plan time. Purely additive: the empty default renders exactly the same Service as before. |
| `session_affinity` | `string` | `"ClientIP"` | Session affinity mode for the Kubernetes Service. `ClientIP` routes all requests from the same client IP to the same pod (useful for stateful applications). `None` distributes requests across all pods. |
| `preserve_client_ip` | `bool` | `false` | Shows the application the visitor's own address when it is reached through a plain `LoadBalancer`. With `false` it sees the address of a cluster machine, so all visitors share a few addresses and one person's wrong passwords can block sign-in for everybody. Switching it on interrupted a test site for 132 seconds, once; after that an update that moves the pod to another machine interrupted it for 11 to 16 seconds. While a Gateway is in use (custom domain, CDN or Cloud Armor) the application has the visitor's address without this setting. |
| `enable_network_segmentation` | `bool` | `false` | Creates Kubernetes NetworkPolicy resources to restrict pod-to-pod ingress and egress. Limits blast radius for compromised workloads. Requires GKE cluster to have network policy enforcement enabled. Enable only after mapping all inter-namespace traffic flows. |
| `configure_service_mesh` | `bool` | `false` | Enables Istio service mesh injection for the application namespace by adding the `istio-injection: enabled` label. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `enable_multi_cluster_service` | `bool` | `false` | Intended to enable GKE Multi-Cluster Services (MCS) for cross-cluster service discovery within a GKE Fleet. Note: the ServiceExport resource is not currently created by this module — this variable has no effect on deployment in the current version. |
| `termination_grace_period_seconds` | `number` | `60` | Seconds Kubernetes waits after sending SIGTERM before forcibly terminating the container with SIGKILL. Increase for applications that need time to finish in-flight requests or flush data. Valid range: 0–3600. An app behind the Gateway whose new pod starts before the old one stops (`RollingUpdate`) gets two more times, so that a restart does not interrupt it: the new pod must be up for 120 seconds, until the load balancer has accepted it, before the old one stops, and the old pod then keeps answering for 30 seconds. An update takes that much longer. The 30 seconds need the `sleep` command in the image. They are added to this value. |
| `prereq_gke_subnet_cidr` | `string` | `"10.201.0.0/24"` | CIDR range for the inline GKE subnet created when a Services GCP VPC exists but no GKE cluster is present. Must not overlap with other subnets. For more than one GKE application in a network, first create the shared cluster with Services_GCP: most applications cannot set this range, so a second own cluster would fail on it. **Never change after the inline GKE cluster is created.** |
| `prereq_subnet_cidr_override` | `string` | `""` | Override for the inline VPC primary subnet CIDR. When empty, a unique `/24` is derived per deployment. Pin to the previously-applied value on existing deployments to avoid subnet replacement. |
| `prereq_gke_pod_cidr_override` | `string` | `""` | Override for the inline GKE cluster's pod secondary range CIDR. Pin to the previously-applied value on existing deployments to avoid GKE cluster replacement. |
| `prereq_gke_service_cidr_override` | `string` | `""` | Override for the inline GKE cluster's service secondary range CIDR. Pin to the previously-applied value on existing deployments to avoid GKE cluster replacement. |
| `prereq_gke_master_cidr_override` | `string` | `""` | Override for the inline GKE cluster's control-plane private `/28`. When empty, the foundation derives a unique `/28` per deployment from the random deployment ID inside `172.16.0.0/12` — a different RFC1918 block from the subnet/pod/service ranges above, so it can never collide with them. Pin to the previously-applied value on existing deployments to avoid GKE cluster replacement. |

#### Inline GKE clusters always run private nodes

The inline GKE Autopilot cluster is created with `private_cluster_config { enable_private_nodes = true }`, which is **not** optional and has no variable to disable it. RAD-managed projects enforce a `constraints/compute.vmExternalIpAccess` DENY organization policy; without private nodes, GKE attempts to assign external IPs to its nodes, node creation fails with `Constraint constraints/compute.vmExternalIpAccess violated`, and the cluster is left stuck in `ERROR`.

Only the **nodes** are private. `enable_private_endpoint` is deliberately left at its default (`false`), so the control plane keeps its public endpoint — Cloud Build and other out-of-VPC tooling connect to it directly. The control plane's own private range comes from `prereq_gke_master_cidr_override` (or the derived `/28` above).

### Exploring in GCP — Group 6

**Google Cloud Console:**
- **GKE cluster:** Navigate to **Kubernetes Engine → Clusters** to confirm the target cluster and its configuration.
- **Kubernetes namespace:** Navigate to **Kubernetes Engine → Workloads** and filter by namespace.
- **Kubernetes Service:** Navigate to **Kubernetes Engine → Services & Ingress** to view the Service type, external IP, and port mapping.
- **NetworkPolicies:** Navigate to **Kubernetes Engine → Workloads** and look for NetworkPolicy resources in the namespace.

**kubectl:**
```bash
# Confirm the namespace exists with correct labels
kubectl get namespace NAMESPACE --show-labels

# Describe the Kubernetes Service (type, IP, ports)
kubectl describe service APPLICATION_NAME -n NAMESPACE

# List all Services in the namespace
kubectl get services -n NAMESPACE

# Check for NetworkPolicies
kubectl get networkpolicies -n NAMESPACE

# Describe a NetworkPolicy to review ingress/egress rules
kubectl describe networkpolicy -n NAMESPACE

# Check service mesh injection label
kubectl get namespace NAMESPACE -o jsonpath='{.metadata.labels}'
```

---

## Group 7 — StatefulSet / PVC

> **Choosing StatefulSet vs Deployment.** Setting `stateful_pvc_enabled = true` is the single switch: it **auto-resolves the workload to a `StatefulSet`** (you do not also set `workload_type` — pairing it with `workload_type = "Deployment"` is rejected at plan time) and gives each replica a stable network identity plus its own PersistentVolumeClaim that survives reschedules. Use it for databases-in-cluster, brokers, or anything needing stable per-pod storage. For stateless web/API workloads leave it off — a `Deployment` scales more freely and has no PVC lifecycle to manage. When enabled, `stateful_pvc_size` and `stateful_pvc_mount_path` are required (enforced). Note shared-across-pods storage is a *different* need — use NFS (Group 13), not per-pod PVCs.

These variables configure persistent storage for StatefulSet workloads. Each pod replica receives its own isolated PersistentVolumeClaim (PVC) for stable, per-pod storage.

| Variable | Type | Default | Description |
|---|---|---|---|
| `stateful_pvc_enabled` | `bool` | `null` | Enables PersistentVolumeClaim templates in the StatefulSet spec so each pod replica receives its own isolated PVC. Setting this to `true` automatically resolves `workload_type` to `StatefulSet`. Setting `workload_type = "Deployment"` alongside this fails at plan time. It is refused when a bucket volume is called `data`, the name of the disk (Mealie and Tandoor have one): see below the table. |
| `stateful_pvc_size` | `string` | `null` | Storage size for each PVC provisioned by the StatefulSet. Each pod receives a PVC of this size. Example: `"20Gi"`. On an existing site a larger size is given to the disk during the update, without a restart and without loss; a disk cannot shrink, so a smaller size stops in the plan. Pods added later by the autoscaler start with the size of the installation. With Cloud Deploy the size of existing disks does not change. |
| `stateful_pvc_mount_path` | `string` | `null` | Filesystem path inside each pod container where the per-pod PVC is mounted. The application reads and writes persistent data to this path. Example: `"/var/lib/data"`. |
| `stateful_pvc_storage_class` | `string` | `null` | Kubernetes StorageClass for StatefulSet PVCs. Leave null to use the cluster's default StorageClass. For GKE Autopilot, `standard-rwo` (Balanced PD, ReadWriteOnce) is the default. Fixed when the site is made: a later change is ignored for an existing site. Do not use `standard` (no snapshot, so no backup); for a hard disk use `rad-hdd-rwo`, which the module makes. |
| `stateful_headless_service` | `bool` | `null` | Creates a headless Kubernetes Service (`clusterIP: None`) alongside the StatefulSet, giving each pod a stable DNS entry (e.g. `pod-0.service.namespace.svc.cluster.local`). Required for leader-follower or peer-discovery applications. |
| `stateful_pod_management_policy` | `string` | `null` | Controls pod creation and deletion order. `OrderedReady` starts/stops pods sequentially (required for leader-follower). `Parallel` starts all pods simultaneously for faster scaling. Defaults to `OrderedReady`. |
| `stateful_update_strategy` | `string` | `null` | Update strategy for the StatefulSet. `RollingUpdate` replaces pods one at a time when the template changes. `OnDelete` updates pods only when they are manually deleted. Defaults to `RollingUpdate`. |
| `stateful_fs_group` | `number` | `0` | GID set as the pod-level `fsGroup` in the StatefulSet security context. Kubernetes chowns the PVC mount to this GID on attach, granting the application process write access when it runs as a non-root UID. Set to `0` to leave `fsGroup` unset. |

**A disk and a bucket volume with one name.** The disk is always called `data`. When a bucket volume has that name too, Kubernetes uses the disk in both places and reports nothing: the files in the bucket seem to be gone, and new files are on the disk only. The update refuses this setting. A site that already runs this way goes on running; before its next update, bring the files together, then switch the disk off:

1. Stop using the application, so that no file is written during the copy.
2. Copy the files from the disk (`DIRECTORY` is where the application keeps them: `/app/data` for Mealie, `/opt/recipes/mediafiles` for Tandoor): `kubectl cp -n NAMESPACE -c CONTAINER POD:DIRECTORY ./files`
3. Copy them to the bucket: `gcloud storage rsync -r ./files gs://BUCKET`. A file that is in both places gets the content of the disk; nothing is deleted. With Cloud Deploy each stage has its own disk and its own bucket: do steps 2 and 3 for each stage.
4. Set `stateful_pvc_enabled` to `false`, and `workload_type` back to `Deployment` if you had changed it for the disk (Mealie and Tandoor ask for that), and update. The old disk stays in the project until you delete its claim.

### Exploring in GCP — Group 7

**Google Cloud Console:**
- **StatefulSet:** Navigate to **Kubernetes Engine → Workloads** and confirm the workload type is `StatefulSet`.
- **PersistentVolumeClaims:** Navigate to **Kubernetes Engine → Storage → PersistentVolumeClaims** to view per-pod PVCs and their binding status.
- **Persistent Volumes:** Navigate to **Kubernetes Engine → Storage → PersistentVolumes** to view the underlying disk resources.

**kubectl:**
```bash
# View the StatefulSet configuration
kubectl describe statefulset SERVICE_NAME -n NAMESPACE

# List PersistentVolumeClaims created by the StatefulSet
kubectl get pvc -n NAMESPACE

# Describe a specific PVC to confirm StorageClass and binding status
kubectl describe pvc PVC_NAME -n NAMESPACE

# Verify headless Service exists (clusterIP should be None)
kubectl get service SERVICE_NAME-headless -n NAMESPACE \
  -o jsonpath='{.spec.clusterIP}'

# Check pod ordinal DNS resolution (from within the cluster)
# nslookup pod-0.SERVICE_NAME-headless.NAMESPACE.svc.cluster.local
```

---

## Group 8 — Resource Quota

These variables create a Kubernetes ResourceQuota in the application namespace, preventing a single workload from monopolising shared GKE Autopilot cluster resources.

> **Important:** `quota_memory_requests` and `quota_memory_limits` **must** use binary unit suffixes (`Gi`, `Mi`) — bare integers like `"4"` are interpreted by Kubernetes as 4 bytes and will block all pod scheduling in the namespace.

| Variable | Type | Default | Description |
|---|---|---|---|
| `enable_resource_quota` | `bool` | `false` | Creates a Kubernetes ResourceQuota in the application namespace. Recommended for shared multi-tenant clusters to prevent one application from consuming unbounded resources. |
| `quota_cpu_requests` | `string` | `"4"` | Total CPU requests allowed across all pods in the namespace. Leave empty to apply no CPU request quota. Accepts Kubernetes CPU notation (`"4"`, `"4000m"`). |
| `quota_cpu_limits` | `string` | `"4"` | Total CPU limits allowed across all pods in the namespace. Must be ≥ `quota_cpu_requests`. |
| `quota_memory_requests` | `string` | `"4Gi"` | Total memory requests allowed across all pods in the namespace. **Must use binary unit suffix** (`Gi`, `Mi`). |
| `quota_memory_limits` | `string` | `"8Gi"` | Total memory limits allowed across all pods in the namespace. Must be ≥ `quota_memory_requests`. **Must use binary unit suffix** (`Gi`, `Mi`). |
| `quota_max_pods` | `string` | `"20"` | Maximum number of pods allowed in the namespace. Leave empty to apply no pod count quota. |
| `quota_max_services` | `string` | `"10"` | Maximum number of Kubernetes Services allowed in the namespace. |
| `quota_max_pvcs` | `string` | `"5"` | Maximum number of PersistentVolumeClaims allowed in the namespace. Relevant when `workload_type` is `StatefulSet`. |

### Exploring in GCP — Group 8

**Google Cloud Console:**
- **ResourceQuota:** Navigate to **Kubernetes Engine → Workloads** and filter for `ResourceQuota` resources in the namespace to view current usage vs. limits.

**kubectl:**
```bash
# View the ResourceQuota and current usage
kubectl describe resourcequota -n NAMESPACE

# List all ResourceQuotas in the namespace
kubectl get resourcequota -n NAMESPACE -o yaml

# Check if pods are being rejected due to quota exhaustion
kubectl describe pod PENDING_POD_NAME -n NAMESPACE \
  | grep -A5 "Events:"
```

---

## Group 9 — Reliability

These variables configure PodDisruptionBudgets and TopologySpreadConstraints to maintain availability during voluntary disruptions and distribute pods across failure domains.

| Variable | Type | Default | Description |
|---|---|---|---|
| `enable_pod_disruption_budget` | `bool` | `true` | Creates a Kubernetes PodDisruptionBudget (PDB) that limits how many pods can be simultaneously unavailable during voluntary disruptions such as GKE Autopilot node upgrades. Strongly recommended for production deployments. |
| `pdb_min_available` | `string` | `"1"` | Minimum number or percentage of pods that must remain available during voluntary disruptions. Accepts an integer (`"1"`, `"2"`) or a percentage (`"50%"`). **Caution:** setting `"1"` with a single-replica deployment blocks GKE node upgrades — use `"0"` for single-replica workloads where brief downtime during upgrades is acceptable. |
| `enable_topology_spread` | `bool` | `false` | Adds Kubernetes TopologySpreadConstraints to the pod spec, distributing pods evenly across GKE node zones and individual nodes. Improves availability by preventing all replicas from being co-located in a single failure domain. Recommended for production deployments with `min_instance_count > 1`. |
| `topology_spread_strict` | `bool` | `false` | Controls the `whenUnsatisfiable` behaviour of the topology spread constraint. When `true`, pods are rejected with `DoNotSchedule` if the spread constraint cannot be satisfied (requires ≥ 3 replicas across ≥ 3 zones). When `false`, uses `ScheduleAnyway` — safer for smaller deployments. |

### Exploring in GCP — Group 9

**Google Cloud Console:**
- **PodDisruptionBudget:** Navigate to **Kubernetes Engine → Workloads** and filter for `PodDisruptionBudget` resources in the namespace.
- **Pod zone distribution:** Navigate to **Kubernetes Engine → Workloads → *your deployment* → Managed pods** to see which nodes/zones each pod is running on.

**kubectl:**
```bash
# View the PodDisruptionBudget
kubectl describe pdb -n NAMESPACE

# Check pod distribution across zones and nodes
kubectl get pods -n NAMESPACE -o wide

# Describe a pod to view TopologySpreadConstraints in the spec
kubectl describe pod POD_NAME -n NAMESPACE | grep -A10 "Topology"

# Check for scheduling failures due to topology constraints
kubectl get events -n NAMESPACE \
  --field-selector reason=FailedScheduling
```

---

## Group 10 — Observability

These variables configure Kubernetes health probes, Cloud Monitoring uptime checks, and alert policies.

| Variable | Type | Default | Description |
|---|---|---|---|
| `startup_probe_config` | `object` | `{ enabled = true, path = "/healthz" }` | Kubernetes startup probe — Kubernetes will not route requests to the pod until this probe succeeds. Sub-fields: `enabled`, `type` (`HTTP` / `TCP`), `path`, `initial_delay_seconds` (default: 10), `timeout_seconds` (default: 5), `period_seconds` (default: 10), `failure_threshold` (default: 3). For slow-starting applications, increase `failure_threshold` or `period_seconds`. |
| `health_check_config` | `object` | `{ enabled = true, path = "/healthz" }` | Kubernetes liveness **and** readiness probes — a single configuration renders both, on Deployment **and** StatefulSet workloads. The liveness probe periodically checks whether the running container is healthy; if it fails `failure_threshold` consecutive times, Kubernetes restarts the container. The readiness probe additionally determines whether the pod receives traffic. The load balancer has its own check. It asks the same path and accepts only a `200`, not a redirect; an application module whose path redirects sets `load_balancer_check` in its `application_config` entry to another path, or to `TCP`. Kubernetes asks the container over plain HTTP, so an application that is told to force HTTPS answers with a redirect to a port where nothing listens, and is restarted again and again; for such an application the module sets `container_check_as_https = true` in the same entry, and the check then carries `X-Forwarded-Proto: https`, as every visitor's request does. Sub-fields mirror `startup_probe_config` (`initial_delay_seconds` default: 15, `timeout_seconds` default: 5, `period_seconds` default: 30, `failure_threshold` default: 3). The health endpoint must respond quickly and not perform expensive operations. |
| `uptime_check_config` | `object` | `{ enabled = false, path = "/" }` | Google Cloud Monitoring uptime check that sends HTTP requests to the application from multiple global locations. Triggers an alert to `support_users` if the endpoint becomes unreachable. Disabled by default — set `enabled = true` to provision the check. Sub-fields: `enabled`, `path`, `check_interval` (default: `"60s"`), `timeout` (default: `"10s"`). Only active when the application endpoint has a stable, resolvable host. For a `LoadBalancer` service with a reserved static IP (the default — see `reserve_static_ip`), the check probes a **default `<reserved-ip>.nip.io` hostname** automatically; set `application_domains` to probe your own domain instead. A plain ephemeral-IP `LoadBalancer` (i.e. `reserve_static_ip = false` with no `application_domains`) has no stable host, so the check is skipped. |
| `alert_policies` | `list(object)` | `[]` | Cloud Monitoring alert policies that trigger notifications to `support_users` when Kubernetes metrics exceed defined thresholds. Each policy requires: `name`, `metric_type`, `comparison` (`COMPARISON_GT` / `COMPARISON_LT`), `threshold_value`, `duration_seconds`, `aggregation_period` (default: `"60s"`). Common GKE metric types: `kubernetes.io/container/cpu/usage_time`, `kubernetes.io/container/memory/used_bytes`. |

### Exploring in GCP — Group 10

**Google Cloud Console:**
- **Health probes:** Navigate to **Kubernetes Engine → Workloads → *your deployment* → YAML** and look for the `livenessProbe`, `readinessProbe`, and `startupProbe` fields in the container spec.
- **Uptime checks:** Navigate to **Monitoring → Uptime checks** to view active checks, current status, and results per global location.
- **Alert policies:** Navigate to **Monitoring → Alerting** to view configured alert policies, their state, and notification channels.

**kubectl / gcloud CLI:**
```bash
# Describe the deployment to view probe configuration
kubectl describe deployment APPLICATION_NAME -n NAMESPACE \
  | grep -A20 "Liveness\|Readiness\|Startup"

# Check pod events for probe failures
kubectl describe pod POD_NAME -n NAMESPACE | tail -20

# List all uptime checks in the project
gcloud monitoring uptime list-configs \
  --project=PROJECT_ID \
  --format="table(displayName,httpCheck.path,period,timeout)"

# List all Cloud Monitoring alert policies
gcloud alpha monitoring policies list \
  --project=PROJECT_ID \
  --format="table(displayName,enabled,conditions[0].conditionThreshold.filter)"
```

---

## Group 11 — Workload Automation

These variables define initialization jobs, recurring scheduled tasks, and supplementary services that run alongside the main application workload.

| Variable | Type | Default | Description |
|---|---|---|---|
| `initialization_jobs` | `list(object)` | `[{ name = "db-init", … }]` | Kubernetes Jobs executed during or after deployment to initialise the application. Common uses: database schema migrations, seed data loading, NFS directory setup. Key sub-fields: `name`, `description`, `image`, `command`, `args`, `script_path`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `mount_nfs`, `mount_gcs_volumes`, `depends_on_jobs`, `execute_on_apply`, `needs_db`, `needs_secrets`. On GKE, `execute_on_apply` controls only whether Terraform **waits** for the job to complete before continuing — the Kubernetes Job is created and scheduled either way, so a job whose correctness depends on the main workload having finished booting can still race it. A job runs again when its settings or its script change, also when a script given with a full path lies in another folder. A job without its own `image` uses the application's image and also runs again when that image changes, so it must be safe to repeat. With Cloud Deploy stages every stage has its own jobs, which run during the installation; the first stage starts after them. A job of your own is waited for only with `execute_on_apply = true`, as on a site without stages. A job with `execute_on_apply = false` is for work that needs the running site, such as the one that creates the first administrator of Infisical or GoToSocial. For these two, the installation waits for the result in the first stage once the site is up; a failure of any other such job (Synapse, Supabase, your own) is not reported. In a later stage it fails, because no site runs there before the first promotion, and the installation does not report it. After that promotion, delete the job (`kubectl delete job SERVICE-STAGE-JOB -n SERVICE-STAGE`) and update: it runs again. When its log ends with "RESTART THE SITE", restart that stage too: `kubectl rollout restart deployment/SERVICE-STAGE -n SERVICE-STAGE`. |
| `cron_jobs` | `list(object)` | `[]` | Recurring scheduled tasks deployed as Kubernetes CronJobs. Each entry defines: `name`, `schedule` (cron expression in UTC), `image`, `command`, `args`, `env_vars`, `cpu_limit`, `memory_limit`, `restart_policy`, `concurrency_policy`, `failed_jobs_history_limit`, `successful_jobs_history_limit`, `starting_deadline_seconds`, `suspend`, `mount_nfs`, `mount_gcs_volumes`, `script_path`. |
| `additional_services` | `list(object)` | `[]` | Supplementary Kubernetes Deployments deployed alongside the main application in the same namespace. Use for sidecar-style patterns: dedicated workers, proxy services, background queue consumers. Each creates its own Deployment, Service, and optional HPA. Key sub-fields: `name`, `image`, `port`, `command`, `args`, `env_vars`, `secret_env_vars` (maps an environment variable name to a key in the materialised app Secret, so a sidecar can read the same secrets as the main container), `cpu_limit`, `memory_limit`, `ephemeral_storage_limit`, `ephemeral_storage_request`, `min_instance_count`, `max_instance_count`, `ingress`, `service_port`, `loadbalancer_ip` (pins a `LoadBalancer` additional service to a reserved static external IP, giving a stable plan-time-known URL), `extra_ports` (further Service ports for a container listening on more than one port under a single Service name), `output_env_var_name` (auto-injects the service URL into the main app as an environment variable), `volume_mounts`, `persistent_volume` (a dedicated block-storage PVC — `size`, `mount_path`, `storage_class`, default `standard-rwo` — for a stateful sidecar; `ReadWriteOnce`, so the service must stay at a single replica, and the PVC is **not** deleted with the Deployment), `wait_for_rollout` (default `true`; set `false` only when the service cannot become healthy until a later step runs, which would otherwise deadlock the apply — it converts an apply-time failure into a silent one), `startup_probe`, `liveness_probe`. |

### Exploring in GCP — Group 11

**Google Cloud Console:**
- **Kubernetes Jobs:** Navigate to **Kubernetes Engine → Workloads** and filter by `Job` resource type to view initialization jobs, their completion status, and duration.
- **CronJobs:** Navigate to **Kubernetes Engine → Workloads** and filter by `CronJob` resource type to view schedules and last run status.
- **Additional services:** Navigate to **Kubernetes Engine → Services & Ingress** to view additional service endpoints.

**kubectl:**
```bash
# List all Kubernetes Jobs in the namespace
kubectl get jobs -n NAMESPACE

# View the logs of a specific initialization job
kubectl logs -n NAMESPACE job/JOB_NAME

# List all CronJobs and their schedules
kubectl get cronjobs -n NAMESPACE

# View the last few runs of the CronJobs (a run is a Job named after its CronJob)
kubectl get jobs -n NAMESPACE \
  --sort-by=.metadata.creationTimestamp

# Check pod logs for a CronJob execution
kubectl logs -n NAMESPACE -l job-name=JOB_NAME

# List all Deployments (includes additional services)
kubectl get deployments -n NAMESPACE
```

---

## Group 12 — CI/CD

These variables configure automated build and deployment pipelines using Cloud Build and optional Cloud Deploy.

| Variable | Type | Default | Description |
|---|---|---|---|
| `enable_cicd_trigger` | `bool` | `false` | Master switch for the CI/CD pipeline. When `true`, a Cloud Build trigger is created that monitors the connected GitHub repository and automatically builds and deploys the application on qualifying code pushes. |
| `github_repository_url` | `string` | `""` | Full HTTPS URL of the GitHub repository to connect to Cloud Build. Required when `enable_cicd_trigger` is `true`. Format: `https://github.com/ORG/REPO`. |
| `github_token` | `string` | `""` | GitHub Personal Access Token used to authorise the Cloud Build GitHub connection. Required on the first deployment when `enable_cicd_trigger` is `true`. Required scopes: `repo` and `admin:repo_hook`. Stored in Secret Manager after the first deployment and reused automatically thereafter. |
| `github_app_installation_id` | `string` | `""` | Installation ID of the Cloud Build GitHub App. Preferred for organisation-level repositories. When provided alongside `github_token`, the connection authenticates via the GitHub App. |
| `cicd_trigger_config` | `object` | `{ branch_pattern = "^main$" }` | Advanced configuration for the Cloud Build trigger. Sub-fields: `branch_pattern` (regex matching branch names), `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `bool` | `false` | Switches the CI/CD pipeline from direct Cloud Build deployments to a managed Google Cloud Deploy pipeline with promotion stages. Requires `enable_cicd_trigger` to be `true`. Each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied. |
| `cloud_deploy_stages` | `list(object)` | `[dev, staging, prod]` | Ordered list of promotion stages for the Cloud Deploy delivery pipeline. Each stage creates a Cloud Deploy target and associated GKE namespace. **The first stage stays the first:** an update that takes it out, renames it or puts another stage before it is refused, because it would fail half-way. The stages after it can be added and taken out. A site installed with release 13.21 or older is protected from its next update on; do not change the first stage in that update. **A later stage does not get everything the first one has:** no readiness check, no settings that are only known during the update (`DOMAIN`, the addresses of additional services), and no headless Service. Sub-fields: `name`, `target_name`, `namespace`, `cluster`, `project_id`, `region`, `require_approval`, `auto_promote`. |
| `gateway_backend_stage` | `string` | `"dev"` | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Change to `"staging"` or `"prod"` once Cloud Deploy has promoted to that stage. Ignored when `enable_cloud_deploy` is `false`. |
| `enable_binary_authorization` | `bool` | `false` | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (`ALWAYS_ALLOW`) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in `Services_GCP` (`enable_binary_authorization`, `binauthz_evaluation_mode`). |
| `binauthz_evaluation_mode` | `string` | `"ALWAYS_ALLOW"` | What the policy does. Used only when `enable_binary_authorization` is `true`, and only at the first Binary Authorization setup of the project (while the attestor `pipeline-attestor` does not exist); a later change here has no effect. **`ALWAYS_ALLOW`:** every image runs. **`REQUIRE_ATTESTATION`:** only images signed by the attestor in the policy run. **`ALWAYS_DENY`:** no image runs, except those the policy exempts. The policy counts for the whole project, so other applications are affected too. Most application modules do not hand this setting on, so `ALWAYS_ALLOW` applies there. On GKE the cluster must also check images: `enable_binary_authorization` in `Services_GCP`. |

**What a stage has of its own.** A stage writes only to what carries its own name:

| | Main site | Stage `dev` |
|---|---|---|
| Database and its user | `<service>` | `<service>dev`, with a password of its own |
| A further database of the app | `<service>_<name>` | `<service>dev_<name>` |
| Buckets | `gcs-<service>-<suffix>` | `gcs-<service>-dev-<suffix>` |
| A bucket of your own that the app writes to | its name | `gcs-<service>-dev-own-<volume>`, empty |
| Shared disk | `<path>` | `<path>dev` |
| Redis | its block of databases | a block of its own |

- A stage starts empty. Nothing is copied from the site, and what the site holds stays where it is.
- Shared on purpose: a bucket of your own that is mounted read-only, and the bucket with the backups.
- A bucket name has at most 63 characters, a database user 32 with MySQL and 63 with PostgreSQL. If a stage's
  name makes one too long, the plan stops and says which one: choose a shorter stage name.
- If a bucket with such a name already exists, the update stops and changes nothing. If it is yours, copy its
  files elsewhere and delete it, or choose another stage name.
- Removing a stage from the list deletes its database, its buckets and its folder on the shared disk. Files deleted in a
  bucket can be brought back for seven days, those on the shared disk only from a backup, if there is one. The stage's backups stay.
  A site from release 13.21 or older: update it once first and take the stage out in the next update. Otherwise the folder of
  the stage stays on the shared disk.
- **Backups of a stage** are in `stages/<stage>/backups/` of the backups bucket, and the copies of its buckets in
  `stages/<stage>/files/`. Up to release 13.21 the backup job of a stage could not sign in to the database. They are kept as long
  as the site's (`backup_retention_days`), counted for each stage. An archive has the stage's database and its folder on the
  shared disk. Stages of an application without an SQL database get no backup. To restore one into a new site, copy both
  folders into its backups bucket and name `stages/<stage>/backups/backup-<time>.tar.gz` in `backup_file`.
  A new site has keys of its own, and all its stages use them: see "Keys after a restore" first.
- **A stage from release 13.19 or earlier** used the buckets of the main site, and its database was
  `<tenant>dev`, which all applications of the tenant shared. With this update it gets its own, empty ones. The
  old database and its user stay, because another application may still use them. When no application of the
  tenant has a stage on it any more, delete them by hand.

### Exploring in GCP — Group 12

**Google Cloud Console:**
- **Cloud Build triggers:** Navigate to **Cloud Build → Triggers** to view the trigger, connected repository, and last build status.
- **Build history:** Navigate to **Cloud Build → History** to view past builds, their status, and logs.
- **Cloud Deploy pipelines:** Navigate to **Cloud Deploy → Delivery Pipelines** to view pipeline stages, current release, and promotion history.
- **Binary Authorization policy:** Navigate to **Security → Binary Authorization** to view the current enforcement policy.

**gcloud CLI / kubectl:**
```bash
# List Cloud Build triggers
gcloud builds triggers list \
  --project=PROJECT_ID --region=REGION \
  --format="table(name,github.name,github.push.branch,disabled)"

# View recent Cloud Build history
gcloud builds list --project=PROJECT_ID --region=REGION \
  --limit=10 \
  --format="table(id,status,source.repoSource.branchName,createTime)"

# List Cloud Deploy delivery pipelines
gcloud deploy delivery-pipelines list \
  --region=REGION --project=PROJECT_ID \
  --format="table(name,condition.pipelineReadyCondition.status)"

# List Cloud Deploy releases for a pipeline
gcloud deploy releases list \
  --delivery-pipeline=PIPELINE_NAME \
  --region=REGION --project=PROJECT_ID \
  --format="table(name,buildArtifacts[0].tag,renderState,createTime)"

# View Binary Authorization policy
gcloud container binauthz policy export --project=PROJECT_ID
```

---

## Group 13 — NFS Storage

These variables configure Cloud Filestore (NFS) shared storage mounted into the GKE pod as a persistent volume. NFS provides a POSIX-compliant shared filesystem simultaneously accessible by all pod replicas.

| Variable | Type | Default | Description |
|---|---|---|---|
| `enable_nfs` | `bool` | `true` | When `true`, an NFS volume is mounted into the GKE pod at `nfs_mount_path`. The module auto-discovers an existing Filestore instance or NFS GCE VM in the project. It provisions an inline NFS GCE VM only when no `Services GCP` network exists at all; with a `Services GCP` network but neither its NFS VM (`create_network_filesystem`) nor a Filestore (`create_filestore_nfs`), the plan fails with "This application needs a network file system, but none exists in this project. Update Services_GCP with create_network_filesystem = true, then deploy again." Essential for applications that handle shared file uploads or data that must persist beyond pod restarts. **Turning it off on a running application** does not delete its files on the shared disk, but the application no longer sees them; they stay in `/share/<service name>` on the file server, also when the deployment is deleted later. Delete that folder by hand after that, when nothing in it is needed any more. On an existing site that keeps its files in a bucket or a disk of its own at `nfs_mount_path`, it cannot be switched on: the empty shared disk would hide them, so the plan stops. Set it to `false` there. |
| `nfs_mount_path` | `string` | `"/mnt/nfs"` | Filesystem path inside the container where the NFS volume is mounted. Only used when `enable_nfs` is `true`. Files written outside this path in the container filesystem are ephemeral and lost on pod restart. On an existing site it cannot change: the app would no longer find its files, so the plan stops and names the path the site has. |
| `nfs_volume_name` | `string` | `"nfs-data-volume"` | Kubernetes volume name for the NFS mount. Change only when mounting a second NFS share with a distinct volume name. |
| `nfs_instance_name` | `string` | `""` | Name of an existing NFS GCE VM to connect to directly. Leave empty to auto-discover a Services GCP-managed instance or to provision an inline NFS VM. |
| `nfs_instance_base_name` | `string` | `"app-nfs"` | Base name for the inline NFS GCE VM created when no existing NFS server is found. The deployment ID is appended automatically for uniqueness. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

### Exploring in GCP — Group 13

**Google Cloud Console:**
- **NFS instance (Filestore):** Navigate to **Filestore → Instances** to confirm the instance exists, its tier, capacity, and IP address.
- **NFS instance (GCE VM):** Navigate to **Compute Engine → VM Instances** and filter by the instance name to confirm it is running.
- **NFS volume mount:** In the Kubernetes workload YAML, look for the `nfs` volume and its `mountPath` in the container spec.

**kubectl / gcloud CLI:**
```bash
# Verify NFS volume is mounted in the pod spec
kubectl describe pod POD_NAME -n NAMESPACE | grep -A5 "Mounts:"

# List Filestore instances
gcloud filestore instances list \
  --project=PROJECT_ID \
  --format="table(name,tier,networks[0].ipAddresses[0],fileShares[0].capacityGb,state)"

# List GCE VM instances (for inline NFS VMs)
gcloud compute instances list --project=PROJECT_ID \
  --filter="name:nfs" \
  --format="table(name,zone,status,networkInterfaces[0].networkIP)"

# Check pod logs for NFS mount errors at startup
kubectl logs POD_NAME -n NAMESPACE --previous | grep -i nfs
```

---

## Group 14 — Cloud Storage

These variables configure Google Cloud Storage (GCS) buckets and GCS Fuse mounts for the application.

| Variable | Type | Default | Description |
|---|---|---|---|
| `create_cloud_storage` | `bool` | `true` | Master switch for GCS bucket provisioning. Set to `false` when buckets are managed externally or should be shared across deployments. |
| `storage_buckets` | `list(object)` | `[]` | GCS buckets to provision for the application. Each bucket name is automatically prefixed with the project ID and application name. Sub-fields per entry: `name_suffix`, `location`, `storage_class` (`STANDARD`, `NEARLINE`, `COLDLINE`, `ARCHIVE`), `force_destroy`, `versioning_enabled`, `lifecycle_rules`, `public_access_prevention` (`"enforced"` recommended), `uniform_bucket_level_access`, `cors`. With Cloud Deploy, each stage has its own buckets, and an application that reaches its bucket with a storage key may use those of all stages. |
| `gcs_volumes` | `list(object)` | `[]` | GCS buckets to mount as filesystem volumes inside pods using the GCS Fuse CSI driver. Sub-fields: `name`, `bucket_name`, `mount_path`, `readonly`, `mount_options` (default: `implicit-dirs`, `stat-cache-ttl=60s`, `type-cache-ttl=60s`). Requires the GCS Fuse CSI driver to be enabled on the cluster (enabled by default on GKE Autopilot). |
| `manage_storage_kms_iam` | `bool` | `false` | When `true`, creates a CMEK KMS keyring and storage encryption key, grants the GCS service account the encrypter/decrypter role, and enables CMEK on all storage buckets. Safe to enable on the first deployment — the key is created automatically. The key and the right to use it are shared by all applications of the project. The right therefore stays when you remove an application or switch the setting off, and files stored until then stay encrypted and readable. Up to release 13.20 it was taken away: the encrypted files of every application answered `Permission denied on Cloud KMS key`. Way out: switch the setting on for one application and update it. |
| `enable_artifact_registry_cmek` | `bool` | `false` | When `true`, creates an Artifact Registry KMS key and enables at-rest encryption of container images with a customer-managed key. Safe to enable on the first deployment. |
| `max_images_to_retain` | `number` | `7` | Maximum number of recent container images to keep in Artifact Registry. Acts as a retention guard. Set to `0` to disable. |
| `delete_untagged_images` | `bool` | `true` | Automatically deletes untagged container images (dangling layers) from the Artifact Registry repository. Only affects images scoped to this deployment's application name. |
| `image_retention_days` | `number` | `30` | Number of days after which container images are eligible for deletion. Images within `max_images_to_retain` are always preserved. Set to `0` to disable age-based deletion. |

**What a bucket keeps after a change or a deletion.** Every bucket of an application keeps the old version of a replaced or
deleted file for 30 days, and Cloud Storage keeps deleted objects, and a deleted bucket, for 7 more days (soft delete). The
backups bucket has soft delete only, because the backup job removes old backups itself. This costs storage for what was replaced
or deleted during that time; an app that rewrites large files often pays more. To read an old version:
`gcloud storage ls --all-versions gs://BUCKET/PATH`, then `gcloud storage cp "gs://BUCKET/PATH#GENERATION" .`. To bring back a
deleted bucket within the week, with its files:

```bash
gcloud storage ls --soft-deleted --buckets          # the names
curl -s -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  "https://storage.googleapis.com/storage/v1/b?project=PROJECT_ID&softDeleted=true&fields=items(name,generation)"
gcloud storage restore "gs://BUCKET#GENERATION"     # the bucket, empty at first
gcloud storage restore "gs://BUCKET/**"             # its files
```

Destroying the deployment still deletes its buckets; this week is the only way back. The files of a deleted deployment are billed for these 7 more days. A new deployment under the same name
makes new, empty buckets; bring the old ones back before that, or copy the files out of them first.

### Exploring in GCP — Group 14

**Google Cloud Console:**
- **GCS buckets:** Navigate to **Cloud Storage → Buckets** to confirm buckets are created with the expected names and configurations.
- **GCS Fuse mounts:** In the Kubernetes workload YAML, look for CSI volumes of driver `gcsfuse.csi.storage.gke.io`.
- **Artifact Registry cleanup policies:** Navigate to **Artifact Registry → Repositories → *repository* → Cleanup Policies**.

**kubectl / gcloud CLI:**
```bash
# List all GCS buckets in the project
gcloud storage buckets list --project=PROJECT_ID \
  --format="table(name,location,storageClass,iamConfiguration.publicAccessPrevention)"

# Describe a specific bucket (versioning, lifecycle, encryption)
gcloud storage buckets describe gs://BUCKET_NAME \
  --format="yaml(versioning,lifecycle,encryption)"

# Verify GCS Fuse volumes in pod spec
kubectl describe pod POD_NAME -n NAMESPACE | grep -A10 "gcsfuse"

# List objects in a bucket (validate application writes)
gcloud storage ls gs://BUCKET_NAME/ --recursive

# View Artifact Registry cleanup policies
gcloud artifacts repositories describe REPO_NAME \
  --location=REGION --project=PROJECT_ID \
  --format="yaml(cleanupPolicies)"

# List container images to confirm cleanup is working
gcloud artifacts docker images list \
  REGION-docker.pkg.dev/PROJECT_ID/REPO_NAME \
  --include-tags --format="table(image,tags,createTime)"
```

---

## Group 15 — Redis Cache

These variables configure Redis connectivity for the application by injecting connection details as environment variables into the GKE pod.

| Variable | Type | Default | Description |
|---|---|---|---|
| `enable_redis` | `bool` | `true` | When `true`, injects `REDIS_HOST` and `REDIS_PORT` environment variables into the GKE pod. When `false`, no Redis environment variables are injected. **Set to `false` explicitly for applications that do not use Redis** — the default `true` with a blank `redis_host` falls back to the NFS server IP, which may log unexpected connection errors. |
| `redis_host` | `string` | `""` | Hostname or IP address of the Redis server injected as `REDIS_HOST`. Leave blank to default to the NFS server's IP address (suitable for shared single-VM environments). Set explicitly when connecting to Google Cloud Memorystore — use the instance's private IP. |
| `redis_port` | `string` | `"6379"` | TCP port of the Redis server injected as `REDIS_PORT`. Standard Redis port is `6379`. |
| `redis_auth` | `string` | `""` | Authentication password for the Redis server. Stored in Secret Manager and injected securely — never stored in plaintext. Leave empty if the Redis instance does not require authentication. For Memorystore with AUTH enabled, set this to the instance's auth string. |

**The tenant's shared Redis and its password.** When `redis_host` and `redis_auth` are both empty, the application uses the Redis on the tenant's file server. `Services_GCP` keeps one password for that Redis in Secret Manager (`redis-on-nfs-auth-<tenant prefix>`). When that secret exists, the deployment gets:

| Name | Kind | Value |
|---|---|---|
| `REDIS_URL` | secret reference | `redis://default:<password>@<host>:<port>/<own database>`, kept in the deployment's own secret `secret-<service>-redis-url` |
| `RAD_REDIS_PASSWORD` | secret reference | the password by itself (the tenant's secret) |
| `RAD_REDIS_USERNAME` | plain | `default` |
| `RAD_REDIS_AUTH_REQUIRED` | plain | `true` once the server asks for the password, else `false` |

The password is not in the deployment's Terraform state, not in a plan and not in the settings of a revision or pod: a local command reads the tenant's secret and writes the deployment's address secret. The user name `default` is always sent, because a Redis without a password accepts `default` with any password, and refuses a password that comes without a name. So the same deployment works before and after the server starts to ask for the password.

**When the deployment is removed, its own Redis databases are emptied.** The destroy does this last, after the application is gone, and only for the block of ten databases that belongs to this deployment (and to each of its Cloud Deploy stages). Two deployments can get the same block, so the destroy first makes sure that nobody else uses it: no other Cloud Run service or GKE workload of the project, and no open connection. If somebody does, or if this cannot be told, the keys stay and the destroy log says why. It never empties database 0 to 9, a Redis given with `redis_host`, or anything during an update, and it never stops a destroy.

What the password does **not** give: the deployments of one tenant share it, so it is no wall between them; the connection is not encrypted; and the password is not rotated. If the tenant's secret is changed by hand, an apply does not renew a deployment's address secret: remove `secret-<service>-redis-url` (or taint `null_resource.redis_url_version`) and apply again.

### Exploring in GCP — Group 15

**Google Cloud Console:**
- **Memorystore Redis instance:** Navigate to **Memorystore → Redis** to confirm the instance exists, its IP address, port, and AUTH status.
- **Redis environment variables:** In the Kubernetes pod spec (or `kubectl exec`), confirm `REDIS_HOST` and `REDIS_PORT` are present.

**kubectl / gcloud CLI:**
```bash
# Confirm REDIS_HOST and REDIS_PORT are set on a running pod
kubectl exec -n NAMESPACE POD_NAME -- env | grep REDIS

# List Cloud Memorystore Redis instances
gcloud redis instances list --region=REGION --project=PROJECT_ID \
  --format="table(name,host,port,tier,memorySizeGb,state,authEnabled)"

# Describe a specific Memorystore instance (includes IP and AUTH info)
gcloud redis instances describe INSTANCE_NAME \
  --region=REGION --project=PROJECT_ID \
  --format="yaml(host,port,authEnabled,state)"
```

---

## Group 16 — Database Configuration

> **Choosing the database backend.** First decide *whether* you need one: `database_type = "NONE"` skips all DB provisioning (and the dependent features — custom SQL, auto-rotation, the Cloud SQL volume — each rejected at plan time if left on with `NONE`; backup and restore then work on the site's files, see Group 17). If you need one, pick the engine your app requires (`POSTGRES`/`MYSQL`, or a pinned variant like `POSTGRES_15`/`MYSQL_8_0`). **Pin the version for production** — `database_type` is effectively immutable: changing it after first deploy replaces the Cloud SQL instance and destroys its data. With a `Services_GCP` foundation the module creates only a database + user in the shared instance (no per-deploy instance cost); standalone, it provisions a dedicated instance. The app reaches the DB over the Cloud SQL Auth Proxy (`enable_cloudsql_volume`) — keep it on for socket connections. Engine-family toggles (`enable_postgres_extensions`, `enable_mysql_plugins`) must match the engine (enforced).

These variables configure the Cloud SQL database backend. The module supports PostgreSQL, MySQL, and SQL Server, and can provision a new instance, connect to an existing one, or skip database provisioning entirely.

| Variable | Type | Default | Description |
|---|---|---|---|
| `database_type` | `string` | `"POSTGRES"` | Cloud SQL database engine. `NONE` skips database provisioning. Generic aliases (`POSTGRES`, `MYSQL`) deploy the latest supported version. Version-pinned values (e.g. `POSTGRES_17`, `MYSQL_8_4`) are recommended for production. **Changing this after initial deployment replaces the Cloud SQL instance and causes data loss.** |
| `sql_instance_name` | `string` | `""` | Name of an existing Cloud SQL instance to use directly. Leave empty to auto-discover a Services GCP-managed instance or to provision an inline instance. |
| `sql_instance_base_name` | `string` | `"app-sql"` | Base name for the inline Cloud SQL instance created when no existing instance is found. The deployment ID is appended automatically. |
| `application_database_name` | `string` | `"gkeappdb"` | Name of the database created within the Cloud SQL instance. Injected into the pod as `DB_NAME`. **Never change after initial deployment.** |
| `application_database_user` | `string` | `"gkeappuser"` | Username of the database user created for the application. Injected as `DB_USER`. |
| `database_password_length` | `number` | `32` | Length of the randomly generated database user password. Valid range: 16–64. Longer passwords provide greater entropy. |
| `db_password_env_var_name` | `string` | `""` | Additional environment variable name to expose the database password alongside the standard `DB_PASSWORD`. Set by wrapper modules for applications that expect a non-standard name (e.g. `WORDPRESS_DB_PASSWORD`). |
| `enable_postgres_extensions` | `bool` | `false` | Enables installation of PostgreSQL extensions listed in `postgres_extensions` after the database is provisioned. Only applies to PostgreSQL database types. Note: used for input validation only when deploying standalone — extensions are injected from the application module configuration when called from a wrapper. |
| `postgres_extensions` | `list(string)` | `[]` | PostgreSQL extensions to install. Requires `enable_postgres_extensions = true` and a PostgreSQL `database_type`. Common values: `postgis`, `uuid-ossp`, `pg_trgm`, `pgcrypto`. |
| `enable_mysql_plugins` | `bool` | `false` | Enables installation of MySQL plugins. Only applies to MySQL database types. Note: used for input validation only when deploying standalone. |
| `mysql_plugins` | `list(string)` | `[]` | MySQL plugins to install. Requires `enable_mysql_plugins = true` and a MySQL `database_type`. Common values: `audit_log`, `validate_password`. |
| `enable_auto_password_rotation` | `bool` | `false` | Enables automatic rotation of the database user password via a Kubernetes CronJob and Eventarc trigger. Rotation frequency is governed by `secret_rotation_period`. Only applies when `database_type` is not `NONE`. |
| `rotation_propagation_delay_sec` | `number` | `90` | Seconds to wait after a new database password is written to Secret Manager before restarting GKE pods. Allows Secret Manager global replication to complete. Increase for high-concurrency applications. Only used when `enable_auto_password_rotation` is `true`. |
| `db_host_env_var_name` | `string` | `""` | Additional environment variable name to expose the database host alongside the standard `DB_HOST`. Set by wrapper modules for applications that expect a non-standard name (e.g. `DB_HOSTNAME`). |
| `db_user_env_var_name` | `string` | `""` | Additional environment variable name to expose the database user alongside the standard `DB_USER`. (e.g. `DB_USERNAME`) |
| `db_name_env_var_name` | `string` | `""` | Additional environment variable name to expose the database name alongside the standard `DB_NAME`. (e.g. `DB_DATABASE`) |
| `db_port_env_var_name` | `string` | `""` | Additional environment variable name to expose the database port alongside the standard `DB_PORT`. (e.g. `DB_PORT_NUMBER`) |

### Exploring in GCP — Group 16

**Google Cloud Console:**
- **Cloud SQL instance:** Navigate to **SQL** to confirm the instance exists, its engine version, region, and connection name.
- **Databases & users:** Click the instance, then select the **Databases** and **Users** tabs.
- **Database credentials in Secret Manager:** Navigate to **Security → Secret Manager** and filter by the application name to find the `DB_PASSWORD` secret.
- **DB environment variables on pods:** Use `kubectl exec` to inspect pod environment variables for `DB_HOST`, `DB_NAME`, `DB_USER`.

**kubectl / gcloud CLI:**
```bash
# List Cloud SQL instances in the project
gcloud sql instances list --project=PROJECT_ID \
  --format="table(name,databaseVersion,region,settings.tier,state)"

# List databases on a Cloud SQL instance
gcloud sql databases list --instance=INSTANCE_NAME \
  --project=PROJECT_ID --format="table(name,charset)"

# List users on a Cloud SQL instance
gcloud sql users list --instance=INSTANCE_NAME \
  --project=PROJECT_ID --format="table(name,host,type)"

# Verify DB environment variables in a pod
kubectl exec -n NAMESPACE POD_NAME -- env | grep DB_

# List Secret Manager secrets related to the database
gcloud secrets list --project=PROJECT_ID \
  --filter="name:db" --format="table(name,createTime)"
```

---

## Group 17 — Backup & Maintenance

These variables configure automated database backup scheduling and one-time backup import.

| Variable | Type | Default | Description |
|---|---|---|---|
| `backup_schedule` | `string` | `"0 2 * * *"` | Cron expression defining when the automated backup runs. Uses standard Unix cron format in UTC. Example: `"0 2 * * *"` for daily at 02:00 UTC. With a database it is the job `SERVICE-db-export`; a site without one (`database_type = "NONE"`) gets `SERVICE-files-export` for its files (see below). |
| `backup_retention_days` | `number` | `7` | Number of days to retain backup files in the GCS backup bucket before automatic deletion. Use 7 for dev, 30–90 for production depending on compliance requirements. |
| `backup_include_buckets` | `bool` | `true` | Also backs up the files the application keeps in its Cloud Storage buckets: one copy in `files/` of the backups bucket, kept up to date by every backup and copied back by a restore into an empty bucket. About doubles the storage cost of those files. |
| `enable_backup_import` | `bool` | `false` | Restores the backup named in `backup_file` once, during deployment: after the database is created, and before the setup jobs and the app start. An archive made by this module's own backup job also brings back the files on the NFS share (`enable_nfs`); without a share the job log warns that they were not restored. **PostgreSQL:** a backup is restored only into an empty database; if tables already exist, the job stops without changing anything and says so. The backups bucket is created by the module, so restore in two steps: deploy under a new `application_name` with `deploy_application = false`, copy the backup into the new backups bucket, then set `enable_backup_import = true`, `deploy_application = true` and, for an archive this module's backup job made, `backup_format = "auto"`. **MySQL:** a `mysqldump` file replaces the tables it contains, so the current data in them is lost. Server settings and the old database user's name (`DEFINER`) in the file are skipped. A dump with triggers or stored functions also needs the Cloud SQL flag `log_bin_trust_function_creators`. A restored site keeps the passwords of the site the backup came from. **Set back to `false` after a successful restore.** |
| `backup_source` | `string` | `"gcs"` | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `string` | `"backup.sql"` | Filename of the backup to import. Must exist in the configured source before deployment. Example: `"backup-2024-01-15.sql.gz"`. |
| `backup_format` | `string` | `"sql"` | Backup file format. Options: `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. Use `auto` to detect from file extension. With `sql`, a file from the bucket whose name ends in `.tar.gz`, `.tgz`, `.tar` or `.zip` is still read as the archive it is. Up to release 13.16 that is not so: the restore of a backup of this module then stops with a database error unless you set `auto`, which is right in every version. |

**Files in buckets are part of the backup (`backup_include_buckets`, on by default).** After the database backup the job copies
the files the application keeps in its buckets into the folder `files/<bucket>/` of the backups bucket, from bucket to bucket.
It is one copy that is kept up to date, not one per backup: a file changed in the application is changed there at the next
backup, and a file deleted in the application stays there. The job says `files copied: x of y` for each bucket. If the copy does
not finish, the database backup is still complete and the next backup goes on with the copy.

- **Cost:** the files are stored twice. Set `backup_include_buckets = false` if the buckets are large and you keep them safe in another way.
- **Secrets:** whatever an application keeps in its bucket is then in the backups bucket too, for example Dify's signing key (`privkeys/`). Give access to the backups bucket as carefully as to the application's own.
- **Restore into a new site:** copy the folder `files/` into the new site's backups bucket together with the backup file
  (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`). The restore copies the files back only into a bucket
  that is empty, and says so if it is not; restore before the application is deployed (`deploy_application = false`), as for the database.
- The copy is as old as the last backup that finished it, not as old as the backup file you restore.

**The password of the database is not in the backup.** Many applications write it into a settings file on the shared disk or on
their own disk. Such a file goes into the archive with `NOT-IN-THE-BACKUP` in the place of the password; the application's own
file is not changed, and the job log names each file. A restore into a new site needs nothing more: that site has a password of
its own, which the application takes over at its start. In a restore onto a site that is already
running (MySQL only; PostgreSQL needs an empty database), the restore job puts the site's own password into these files and names each.
It leaves a file as it is, and says so, when the file names another database user (a backup of another site) or when the
password holds a special character. **Then restart the site once**
(`kubectl rollout restart deployment,statefulset -n <namespace>`): until then it answers
with database errors. If you ever copy a settings file out of an archive by hand, put the current
password in; it is in Secret Manager. The job knows a settings file by its ending (such as `.php`, `.ini`, `.env`, `.json`), or, where it has
none, by its name (`config`, `settings`, `env` and the like) or by a folder above it called `config`, `conf` or `etc`. Not covered: a
settings file with any other name, files over 1 MB, a password the application stores encrypted or in its database, and files in
buckets. Backups made before this change still hold the password of their time; for FreeScout that is every backup made before
its file `config/config` was included.

**SQLite files beside the SQL database.** An application with a SQL database can keep a SQLite file on the shared disk as
well (Open WebUI's vector index). It is read while the application writes, so the copy in `nfs_files/` may not open. The
archive therefore also holds `sqlite_copies/`: a copy that SQLite made and checked, which the restore puts in place of the
file. If no sound copy can be made, or the files are larger than 512 MB in all, the log says so with a WARNING and the
backup of the database is made as always.

**A site without a SQL database (`database_type = "NONE"`) has a backup of its files.** An application that keeps everything
in files has the CronJob `SERVICE-files-export` in place of `SERVICE-db-export`, on the same schedule. What it does depends on
where the application keeps its files:

- **A disk of its own** (a StatefulSet with `stateful_pvc_enabled`, the usual case). That disk is mounted by the application's
  pod and by nothing else, so the backup does not read it. The scheduled pod asks the cluster for a **snapshot** of the disk
  (one moment, taken while the application runs), makes a temporary disk from the snapshot, starts the job
  `SERVICE-files-archive` with that disk mounted read-only, and afterwards removes the job, the temporary disk and the
  snapshot again, also when a step failed. Before it starts it removes what an earlier run that was broken off may have
  left. Nothing touches the running application. Measured on a 20 GiB disk with little on it: 2 to 3.5 minutes in all
  (snapshot 40 to 75 seconds, temporary disk and archive about 1 minute).
  - The archive `backups/backup-<time>.tar.gz` holds every file of the disk as it was at that moment (`nfs_files/`), and for
    every SQLite database a copy that was opened and checked (`sqlite_copies/`). A copy that is not sound fails the backup.
  - With more than one replica each pod has a disk of its own; the backup is of the first pod's disk (`data-SERVICE-0`).
  - Cost: the snapshot and the temporary disk exist for the minutes of a run. A run that cannot remove them fails and says
    so; the next run removes them first.
  - The scheduled pod has an account of its own in the cluster. It may create a snapshot, a claim and a job in the site's
    namespace and read and delete only the three it makes (they have fixed names). The snapshot class `rad-files-backup`
    is one for the whole cluster; the first site that needs it makes it, and it stays when a site is removed.
  - The disk must be of the CSI disk driver: the classes `standard-rwo` (the default), `premium-rwo` and
    `rad-hdd-rwo`. `rad-hdd-rwo` is a hard-disk class (`pd-standard`) that the module makes itself, once
    per cluster, for the applications that want a hard disk; it stays when a site is removed. GKE's own
    hard-disk class `standard` belongs to the older driver: such a disk cannot take a snapshot, so do not
    set it.
  - **A site that already has a disk of the class `standard`** keeps it: the class of a disk cannot be
    changed, and the module leaves it alone on an update (a new value of `stateful_pvc_storage_class`
    holds for new sites only). Its backup fails within a minute and says why, ending "THIS SITE HAS NO
    BACKUP". The cure is a new site: deploy one, and move the data with the application's own export and
    import.
  - **A site with a disk of its own that is released through Cloud Deploy** (`enable_cloud_deploy`): the pipeline's
    manifest names the size and the class of the disk, which are fixed once the site is made. After another
    `stateful_pvc_size`, the next release makes the application's StatefulSet new once in each stage, with a short stop
    (seen in a test in December 2026). The disk stays, with its files and its old size. Another class, from a setting or
    from a new default of the module, is expected to go the same way, which has not been tried; the existing disk keeps
    its class. To avoid the stop, keep both settings as the disk has them (`kubectl get pvc -n NAMESPACE`).
- **The shared disk** (`enable_nfs`): the scheduled pod mounts the site's folder read-only and archives it while the
  application runs, with the same checked copies of SQLite databases. Other files are in the archive as they were read: as
  after a power cut.
- **Buckets** are copied as described above. A site that has only buckets has no archive, only this copy.

A failed backup is a failed run and stores no archive. A site with neither a disk, a shared disk nor a bucket has nothing to
back up and gets no job. Sites with Cloud Deploy stages (`enable_cloud_deploy`) get no files backup.

```bash
kubectl -n NAMESPACE get jobs -l job-type=files-export --sort-by=.metadata.creationTimestamp; \
gcloud storage ls --long "gs://gcs-SERVICE-backups/backups/**" | grep gs:// | sort -k2 | tail -n 1
```

**Restore of a site without a SQL database** is into a NEW site, in three steps:

1. Deploy the new site with `deploy_application = false`. It gets its buckets, and no application.
   If other applications use this site (Elasticsearch, MongoDB or ClickHouse), connect them after step 3: with a reserved
   address the outputs already show an address before anything answers on it.
2. Copy the archive, and the folder `files/` if the old site has buckets, into the new site's backups bucket.
3. Set `deploy_application = true`, `enable_backup_import = true` and `backup_file = "backups/backup-<time>.tar.gz"`, and
   update. The application's pod gets a first step (`files-import`) that runs before the application starts: it unpacks
   the archive onto the new disk (or the site's folder on the shared disk), puts the checked database copies in place and
   copies the buckets back.

**A site that has only buckets** (Loki and Technitium DNS, for example) has no archive, so there is nothing to name in
`backup_file`: leave it as it is. Do steps 1 and 3 as above, and in step 2 copy only the folder `files/`. The step copies
each bucket back from `files/<bucket>/`.

The step never unpacks over files: a disk that already holds a file stops it with an error and nothing is changed, and the
pod does not start. It does its work once: a note in the backups bucket makes every later start of the pod skip it. If a
restore breaks off halfway, the pod stays in `Init:Error` and the update fails after its waiting time (`deployment_timeout`);
the log of the container `files-import` says why. Remove that site and restore into a new one. When the restore is done you
can set `enable_backup_import = false` at the next update; until then every start of the pod reads the note from the
backups bucket first. Restore from Google Drive is not available on GKE.

**A database with PostGIS** (Directus, Medusa, Twenty, Cyclos) comes back completely, with one exception: if somebody added
own coordinate systems to PostGIS's table `spatial_ref_sys`, the restore job stops, because only the database administrator
may write to that table. The log then says `permission denied for table spatial_ref_sys`. No standard installation adds any.

**Does my backup work?** Look at the last runs and at the newest archive. `0/1` or `Failed` means that the run failed; "matched no objects" means that there is no backup at all.

```bash
kubectl -n NAMESPACE get jobs -l job-type=db-export --sort-by=.metadata.creationTimestamp; \
gcloud storage ls --long "gs://gcs-SERVICE-backups/backups/**" | grep gs:// | sort -k2 | tail -n 1
```

**Size of a backup.** The backup job streams the database dump and the files of the shared disk into the bucket, so the size of a site is not limited by the job's memory or disk. Measured: a 1 GB database with 3 GB of files takes about 7 minutes. While a backup is being made, its parts lie in the folder `unfinished-backups/` of the bucket; only a complete archive that was read back once appears in `backups/`. The job removes leftovers of killed runs after a day. Files that change during the backup are counted in the job's log.

**Restore of a large backup.** The import job reads the archive straight from the bucket, so its size does not matter for memory or disk. The update waits up to 2 hours for it. A 3 GB archive with a 1 GB database took 9 minutes. Only `zip` is unpacked in the job first and must fit there. The archive is read to its end before anything is changed, so a damaged one leaves the site as it was.

**Accounts after a restore.** A restore brings the accounts of the backup with it. People sign in with the passwords of the old site, and so does the administrator: the password in the new site's administrator secret does not work, because the restored data holds the old one. Some applications set the administrator's password again from the secret at each start (seen with Radicale and Tolgee): there the new site's password counts. If one is refused, try the other. **Before you remove the old site, copy its administrator password or set a new one in the restored site:** the removal deletes the old site's secret. Sign in with the old password and change it in the application. To keep Secret Manager right, add the password you now use as a new version of that secret.

**Applications with a second database.** Two applications keep data in a second SQL database beside their
own: Dify (which plugins are installed) and ToolJet (the tables people build in ToolJet Database). Each
backup holds both databases in the same archive (`database.sql` and `databases/<label>.sql`), and a
restore loads both. In a new site the restore makes the second database itself. If either database of the
site already has tables, the restore stops before it changes anything. If the second database cannot be
read, the backup fails; it does not leave it out silently.

- A backup made before this holds the first database only. It is restored as before, with a WARNING that
  names the database that stays empty.
- A restore from a `.sql`, `.gz` or `.zip` file brings back the first database
  only and says so. For both, copy the archive into the backups bucket and use `backup_source = "gcs"`.

**Protect the backups like the site itself.** The backup jobs do not add the keys of Secret Manager to an archive. An archive can still hold keys, in two ways.
Many applications make keys of their own and keep them among their data: in the database, or in a file on the shared disk or on a
disk of their own. Such a key is in the backup, because without it the restored site could not use what the key
protects. And some applications write a key they got from Secret Manager into a settings file among their data; where such a file
also holds settings or keys that exist nowhere else, it stays in the backup. So treat an archive as you treat the running site: whoever can read it can read the accounts and
records in it, and with such a key also what the application stored encrypted, or can act as the site. Give read access to the backups bucket only
to people who may administer the site, and protect every copy you make of an archive in the same way.

**Keys after a restore.** Some applications encrypt part of what they store (saved credentials, two-factor secrets, encrypted fields) with a key that the module generates and keeps in a secret of the site. The key is **not** in a backup, and a new site makes a key of its own: after a restore into it the accounts and records are there, but what was stored under the old key cannot be read, and most applications do not say so. For the applications whose module declares such keys (their guides name them, and the output `data_key_secrets` names the secrets), the platform does three things:

- **Every backup notes a fingerprint of each key** (the first 8 characters of its SHA-256, never the key) as the label `rad-data-keys` of the backup object, and the backup job's log names the secrets to keep. Keep the values of those secrets where the copies of your backups are kept: `gcloud secrets versions access latest --secret=NAME`. A copy from bucket to bucket keeps the label; a download and upload does not.
- **A restore compares** the keys of its site with the fingerprints on the backup before it changes anything. If they differ it stops with an error that names each key, what is stored under it, both fingerprints and the ways on. A backup without the label (made before this existed, or uploaded by hand) is restored with a WARNING that names the keys that could not be checked. A restore from Google Drive cannot compare and warns.
- **A new site can be given the old keys**: set `restore_data_keys = { NAME = "the old key" }` at the **first** deployment of the site you restore into. A key is taken only when the site's secret is made: on a site that exists the setting changes nothing, so a site that already holds data under its key keeps it. The value is kept in the deployment's state, as the generated one is; the plan shows it as `(sensitive value)` and no job prints it.

If the site exists already, add the old key as a new version of the site's secret (`gcloud secrets versions add SECRET --data-file=-`, the value on standard input). The site's Kubernetes secret follows Secret Manager within a few minutes; the application reads the key when its pod next starts, so update the site again and restart the workload (`kubectl -n NAMESPACE rollout restart deployment/SERVICE`, or `statefulset/SERVICE`). To restore **without** the old keys on purpose, put an empty object beside the backup, as the error says (`echo -n | gsutil cp - gs://BUCKET/backups/backup-TIME.tar.gz.other-keys`), and update again: the restore goes on and says what cannot be read.

**Replacing the data of a running site (MySQL only).** A restore goes into an empty database; restore into a new site to keep what the old one has. To put a backup back into the same site on purpose, first let the import refuse once: its log prints a command that makes an empty object beside the backup (`BACKUP.GENERATION.DATABASE.replace-data`). Make it and update again (after a restore that ended well: update once with `enable_backup_import = false`, then with `true`). **Everything saved since the backup is then lost**, and files of the backup replace files of the same name on the shared disk; a bucket that is not empty is left as it is. The permission counts once, only for this upload of the backup and only for this database: the job removes it before the first change. If the restore breaks off after that, the next run says so, and you either give the permission again or restore into a new site. PostgreSQL, and a backup from Google Drive, are never restored over data.

A value that a person chose (not generated) is named in these messages and not compared: a short fingerprint of a chosen password would help to guess it. The same goes for a key that the application itself compares at its start (Grafana), and for one that little depends on, such as API tokens that have to be made again: a restore does not stop for those.

**A site with a SQL database and a disk of its own has both in its backup.** Some applications keep
records in the database and files on a disk of their own (`stateful_pvc_enabled`): attachments, uploads,
keys. `db-export` takes the database, the shared disk and the buckets, not that disk. For such a site:

- There is one schedule: the CronJob `SERVICE-files-export`. Its pod first runs the database backup (a job
  `SERVICE-files-database`, made from the `db-export` CronJob's own template), and only when that ended
  well it takes a snapshot of the disk and archives it, as described above. The database is backed up
  first so that the disk is never older than the database: a file that no record points to is harmless, a
  record that points to a missing file is not.
- The two archives of one run have the same name: `backups/backup-TIME.tar.gz` (database, shared disk) and
  `disk-backups/backup-TIME.tar.gz` (the disk). They are a pair. Old archives are removed together: a disk
  archive goes when its database archive has gone.
- The CronJob `SERVICE-db-export` stays, suspended, so that no database backup is made without its disk.
  To make a backup now, start the scheduled job by hand:
  `kubectl -n NAMESPACE create job manual-1 --from=cronjob/SERVICE-files-export`. A job made from
  `SERVICE-db-export` backs up the database only.
- If the disk part fails (for example a disk of the class `standard`, which cannot take a snapshot), the
  database archive of that run stays and can be restored, and the run ends failed with "THE DISK IS NOT
  IN IT". The site then has what it had before this existed: a backup of its database.
- **Restore** as for every site: a new site with `deploy_application = false`, the archives copied into its
  backups bucket (`backups/` and `disk-backups/`, and `files/` if there are bucket copies), then
  `deploy_application = true`, `enable_backup_import = true`, `backup_file = "backups/backup-TIME.tar.gz"` and
  `backup_format = "auto"`.
  The job `db-import` restores the database; the first step of the application's pod restores the disk from
  the archive of the same name, and from no other. If that archive is not in the bucket, the pod does not
  start and its step `files-import` says so. To restore a database backup that has no disk archive on
  purpose (one made before this existed), put an empty object `disk-backups/backup-TIME.none` into the
  bucket and update the site again: the step then goes on and says that the disk is not restored.
  The step prints the exact command, with the name of the bucket and of the backup:
  `echo -n | gsutil cp - gs://BUCKET/disk-backups/backup-TIME.none`. The object speaks for the one backup
  whose name it carries: another backup of the same bucket is still refused without its disk archive.
- The import reads the backups bucket only; `backup_source = "gdrive"` is refused at plan time. Copy a file from Google Drive into that bucket first.

**A disk of an additional service is in the backup too.** Some applications run a second service that keeps data on a disk of
its own (`persistent_volume` of an entry in `additional_services`): RAGFlow's document store, Jitsi's sign-in accounts,
Supabase's uploaded files, PostHog's built-in ClickHouse. For such a site:

- The one schedule is the CronJob `SERVICE-files-export`. It first runs the backup of the rest of the site (the database, or
  without one the shared disk and the buckets) as the job `SERVICE-files-database`, then takes a snapshot of each disk, one
  after the other, and archives it. All archives of a run carry the same time.
- The archive of a service's disk is `disk-backups/<service>/backup-TIME.tar.gz`; it belongs to `backups/backup-TIME.*` and is
  removed with it. A site that has nothing but such a disk, and buckets, has the first one's archive in `backups/` itself.
- If one disk fails, the others are still archived and the run ends failed and names the disk that is not in it.
- **Restore** as above: copy `backups/`, `disk-backups/` and `files/` into the new site's backups bucket. The disk is restored by a
  step `disk-import` in the service's own pod, before the service starts, from the archive of the same run and from no other.
  A backup made before this existed has none: the step stops and prints the command that lets it go on without the disk
  (an empty object `disk-backups/<service>/backup-TIME.none`).
- The class of the disk must be able to make snapshots: `rad-hdd-rwo`, `standard-rwo` and `premium-rwo` can, GKE's own
  `standard` cannot. A disk that exists keeps its class, also when the setting is changed; the run then says that this disk is
  in no backup. The cure is a new site and the application's own export and import.

**A site with a database server of its own beside the application has a checked dump in its backup.** Some applications run
their own database server as a workload beside the application, with its files in the site's folder on the shared disk
(LibreChat's MongoDB). Those files cannot be archived as they are read while the server writes them. A module can therefore
give the backup job a second container, `helper`, with the server's own image: it copies the server's files, starts a server
of its own on the copy, checks it and makes a dump. The archive then holds the dump under `helper_files/` and the
application's own files, not the live database files; the running server and the application are not touched. A restore is
a job `SERVICE-files-import` that runs before the database server and the application are created: it unpacks the files,
loads the dump, compares it with the backup, and only when it has ended well are the two created. It runs once per backup.
An archive made before this is restored as files, and the job says so. See [LibreChat_GKE](LibreChat_GKE.md), Group 17.

### Exploring in GCP — Group 17

**Google Cloud Console:**
- **Backup CronJob:** Navigate to **Kubernetes Engine → Workloads** and filter for `CronJob` resources to find the backup job and its schedule.
- **Backup files (GCS bucket):** Navigate to **Cloud Storage → Buckets** and look for the backup bucket. Confirm backup files are being written and lifecycle rules are applied.
- **Import job:** Navigate to **Kubernetes Engine → Workloads → Jobs** to confirm the import job completed successfully after enabling `enable_backup_import`.

**kubectl / gcloud CLI:**
```bash
# List CronJobs in the namespace (includes backup job)
kubectl get cronjobs -n NAMESPACE

# View recent backup job runs
kubectl get jobs -n NAMESPACE --selector="job-type in (db-export,files-export)" \
  --sort-by=.metadata.creationTimestamp

# Check backup job logs
kubectl logs -n NAMESPACE job/BACKUP_JOB_NAME

# List backup files in the GCS backup bucket
gcloud storage ls gs://BACKUP_BUCKET_NAME/ \
  --recursive --format="table(name,size,timeCreated)"

# View the lifecycle rules on the backup bucket
gcloud storage buckets describe gs://BACKUP_BUCKET_NAME \
  --format="yaml(lifecycle)"
```

---

## Group 18 — Custom SQL Scripts

These variables enable execution of custom SQL scripts against the application database during deployment.

> **On a new site, install the application first and switch custom SQL on afterwards.** The scripts run before the application's first start. A script that creates a table then stops applications that expect an empty database: Umami, for example, ends with "The database schema is not empty" (P3005) and never becomes ready. So leave `enable_custom_sql_scripts` at `false` for the first deployment, check that the site opens, then set it to `true` and update. If a new site is already stuck this way, delete it and deploy it again without custom SQL.

| Variable | Type | Default | Description |
|---|---|---|---|
| `enable_custom_sql_scripts` | `bool` | `false` | When `true`, retrieves SQL script files from the configured GCS bucket and path and executes them against the application database in lexicographic order. Intended for schema migrations, stored procedure installation, or seed data loading that cannot be handled by the application's migration framework. Design scripts to be idempotent (safe to run multiple times). A statement that fails stops the script and the update; what ran before it stays. On a new site the scripts run before the first start of the app: a script that creates tables can stop an app that expects an empty database, so install first and switch this on afterwards. |
| `custom_sql_scripts_bucket` | `string` | `""` | Name of the GCS bucket containing the SQL scripts. The GKE workload service account must have read access to this bucket. Required when `enable_custom_sql_scripts` is `true`. |
| `custom_sql_scripts_path` | `string` | `""` | Path prefix within the GCS bucket from which SQL scripts are retrieved. All `.sql` files under this prefix are executed in lexicographic order. Use a naming convention like `001_create_tables.sql` to control execution order. |
| `custom_sql_scripts_use_root` | `bool` | `false` | Executes the custom SQL scripts as the root database user instead of the application database user. Enable only when scripts require elevated privileges (e.g. `CREATE EXTENSION`, `CREATE ROLE`). |

### Exploring in GCP — Group 18

**Google Cloud Console:**
- **SQL scripts job:** Navigate to **Kubernetes Engine → Workloads → Jobs** to find the SQL scripts job and view its execution history.
- **Script files in GCS:** Navigate to **Cloud Storage → Buckets → *scripts bucket*** to confirm `.sql` files exist at the configured path prefix.

**kubectl / gcloud CLI:**
```bash
# Check SQL scripts job completion
kubectl get job SQL_SCRIPTS_JOB_NAME -n NAMESPACE

# View SQL scripts job logs
kubectl logs -n NAMESPACE job/SQL_SCRIPTS_JOB_NAME

# Confirm script files exist in the GCS bucket
gcloud storage ls gs://BUCKET_NAME/SCRIPTS_PATH --recursive

# Check the GKE workload SA has access to the scripts bucket
gcloud storage buckets get-iam-policy gs://BUCKET_NAME \
  --format="table(bindings.role,bindings.members)"
```

---

> **Choosing how the workload is exposed.** The exposure path is the key decision and spans Groups 19–21. A plain `ClusterIP`/`LoadBalancer` `service_type` gives you a raw IP; a **custom domain** (Group 19) provisions a Google-managed certificate via the Gateway/Ingress and needs a post-deploy DNS record. **Cloud Armor (Group 21)** — the WAF/DDoS layer — requires either a custom domain or a `LoadBalancer` service (enforced at plan time) because it needs an external entry point to attach the policy to, and **`enable_cdn` does *not* require a custom domain** — the Gateway falls back to a derived `<ip>.nip.io` HTTPS certificate. For internal-only tools, prefer **IAP (Group 20)** — but IAP on GKE needs an OAuth client id/secret and a support email (all enforced), so configure those before enabling. Decide the exposure model first, then the security layer that fits it.

## Group 19 — Access & Networking

These variables control custom domain configuration, static IP reservation, network tags, and VPC network selection.

> **Default `nip.io` hostname.** With the default `LoadBalancer` `service_type` and `reserve_static_ip = true`, the deployment derives a default `<reserved-ip>.nip.io` hostname (nip.io is wildcard DNS that resolves `<ip>.nip.io` → that IP). This gives every default GKE deploy a working hostname out of the box — used as the Cloud Monitoring uptime-check host and a convenient browser URL — with no DNS setup. Supply `application_domains` (with `enable_custom_domain = true` for Gateway SSL) to use your own domain instead; the uptime check then probes that domain.
>
> **The Gateway answers only to the site's own names**: the domains in `application_domains`, or the `nip.io` name when there are none. Any other name gets a 404, and an `X-Forwarded-Host` header from outside is dropped. Many apps build the link in a password mail from these headers, so a stranger could otherwise have the owner of an account sent to another site. If you put a proxy of your own in front, let it keep the site's name in the `Host` header.

| Variable | Type | Default | Description |
|---|---|---|---|
| `enable_custom_domain` | `bool` | `false` | Provisions a Kubernetes Gateway API Ingress resource to route traffic using custom hostnames specified in `application_domains`. Required for custom domain SSL termination via Certificate Manager. |
| `application_domains` | `list(string)` | `[]` | Custom domain names to associate with the application Gateway. DNS must be configured to point each domain to the load balancer IP after deployment. Only used when `enable_custom_domain` is `true`. |
| `reserve_static_ip` | `bool` | `true` | Provisions a static external IP address for the load balancer. Strongly recommended for production — ensures a stable IP that DNS records can reliably point to. When `false`, the load balancer receives an ephemeral IP that may change on redeploy. |
| `static_ip_name` | `string` | `""` | Custom name for the static IP address resource. Leave empty to auto-generate. |
| `network_name` | `string` | `""` | Name of the VPC network to use for this deployment. Leave empty to auto-discover a single Services GCP-managed network. Required when more than one Services GCP-managed network exists in the project. |
| `network_tags` | `list(string)` | `["nfsserver"]` | Network tags applied to GKE nodes and pods. Used to target VPC firewall rules. The default `nfsserver` tag is required for NFS connectivity when `enable_nfs` is `true`. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |

> **Switching an existing http site to https interrupts it.** When `enable_custom_domain` goes from `false` to `true`, the site's own http address is deleted. An app with one service has no other address, so it cannot be reached until the certificate of the new address is ready, usually 10 to 60 minutes. Choose a quiet time, and tell the people and programs that use the old address. (Measured once on a live Changedetection site, 27 December 2026: 9 minutes.)

### Exploring in GCP — Group 19

**Google Cloud Console:**
- **Gateway & Ingress:** Navigate to **Kubernetes Engine → Services & Ingress → Gateways, Ingresses & Routes** to view the Gateway resource and its HTTPRoutes.
- **Static IP:** Navigate to **VPC Network → IP addresses** to confirm the static IP is reserved and its address.
- **SSL certificates:** Navigate to **Certificate Manager → Certificates** to view the managed SSL certificates and their provisioning status.
- **DNS configuration:** Use your domain registrar or Cloud DNS to verify `A` records point to the load balancer IP.

**kubectl / gcloud CLI:**
```bash
# View the Gateway resource
kubectl get gateway -n NAMESPACE

# Describe the Gateway to see IP address and routes
kubectl describe gateway APPLICATION_NAME-gateway -n NAMESPACE

# Check certificate provisioning status
gcloud certificate-manager certificates list --project=PROJECT_ID \
  --format="table(name,managed.domains,managed.state)"

# View reserved static IP addresses
gcloud compute addresses list --project=PROJECT_ID \
  --format="table(name,address,addressType,status,region)"

# Verify DNS resolution to the load balancer IP
dig +short DOMAIN_NAME
```

---

## Group 20 — Identity-Aware Proxy

These variables configure Identity-Aware Proxy (IAP) in front of the application using the GKE Gateway API's `GCPBackendPolicy`. IAP requires Google-identity authentication before users can access the application — no application code changes are needed.

> **Note:** IAP on GKE requires pre-created OAuth 2.0 credentials. Unlike Cloud Run, these cannot be auto-generated by the module. Both `iap_oauth_client_id` and `iap_oauth_client_secret` must be created manually in **APIs & Services → Credentials** before enabling IAP.

| Variable | Type | Default | Description |
|---|---|---|---|
| `enable_iap` | `bool` | `false` | Enables Identity-Aware Proxy for the application via `GCPBackendPolicy` on the Gateway. When `true`, configure `iap_authorized_users` and `iap_authorized_groups` before enabling — an empty allowlist means 100% of requests return HTTP 403. |
| `iap_authorized_users` | `list(string)` | `[]` | Individual users or service accounts granted access through IAP. Format: `"user:email@example.com"` or `"serviceAccount:sa@project.iam.gserviceaccount.com"`. Only active when `enable_iap` is `true`. |
| `iap_authorized_groups` | `list(string)` | `[]` | Google Groups granted access through IAP. Format: `"group:name@example.com"`. Preferred over individual users for team-level access management. Only active when `enable_iap` is `true`. |
| `iap_oauth_client_id` | `string` | `""` | OAuth 2.0 Client ID for the IAP backend service. Must be pre-created in the GCP Console. Required when `enable_iap` is `true`. |
| `iap_oauth_client_secret` | `string` | `""` | OAuth 2.0 Client Secret corresponding to `iap_oauth_client_id`. Required when `enable_iap` is `true`. Treated as sensitive. |
| `iap_support_email` | `string` | `""` | Support email address displayed on the OAuth consent screen. Required when `enable_iap` is `true`. Must be a valid email or Google Group address. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

> **Several apps with IAP in one project share their access list.** Access is granted for the whole project, not for one
> app: a person allowed into one GKE app with IAP also passes the Google sign-in of every other app with IAP in that project,
> on GKE and on Cloud Run. (Cloud Run apps give access to themselves only, from release 12 on.)
> The app's own sign-in, where it has one, still applies. So have only one app with IAP per project, or allow the same
> people into all of them. Removing one of these apps, or a person from its list, can also shut people out of the others;
> updating the other app gives them access again, usually after a few minutes.

### Exploring in GCP — Group 20

**Google Cloud Console:**
- **IAP status:** Navigate to **Security → Identity-Aware Proxy** to confirm the backend is listed with IAP enabled.
- **Authorised members:** Click the backend entry and review the **Principals** tab to verify expected users and groups have `IAP-secured Web App User` access.
- **GCPBackendPolicy:** Navigate to **Kubernetes Engine → Workloads** and look for the `GCPBackendPolicy` resource in the namespace.

**kubectl / gcloud CLI:**
```bash
# View the GCPBackendPolicy to confirm IAP configuration
kubectl get gcpbackendpolicy -n NAMESPACE -o yaml

# Check IAM bindings for IAP on the backend service
gcloud compute backend-services list --project=PROJECT_ID \
  --format="table(name,iap.enabled,iap.oauth2ClientId)"

# List IAP-enabled resources
gcloud iap web get-iam-policy \
  --resource-type=backend-services \
  --service=BACKEND_SERVICE_NAME \
  --project=PROJECT_ID \
  --format="table(bindings.role,bindings.members)"
```

---

## Group 21 — Cloud Armor & CDN

These variables configure a Cloud Armor WAF security policy attached to the GKE Gateway backend, and optional Cloud CDN via the Gateway API load balancer.

> **Note:** On GKE only **Cloud CDN** is mutually exclusive with IAP on the same Gateway backend (`iap.tf` requires `enable_cdn = false`). Cloud Armor is *not* — it is in fact the recommended way to satisfy IAP's HTTPS-Gateway requirement without owning a domain, because it activates the Gateway and gets a zero-config `nip.io` certificate.

> **Note on CDN:** The `GCPBackendPolicy` CRD does not expose a CDN configuration field. After deployment with `enable_cdn = true`, Cloud CDN must be enabled on the backend service out-of-band via `gcloud compute backend-services update --enable-cdn` or by attaching a `GCPHTTPFilter` on supported GKE versions.

> **What the rules block.** They stop common SQL injection, script, file path and command attacks, and let ordinary sign-ins, texts and uploads through. They do not replace updates of the application itself, and long texts full of shell commands can be rejected.

| Variable | Type | Default | Description |
|---|---|---|---|
| `enable_cloud_armor` | `bool` | `false` | Attaches a Cloud Armor security policy to the GKE Gateway backend, enabling WAF rules, DDoS protection, and IP-based access controls. Requires `enable_custom_domain = true` or `service_type = "LoadBalancer"`. |
| `admin_ip_ranges` | `list(string)` | `[]` | CIDR IP ranges exempted from Cloud Armor WAF rules. Typically used for trusted operations networks or CI/CD systems. Only effective when `enable_cloud_armor` is `true`. Also used as the admin access level in VPC-SC perimeters — an empty list causes VPC-SC provisioning to be skipped with a warning. |
| `cloud_armor_policy_name` | `string` | `"default-waf-policy"` | Name of the Cloud Armor security policy to attach. Override to reference a custom policy. The inline policy includes rules for SQLi, XSS, LFI, RCE, and rate limiting (500 req/min per IP). |
| `enable_cdn` | `bool` | `false` | Routes the application through the Gateway API load balancer in preparation for Cloud CDN. A custom domain is **not** required — the validation that once demanded one was relaxed (`validation.tf` comment 20), since the Gateway provisions HTTPS out of the box via a derived `<ip>.nip.io` certificate. See note above regarding out-of-band CDN activation. |

### Exploring in GCP — Group 21

**Google Cloud Console:**
- **Cloud Armor policy:** Navigate to **Network security → Cloud Armor policies** to view the policy, its rules, and attached backend services.
- **Load balancer backend:** Navigate to **Network services → Load balancing** to confirm the Cloud Armor policy is attached to the backend.
- **CDN status:** In the load balancer backend details, confirm Cloud CDN is shown as enabled.

**gcloud CLI:**
```bash
# List Cloud Armor security policies
gcloud compute security-policies list --project=PROJECT_ID \
  --format="table(name,description)"

# Describe a Cloud Armor policy and view its rules
gcloud compute security-policies describe POLICY_NAME \
  --project=PROJECT_ID --format="yaml(rules)"

# Check if Cloud CDN is enabled on a backend service
gcloud compute backend-services describe BACKEND_SERVICE_NAME \
  --global --format="yaml(enableCDN,securityPolicy)"

# Enable Cloud CDN on a backend service (out-of-band activation)
# gcloud compute backend-services update BACKEND_SERVICE_NAME \
#   --global --enable-cdn
```

---

## Group 22 — VPC Service Controls & Audit Logging

These variables control VPC Service Controls (VPC-SC) perimeter enforcement and project-level audit logging.

> **Note:** Roll out VPC-SC in dry-run mode first (`vpc_sc_dry_run = true`, the default). Review the dry-run violation logs before flipping to enforcement. VPC-SC requires a GCP organization — standalone projects have no organization and the perimeter is silently skipped with a warning.

| Variable | Type | Default | Description |
|---|---|---|---|
| `enable_vpc_sc` | `bool` | `false` | When `true`, provisions a VPC-SC perimeter around the GCP APIs used by this module. Restricts API access to within-VPC and approved identities, preventing data exfiltration. Auto-skips with a warning for standalone projects, folder-nested projects without `organization_id`, and deployments with empty `admin_ip_ranges`. |
| `vpc_cidr_ranges` | `list(string)` | `[]` | VPC subnet CIDR ranges for the VPC-SC network access level. When empty, subnets are auto-discovered from the VPC network. |
| `vpc_sc_dry_run` | `bool` | `true` | When `true`, VPC-SC violations are logged but not blocked. Set to `false` only after validating that the dry-run logs are free of unintended denials. |
| `organization_id` | `string` | `""` | GCP Organization ID for the VPC-SC Access Context Manager policy. Auto-discovered from the project when empty. Must be set explicitly when the project is nested under a folder. |
| `enable_audit_logging` | `bool` | `false` | Enables detailed Cloud Audit Logs (`DATA_READ`, `DATA_WRITE`, `ADMIN_READ`) for all GCP services in the project, plus per-service overrides for Secret Manager and Cloud KMS. Recommended for compliance-sensitive environments (PCI-DSS, HIPAA, SOC 2). Increases Cloud Logging costs. |

### Exploring in GCP — Group 22

**Google Cloud Console:**
- **VPC-SC perimeter:** Navigate to **Security → VPC Service Controls** to confirm the perimeter exists and its restricted services list.
- **Dry-run violations:** Navigate to **Logging → Logs Explorer** and filter for `VpcServiceControlAuditMetadata` to identify API calls being denied.
- **Audit logging:** Navigate to **IAM & Admin → Audit Logs** to confirm `Admin Read`, `Data Read`, and `Data Write` are enabled.

**gcloud CLI:**
```bash
# List VPC-SC access policies in the organization
gcloud access-context-manager policies list \
  --organization=ORGANIZATION_ID

# List VPC-SC perimeters under the access policy
gcloud access-context-manager perimeters list \
  --policy=POLICY_NAME \
  --format="table(name,status.resources,status.restrictedServices)"

# Check VPC-SC dry-run violation logs
gcloud logging read \
  'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project=PROJECT_ID --limit=20 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName,protoPayload.metadata.dryRun)"

# Confirm project-level audit config
gcloud projects get-iam-policy PROJECT_ID \
  --format="yaml(auditConfigs)"
```

---

## Deployment Prerequisites & Dependency Analysis

This section summarises every external dependency for deploying `App GKE`. Dependencies are grouped by failure mode.

> **Notation:** *Self-provisioned* means the module creates the resource automatically on first deployment — no manual prerequisite is required.

---

### Tier 1 — Hard Prerequisites

These configurations will prevent deployment from succeeding, or prevent the GKE workload from reaching a healthy state, if the listed prerequisite is not satisfied.

| Feature | Variable(s) | Requirement |
|---|---|---|
| **Secret Manager references** | `secret_environment_variables` | Every secret named in the map must exist in Secret Manager before deployment. Create the secret first, then deploy. |
| **Custom SQL scripts** | `enable_custom_sql_scripts = true` | The GCS bucket in `custom_sql_scripts_bucket` must exist and all `.sql` files must be uploaded to `custom_sql_scripts_path` before deployment. |
| **Database backup import** | `enable_backup_import = true` | The backup file named in `backup_file` must exist in the backups bucket before deployment. A missing file causes the import Kubernetes Job to fail immediately. |
| **CI/CD pipeline** | `enable_cicd_trigger = true` | A GitHub repository must be accessible and either a GitHub Personal Access Token (scopes: `repo`, `admin:repo_hook`) or a GitHub App installation ID must be provided. |
| **Custom container build** | `container_image_source = "custom"` | Requires the same GitHub repository connection and credentials as `enable_cicd_trigger`. Cloud Build fails if the repository is unreachable. |
| **IAP** | `enable_iap = true` | Pre-created OAuth 2.0 client ID and secret from **APIs & Services → Credentials**. Unlike Cloud Run, these cannot be auto-generated. An OAuth consent screen must exist before the GCPBackendPolicy can be created. |
| **VPC Service Controls (folder-nested projects)** | `enable_vpc_sc = true` + folder-nested project | `organization_id` must be supplied explicitly for folder-nested projects — auto-discovery is disabled. Without it, the perimeter is skipped with a warning. |
| **VPC Service Controls (admin lockout protection)** | `enable_vpc_sc = true` | `admin_ip_ranges` must contain at least one CIDR range. An empty list causes the perimeter to be skipped to prevent an admin lockout. |
| **Inline GKE — second apply required** | Inline GKE cluster provisioning | On the first deployment of an inline GKE cluster, `kubernetes_ready` output is `false` — the cluster is created but its endpoint is not yet readable, so all Kubernetes resources are skipped. The CI/CD pipeline must detect this value and run a second deployment to complete application deployment. |

---

### Tier 2 — Silent Failures

These configurations deploy successfully but will not function correctly at runtime.

| Feature | Variable(s) | Failure mode | Resolution |
|---|---|---|---|
| **Redis cache** | `enable_redis = true` + explicit `redis_host` | `REDIS_HOST` and `REDIS_PORT` are injected into the pod but the application cannot connect if no Redis service exists at the specified address. The deployment succeeds with no error. | Provision a Cloud Memorystore instance or deploy Services GCP which provides a shared instance auto-discovered when `redis_host` is blank. |
| **Secret rotation** | `secret_rotation_period` | The Pub/Sub rotation notification fires at the configured interval but **no secret value is actually rotated**. The notification is only a trigger — a handler must be implemented separately. | Use `enable_auto_password_rotation = true` for the database password (handled automatically), or implement a separate Cloud Function or Kubernetes CronJob to rotate other secrets. |
| **Service mesh** | `configure_service_mesh = true` (external cluster) | The `istio-injection: enabled` namespace label is applied but no Istio control plane serves it if ASM is not running on the cluster. Pods start but sidecar containers remain in `ContainerCreating`. | Confirm Cloud Service Mesh or Anthos Service Mesh is installed and operational on the target cluster before enabling. |

---

### Tier 3 — Soft Prerequisites

These features deploy successfully but require a manual step before they become fully operational.

| Feature | Variable(s) | Required action |
|---|---|---|
| **Custom domain** | `application_domains` (with `enable_custom_domain = true`) | After deployment, create **DNS A records** for each domain pointing to the load balancer's external IP (shown in deployment outputs). Google-managed SSL certificate provisioning begins automatically after DNS propagation and typically completes within 10–60 minutes. |
| **Cloud CDN** | `enable_cdn = true` | After deployment, enable Cloud CDN on the Gateway's backend service out-of-band: `gcloud compute backend-services update BACKEND_NAME --global --enable-cdn`. The module cannot enable CDN itself due to a limitation in the `GCPBackendPolicy` CRD. |
| **Backup file staging** | `enable_backup_import = true` | The backup file must be uploaded to the backups bucket before the deployment that enables this flag. |

---

### Previously Manual — Now Self-Provisioned

| Feature | Variable(s) | How it is now handled |
|---|---|---|
| **Binary Authorization attestor, policy & KMS key** | `enable_binary_authorization = true` | `App_Common/modules/app_security` idempotently creates the KMS signing keyring, `binauthz-signer` key, `pipeline-attestor` note, attestor, and Binary Authorization policy. If Services GCP provisioned these resources first, the scripts detect and reuse them. |
| **CMEK keyring for storage encryption** | `manage_storage_kms_iam = true` | `App_Common/modules/app_cmek` idempotently creates the `${project_id}-cmek-keyring` keyring and `storage-key` CryptoKey before the storage IAM binding is applied. Safe to enable on the first deployment. |
| **VPC Service Controls perimeter** | `enable_vpc_sc = true` | `App_Common/modules/app_vpc_sc` auto-discovers the organization ID, reuses any existing Access Context Manager policy, provisions four per-deployment access levels (VPC, admin IPs, IAP, CI/CD), and creates a `PERIMETER_TYPE_REGULAR` service perimeter. Defaults to `vpc_sc_dry_run = true`. |

---

### Dependency on Services GCP for Shared Resources

Services GCP is declared as a module dependency but is **not required** for a standalone deployment. The module self-provisions all necessary infrastructure inline when Services GCP has not been deployed. However, deploying Services GCP first is strongly recommended when multiple application modules share the same GCP project.

Two standalone deployments cannot share one tenant: the inline network is named after the tenant, so the second deployment stops because that network already exists. Give it another `tenant_id`, or deploy Services GCP. A second deployment that already runs on the network of the first one stops the same way at its next update, and nothing is removed.

| Resource | Without Services GCP | With Services GCP |
|---|---|---|
| **VPC network** | Module auto-provisions an inline VPC, subnet, Cloud NAT, and Cloud Router. | Module attaches to the shared centrally-managed VPC. Simplifies firewall management and avoids per-project VPC quota consumption. |
| **GKE cluster** | Module auto-provisions an inline GKE Autopilot cluster using `prereq_gke_subnet_cidr`. A second deployment run is required to deploy application resources after the cluster is ready. For more than one GKE application in a network, first create the shared cluster with Services_GCP: most applications cannot set that range, so a second own cluster would fail on it. | Module auto-discovers and targets the shared GKE cluster. No cluster creation or second-run requirement. |
| **Cloud SQL instance** | Module auto-provisions a dedicated Cloud SQL instance per deployment. Each deployment incurs the full instance cost. | Module auto-discovers and connects to the shared Cloud SQL instance, provisioning only a separate database and user within it. Eliminates per-deployment instance cost. |
| **NFS / Filestore** | Module auto-provisions an inline NFS GCE VM. Single point of failure with no managed backups. | Module auto-discovers the centrally managed Filestore instance. Enterprise-grade NFS with guaranteed throughput and managed snapshots. |
| **Redis / Memorystore** | `enable_redis = true` with a blank `redis_host` falls back to the NFS VM's IP. Requires a Redis-compatible service running on that VM. | A blank `redis_host` uses the `Services GCP` NFS VM (`create_network_filesystem`), which also runs Redis. A Memorystore (`create_redis`) is **not** auto-discovered: set `redis_host` to its IP. With neither, the plan fails (see below). |
| **Artifact Registry** | Module auto-creates a per-deployment Artifact Registry repository. | Module auto-discovers and uses the shared registry, enabling image reuse and consistent vulnerability scanning across deployments. |

> **What a site made for itself stays.** A site without `Services GCP` has its own database instance, file server or cluster. An update never removes them because of what else is found in the project: the plan stops with a message, before anything changes, when `network_name`, `sql_instance_name` or another of these names points elsewhere, when `Services GCP` was added later or while `deploy_application` is switched off on a site with its own cluster. Naming the site's own database instance is harmless. To move such a site to `Services GCP`, make a backup, deploy the site again under another `tenant_id` with that backup, and remove the old site.

> **Removing an application with a network of its own** from a project that also holds a `Services GCP` tenant can block later updates of
> that tenant (`Error 403: Required 'compute.networks.get' permission`). One command cures it, best run right after the removal: see
> [After one of two tenants in the same project was removed](Services_GCP.md#after-one-of-two-tenants-in-the-same-project-was-removed).

> **A resource this application needs but `Services GCP` does not provide fails the plan.** Once a `Services GCP` network is found, a missing PostgreSQL, MySQL, network file system or Redis is never created inline and never silently skipped; the **plan** fails before anything is created, naming the `Services GCP` setting to switch on:
>
> | Needed when | Counts as present | Plan error |
> |---|---|---|
> | `database_type` is PostgreSQL | a Services GCP PostgreSQL instance (or `sql_instance_name`) | "This application needs a PostgreSQL database, but none exists in this project. Update Services_GCP with create_postgres = true, then deploy again." |
> | `database_type` is MySQL | a Services GCP MySQL instance (or `sql_instance_name`) | "This application needs a MySQL database, but none exists in this project. Update Services_GCP with create_mysql = true, then deploy again." |
> | `enable_nfs` (or the application's own default) | the Services GCP NFS VM (`create_network_filesystem`) **or** a Services GCP Filestore (`create_filestore_nfs`), or `nfs_instance_name` | "This application needs a network file system, but none exists in this project. Update Services_GCP with create_network_filesystem = true, then deploy again." |
> | `enable_redis` with a blank `redis_host` | the Services GCP NFS VM, which also runs Redis. A Filestore runs no Redis and a Memorystore is not discovered: with Memorystore, set `redis_host` | "This application needs Redis, but none exists in this project. Update Services_GCP with create_network_filesystem = true (its file server also runs Redis), or set redis_host to a Redis you already have (such as a Memorystore from create_redis = true), then deploy again." |
>
> Only a **definite** "none" gives these messages. When the lookup itself fails (a gcloud error or timeout), the plan fails with a different message saying the project *could not be checked* and to deploy again; it never claims the resource is missing. (The Compute Engine NFS lookup already fails the plan with gcloud's own error; a disabled Cloud SQL or Filestore API counts as a definite none.) An application that needs none of these is unaffected, and standalone mode (no `Services GCP` network) still builds its own copies exactly as before. The checks are preconditions on `terraform_data.validate_configuration`: an update of a deployment whose resource has since been removed fails the same way, while `tofu destroy` (and the destroy pipeline's `apply -refresh-only`) is not blocked, since preconditions are not evaluated for a resource being destroyed (refresh-only reports them as warnings).

---

## Configuration Pitfalls & Sensible Defaults

> Risk levels: **Critical** (data loss, full outage, or security breach) — **High** (service unavailable or significant degradation) — **Medium** (degraded function or increased cost) — **Low** (minor impact).

> **Many invalid combinations are caught at plan time.** The module carries 37 cross-variable preconditions in `validation.tf`, plus per-variable `validation` blocks and 3 further preconditions that live next to the resources they guard (`deployment.tf`, `iap.tf`, `prerequisites.tf`). So a large class of misconfiguration fails the **plan** with a clear, named error before any resource is created. Rows below marked **🛡 plan-time** are rejected up front — you never reach the consequence. Unmarked rows are *runtime* or *operational* hazards (a wrong port, a CIDR change, a destructive rename) the module cannot decide for you. A clean plan confirms the value/combination rules passed; it does not validate that a port matches your app or that a rename is intentional.

| Variable | Sensible Default | Risk | Consequence of Incorrect Value |
|---|---|---|---|
| `container_image_source` + `container_image` | `"custom"` (build from source), or `"prebuilt"` **with** a non-empty `container_image` | **High** 🛡 plan-time | `"prebuilt"` with an empty `container_image` has no image URI to deploy — now rejected at plan time. |
| `mount_nfs` (jobs) + `enable_nfs` | Enable NFS when any job mounts it | **High** 🛡 plan-time | A job with `mount_nfs = true` while `enable_nfs = false` (and no discoverable NFS server) references a volume that does not exist — now rejected at plan time. |
| `enable_postgres_extensions` / `enable_mysql_plugins` + `database_type` | Match the toggle to the engine family | **Medium** 🛡 plan-time | Enabling Postgres extensions on a MySQL engine (or vice-versa) is rejected at plan time. *(Defect fixed: the MySQL allow-list now correctly includes `MYSQL_8_0`, previously rejected in error.)* |
| `redis_port` | `"6379"` | **Low** 🛡 plan-time | A non-numeric or out-of-range port is rejected at plan time rather than producing an unreachable `REDIS_PORT`. |
| `application_name` | Short, lowercase, hyphen-safe (e.g. `"myapp"`, `"payments-api"`) | **Critical** | Embedded in every GCP and Kubernetes resource name (namespace, services, secrets, SQL instance, GCS buckets). **Never change after first deployment** — all named resources are destroyed and recreated, causing complete data loss and a new empty database. |
| `tenant_id` | Match environment: `"prod"`, `"staging"`, `"dev"` | **Critical** | Embedded in all resource names alongside `application_name`. **Never change after first deployment** — same consequence as changing `application_name`: full resource recreation, data loss, and a new empty deployment running beside the orphaned old one. |
| `quota_memory_requests` / `quota_memory_limits` | Binary unit suffix required: `"4Gi"`, `"8192Mi"` — never a bare integer | **Critical** | A bare integer such as `"4"` is interpreted by Kubernetes as **4 bytes**. The ResourceQuota is created but every pod is rejected at scheduling time with `exceeded quota: requests.memory`. The namespace is effectively dead until the quota is corrected. |
| `stateful_pvc_enabled` + `workload_type` | `stateful_pvc_enabled = true` automatically resolves to `StatefulSet` — do not also set `workload_type = "Deployment"` | **Critical** | `stateful_pvc_enabled = true` with `workload_type = "Deployment"` fails validation at plan time. Terraform refuses to apply. |
| `container_port` | Must exactly match what the application server binds to (e.g. `8080`, `3000`, `5000`) | **Critical** | Port mismatch: Kubernetes liveness and readiness probes fail on every pod. All pods enter a `CrashLoopBackOff` restart loop. The Deployment never reaches `Ready`. Service is offline. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` — **pin to the applied value and never change it** | **Critical** | Changing after the inline GKE cluster has been created destroys and recreates the subnet, which forces GKE cluster replacement. All workloads on the cluster are lost. CIDRs must be unique across all GKE deployments in the project — overlapping CIDRs cause VPC peering failures. |
| `prereq_subnet_cidr_override` | `""` initially; **pin to the output CIDR value from the first deployment** on all subsequent deployments | **Critical** | Left blank on subsequent deployments when the inline VPC subnet already exists: Terraform may auto-assign a new CIDR, triggering subnet replacement which forces GKE cluster recreation and complete data loss. |
| `enable_iap` + `iap_oauth_client_id` / `iap_oauth_client_secret` | Both OAuth credentials must be pre-created before enabling IAP | **Critical** | `enable_iap = true` without valid `iap_oauth_client_id` and `iap_oauth_client_secret`: the `GCPBackendPolicy` deployment fails. No traffic is routed. IAP on GKE requires pre-created OAuth credentials — unlike Cloud Run IAP, these cannot be auto-generated. |
| `enable_iap` + `iap_authorized_users` / `iap_authorized_groups` | Always populate at least one user or group before enabling IAP | **Critical** | `enable_iap = true` with empty user and group lists: **100% of requests return HTTP 403**. The service is deployed and reachable but no identity is granted access. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` until CI pipeline produces valid attestations; then `"REQUIRE_ATTESTATION"` | **Critical** | `"REQUIRE_ATTESTATION"` before attestations: **all pod deployments are blocked** with `Image is not attested` in pod events. Emergency rollbacks are also blocked. `"ALWAYS_DENY"` blocks all deployments including hotfixes. |
| `enable_vpc_sc` + `vpc_sc_dry_run` | Always enable with `vpc_sc_dry_run = true` first; review audit logs before enforcing | **Critical** | `vpc_sc_dry_run = false` on first enable without validating: GKE node pulls from Artifact Registry, Cloud SQL Auth Proxy calls, and Secret Manager reads can all fail simultaneously. |
| `cloud_deploy_stages` prod stage | `require_approval = true` on the production stage | **Critical** | `require_approval = false` with `auto_promote = true` on prod: a successful staging deployment automatically promotes to production without human review. A broken migration or bad image reaches production automatically. |
| `enable_backup_import` | `false` (default) — set `true` only for the one deployment where you want to restore | **Critical** | The job runs again when `backup_file` or `backup_format` changes, or when `enable_cloudsql_volume` is switched off. A backup with a restore note is left alone. With any other file, on a site whose database has tables the job refuses, changes nothing, and the deployment fails. **Set back to `false` immediately after a successful restore.** |
| `session_affinity` | `"ClientIP"` for stateful applications requiring sticky sessions | **High** | `"None"` for a stateful app: requests are distributed across pods randomly, causing session loss — users are logged out or experience broken multi-step workflows. |
| `enable_pod_disruption_budget` | `true` — always keep enabled in production | **High** | `false`: during GKE Autopilot node upgrades, all pods may be evicted simultaneously. With `min_instance_count = 1`, the single pod is evicted and the application is fully unavailable during the upgrade. |
| `pdb_min_available` | `"1"` for multi-replica; `"0"` for single-replica workloads | **High** | `"1"` with a single-replica deployment: GKE cannot drain the node for upgrades — the budget is never satisfiable with one pod. Node upgrades are permanently blocked and the cluster falls behind on security patches. |
| `max_instance_count` | Size to `≤ Cloud SQL max_connections / connections_per_pod` | **High** | Too high: exhausts Cloud SQL connection pool, causing `FATAL: sorry, too many clients already` for all pods. Too low: limits throughput under load, causing request queuing and latency spikes. |
| `enable_network_segmentation` | `false` initially; enable only after mapping all inter-namespace traffic flows | **High** | Enabling without understanding traffic patterns blocks legitimate pod-to-pod communication. Symptoms: database connections time out, initialization jobs hang, health probes fail. Debug with `kubectl describe networkpolicy -n NAMESPACE`. |
| `enable_image_mirroring` | `true` (default; strongly recommended) | **High** | `false`: GKE nodes pull from external registries. Docker Hub rate limits cause `ErrImagePull` during peak deployments. In VPC-SC environments, external registry access is blocked — all pod starts fail. |
| `enable_resource_quota` + `quota_memory_*` / `quota_cpu_*` | Set quota values ≥ sum of all containers' requests in the namespace | **High** | Values lower than the workload's aggregate resource requests: pods fail to schedule with `exceeded quota` events. Initialization jobs and CronJobs also fail. The namespace is unusable until quotas are raised. |
| `enable_auto_password_rotation` + `rotation_propagation_delay_sec` | Enable only after validating the rotation pipeline; keep `rotation_propagation_delay_sec` ≥ `90` | **High** | Too short: the old credential is revoked before all pods restart with the new version. Connection pool exhaustion causes HTTP 500 errors until all pods complete a restart cycle. |
| `workload_type` | `"Deployment"` for stateless apps; `"StatefulSet"` for apps requiring stable pod identity | **High** | `"Deployment"` for a workload needing persistent volume identity: pods receive different PVCs on restart, causing data inconsistency. `"StatefulSet"` for a stateless app: unnecessary scheduling overhead and slower rolling updates. |
| `kubernetes_ready` output | Check this output before depending on Kubernetes resources in a pipeline | **High** | On the first deployment of an inline cluster, `kubernetes_ready = false` — all Kubernetes resources are excluded. A **second deployment run** is required to deploy application resources. Skipping leaves infrastructure provisioned but no application deployed. |
| `enable_topology_spread` + `topology_spread_strict` | `topology_spread_strict = false` unless you have ≥ 3 replicas across ≥ 3 zones | **Medium** | `topology_spread_strict = true` with fewer than 3 replicas or zones: new pods remain `Pending` indefinitely with `FailedScheduling` events referencing topology constraints. |
| `enable_redis` | `false` for apps that do not use Redis | **Medium** | Leaving `true` for a non-Redis app: `REDIS_HOST` defaults to the NFS server IP. If no Redis service is running there, the application logs connection errors on every startup. |
| `secret_rotation_period` | `"2592000s"` (30 days) — must include the `s` suffix | **Medium** | Omitting the `s` suffix (e.g. `"2592000"`): Secret Manager rejects the configuration at apply time. Rotation notifications are never registered and automatic rotation never fires. |
| `backup_retention_days` | `7` for dev; `30` for production | **Medium** | `1` or `0`: almost no recovery window — a mistake is only reversible within 24 hours. Too high: storage costs grow unboundedly. Balance based on your RPO requirements. |
| `configure_service_mesh` | `false` until ASM is confirmed operational on the cluster | **Medium** | Enabling without required Fleet/ASM APIs enabled: the deployment fails with `API not enabled`. Enabling on a shared cluster without a running ASM control plane: pods start but sidecar containers remain in `ContainerCreating` indefinitely. |

---

### "already exists" at a first installation: the name is in use

Every name (service, namespace, secrets, buckets, database) comes from the project, `application_name` and `tenant_id`. The same application can therefore be deployed **once per tenant**, on Cloud Run **or** on GKE. A first installation checks this before it changes anything and stops with, for example, `ERROR: the secret ... already exists and holds a value` or `ERROR: the bucket ... already exists and may belong to a working site`. Nothing was deleted, and the first deployment goes on working.

- **You want a second one:** remove the refused deployment (this leaves the first one alone, with the exception below) and deploy again with another `application_name` or `tenant_id`.
- **The first one no longer exists** and these are its remains: save what you still need, above all the backups bucket, delete the named secrets and buckets by hand and deploy again. A database that is still there is used again, with its data.
- **The log of the portal says `Imported ... it already existed live`:** do **not** remove the refused deployment. The portal's repair step has added buckets of the first one to it, and removing it would empty them. Take them out of its state first (`tofu state rm`), or ask support.
- **You are updating a site that works:** delete nothing; no data was changed. The site was installed before 8 June 2026 and never updated since, so the check runs for the first time and finds the site's own secrets. Update once with the environment variable `RAD_NAMES_ARE_MINE=true` set for `tofu apply`: the check then leaves everything as it is. The portal has no field for this; ask support there.

Versions before December 2026 deleted the secrets and the backups bucket of the first deployment here and reported success. With such a version, never deploy an application a second time for the same tenant.

## Outputs

The module exposes the following outputs after a successful deployment.

### Service Information

| Output | Description |
|---|---|
| `service_name` | Name of the Kubernetes Service |
| `namespace` | Kubernetes namespace where the application is deployed |
| `service_url` | Service URL — external URL if LoadBalancer with static IP, otherwise internal cluster URL |
| `service_external_ip` | External LoadBalancer IP (if static IP is reserved); `null` when not reserved |
| `service_cluster_ip` | ClusterIP of the base Kubernetes Service; `null` when Cloud Deploy is active |
| `stage_service_cluster_ips` | Map of stage name → ClusterIP for stage-specific Services when `enable_cloud_deploy = true`; empty map otherwise |
| `additional_service_urls` | Map of additional service names to their URLs (external LoadBalancer IP if available, otherwise internal cluster URL) |
| `kubernetes_ready` | `true` when the GKE cluster endpoint is available and all Kubernetes resources are deployed. `false` on the first deployment of an inline cluster — a second deployment run is required. |

### Database

| Output | Description |
|---|---|
| `database_instance_name` | Name of the Cloud SQL instance; `null` when `database_type = "NONE"` |
| `database_name` | Name of the application database within the instance |
| `database_user` | Name of the application database user |
| `database_host` | Database host (`127.0.0.1` via Cloud SQL Auth Proxy) |
| `database_port` | Database port |
| `database_password_secret` | Secret Manager secret name containing the database password |

### Storage

| Output | Description |
|---|---|
| `storage_buckets` | Map of bucket logical name → bucket name for all provisioned GCS buckets; empty map when `create_cloud_storage` is `false` |
| `stage_storage_buckets` | The buckets of the Cloud Deploy stages: name suffix → stage → bucket name; nothing under a suffix without stages |

### Network

| Output | Description |
|---|---|
| `network_name` | VPC network name used by the deployment |
| `network_exists` | Whether the VPC network was found (`true`/`false`) |
| `regions` | Available GCP regions in the VPC |
| `region` | GCP region where the application is deployed |

### NFS

| Output | Description |
|---|---|
| `nfs_server_ip` | Internal IP of the NFS server *(sensitive)*; `null` when NFS is disabled or no server exists |
| `nfs_mount_path` | Container filesystem path where the NFS volume is mounted |
| `nfs_share_path` | Export path on the NFS server |

### Container & Registry

| Output | Description |
|---|---|
| `container_image` | Fully qualified container image URI used by the deployed workload |
| `container_registry` | Artifact Registry repository name; `null` when no custom build is configured |

### Monitoring

| Output | Description |
|---|---|
| `monitoring_enabled` | Whether Cloud Monitoring is configured (`true`/`false`) |
| `monitoring_notification_channels` | List of Cloud Monitoring notification channel names |
| `uptime_check_names` | List of uptime check configuration names |

### Deployment Metadata

| Output | Description |
|---|---|
| `deployment_id` | Unique deployment identifier (auto-generated random hex suffix) |
| `tenant_id` | Tenant identifier derived from `tenant_id` |
| `resource_prefix` | Naming prefix applied to GCP resources in this deployment |
| `project_id` | GCP project ID |
| `project_number` | GCP project number |

### Jobs

| Output | Description |
|---|---|
| `initialization_jobs` | Map of job key → Kubernetes Job name for all provisioned initialization jobs |
| `cron_jobs` | Map of job key → Kubernetes CronJob name for all provisioned cron jobs |
| `statefulset_name` | Name of the StatefulSet when `workload_type = "StatefulSet"` (or `stateful_pvc_enabled = true`); `null` otherwise |
| `nfs_setup_job` | Kubernetes Job name for the NFS setup job; `null` when not created |
| `db_import_job` | Kubernetes Job name for the database import job; `null` when not created |

### CI/CD

| Output | Description |
|---|---|
| `cicd_enabled` | Whether the CI/CD pipeline is enabled |
| `github_repository_url` | GitHub repository URL connected to Cloud Build |
| `github_repository_owner` | GitHub repository owner / organisation |
| `github_repository_name` | GitHub repository name |
| `artifact_registry_repository` | Object containing `name`, `location`, and `url` of the Artifact Registry repository; `null` when neither custom build nor CI/CD is enabled |
| `cloudbuild_trigger_name` | Cloud Build trigger name; `null` when `enable_cicd_trigger` is `false` |
| `cloudbuild_trigger_id` | Cloud Build trigger ID; `null` when `enable_cicd_trigger` is `false` |
| `cicd_configuration` | Object with full CI/CD details (trigger name/ID, repo info, branch pattern, registry URL, SA email); `null` when no trigger exists |

### VPC Service Controls

| Output | Description |
|---|---|
| `vpc_sc_enabled` | Whether the VPC-SC perimeter was successfully created |
| `vpc_sc_perimeter_name` | VPC-SC service perimeter resource name; `null` when not enabled |
| `vpc_sc_dry_run_mode` | `true` if VPC-SC is in dry-run (log-only) mode; `false` if actively enforcing |
| `audit_logging_enabled` | Whether project-level Cloud Audit Logs are enabled |
| `artifact_registry_cmek_enabled` | Whether Artifact Registry CMEK encryption is configured |

---

## When an Update Fails to Start the Site

After every change the update waits until the newest version serves, for at most `deployment_timeout` (30 minutes by default). If it does not, the update ends with an error and says why the pod is not ready. The new settings are saved by then. Remove the cause and update again: as long as the newest version does not serve, every further update looks again and ends with the error, also an update without changes.

**When a setup job fails,** the update ends with `Error: job: NAMESPACE/JOB is in failed state`, and that line does not give the reason. The site that was running stays. Kubernetes removes the job's pod, so read its log in Cloud Logging, with the two names from the error. The command looks back one hour; for an older update make `--freshness` longer, for example `2d`. Lines from the database proxy appear in between; the reason is in the job's own lines.

```bash
gcloud logging read 'resource.labels.namespace_name="NAMESPACE" resource.labels.pod_name:"JOB-"' \
  --project "$PROJECT" --freshness=1h --order=asc --format='value(textPayload)'
```

**A site with the shared disk pauses while its pod is replaced.** With `enable_nfs = true` the old pod stops before the new one starts, because two pods must not work on the same files (`deployment_strategy`, by default `Recreate` for these sites). Until the new pod is ready, visitors get an error 502 or 503: 86 and 99 seconds on test sites with n8n and LimeSurvey, longer for an app that starts slowly or updates its database. This happens only when an update changes the pod, for example a new version of the app, not at every update. Choose a quiet time. A site with a disk of its own pauses in the same way. A site with neither disk starts the new pod before the old one stops, unless you set `deployment_strategy` to `Recreate`. The same holds for each stage of a site with Cloud Deploy: with a disk or with `Recreate`, every release pauses that stage. Behind the Gateway a stage with neither keeps its old pod for two more minutes, until the load balancer knows the new one, so a release takes about that much longer.

**When Cloud Deploy calls a release failed,** the site may still have received it: GKE can move the new pod to another node during the release, and an application that ends with an error code when it is stopped then counts as failed. Compare the image the stage runs with the one of the release. If they are the same and the pod is ready, the site is up to date; choose **Retry** at the failed rollout in the Cloud Deploy console, so that the release can go on to the next stage.

```bash
kubectl get pods -n <stage namespace>
kubectl get deployment -n <stage namespace> -o jsonpath='{.items[*].spec.template.spec.containers[0].image}'
```

**A site with a disk of its own** (`stateful_pvc_enabled = true`) runs as a StatefulSet. Kubernetes waits for the old pod to become ready before it replaces it, and a pod that cannot start never does. So the update removes such a pod itself, and Kubernetes starts it again with the corrected setting. It does this only while the pod does nothing (`CrashLoopBackOff`, for example), never while it runs, because the application may be in the middle of a database upgrade. A pod that runs but never becomes ready is therefore yours to look at:

```bash
kubectl get pods -n <namespace>
kubectl logs <service name>-0 -n <namespace> --all-containers --tail=50
kubectl delete pod <service name>-0 -n <namespace>   # only when it is not at work
```

The disk is a separate resource (a PersistentVolumeClaim). Deleting the pod does not delete it, and the new pod uses the same disk. Applications that run as a Deployment do not need this: there Kubernetes starts the corrected pod beside the old one.

---

## Destroying Resources

When removing an App GKE deployment, the platform triggers a full resource teardown of all Kubernetes resources, GCP infrastructure, and service account bindings managed by this module.

**Before initiating destruction:**

1. **Understand the purge behaviour** — a platform-managed setting controls whether destroy fully deletes module-managed resources or retains them to protect against accidental data loss. Confirm which mode applies before destroying.
2. **Verify backups** — confirm a recent database backup exists in the GCS backup bucket before removing the deployment, especially for production environments.
3. **DNS records** — if custom domains are configured, remove the DNS A records pointing to the load balancer IP after the deployment is removed to avoid stale DNS entries.
4. **Orphaned PVCs** — for StatefulSet workloads, Kubernetes does not automatically delete PersistentVolumeClaims when a StatefulSet is deleted. The platform handles PVC deletion as part of teardown, but verify in **Kubernetes Engine → Storage → PersistentVolumeClaims** that no PVCs remain after destruction.
5. **Inline GKE cluster** — if an inline cluster was provisioned by this deployment (no Services GCP dependency), the cluster, its VPC, and all subnet resources are removed. All other namespaces and workloads on that cluster will also be destroyed. Ensure no other workloads share the inline cluster before initiating removal.
6. **Files on the shared NFS volume** — destroying the deployment deletes the application's own directory, `/share/<service name>`, from the NFS server. Copy anything you want to keep first. Other applications' directories are not touched. The files stay, and the log shows a `WARNING` with the path, when the application is still running, when the cluster cannot be reached, when the NFS server has changed since the first deployment, or when the deletion does not finish. Turning `enable_nfs` off on a running application does not delete its files. Do not combine that with a change that replaces the workload, such as a new workload type: the application is then briefly gone and its files may be deleted. With Cloud Deploy, each stage's directory (`/share/<service name><stage>`) is deleted in the same way when the stage or the whole deployment is removed.

**Known delay — static IP release:**
After the Kubernetes LoadBalancer Service is removed, GCP may retain the external IP address on the VPC subnet for 20–30 minutes. If this occurs during cleanup, wait 20–30 minutes and retry. The second attempt will succeed once GCP releases the reserved address.

<!-- related-guides -->

## Related guides

- [Hands-on lab: App GKE](../labs/App_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [App CloudRun Module — Configuration Guide](App_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [App Common — Configuration Guide](App_Common.md) — the configuration shared by both deployment targets.
