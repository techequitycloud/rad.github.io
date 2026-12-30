---
title: "Trilium Common \u2014 Shared Application Configuration"
description: "Shared configuration reference for the Trilium module — application-layer settings consumed by both the Cloud Run and GKE Autopilot deployments."
---

# Trilium Common — Shared Application Configuration

`Trilium_Common` is the **shared application layer** for Trilium Notes (the
actively maintained TriliumNext fork of the hierarchical, self-hosted note-taking
app). It is not deployed on its own; instead it supplies the Trilium-specific
configuration that both [Trilium_GKE](Trilium_GKE.md) and
[Trilium_CloudRun](Trilium_CloudRun.md) build on, so the two platform variants
behave identically where it matters. End users never configure this layer
directly — it has no deployment UI inputs of its own.

For the infrastructure that actually provisions and runs Trilium, see the platform
guides ([Trilium_GKE](Trilium_GKE.md), [Trilium_CloudRun](Trilium_CloudRun.md)) and
the foundation guides ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md)).

---

## 1. What this layer provides

| Area | Provided by Trilium_Common | Where it surfaces |
|---|---|---|
| Container image | Wraps `triliumnext/trilium` in a thin Dockerfile (`ARG TRILIUM_VERSION`) so the Foundation can build/mirror it via Cloud Build | `container_image` output |
| Database engine | Fixes `database_type = "NONE"` — embedded SQLite only, no Cloud SQL instance | Application behaviour in the platform guides |
| Persistent storage | Declares the Cloud Storage data bucket, mounted at `/home/node/trilium-data` (GCS FUSE on Cloud Run, or StatefulSet PVC on GKE) | `storage_buckets` output |
| Core settings | Sets `TRILIUM_DATA_DIR` and binds the app to `0.0.0.0:8080` | Application behaviour in the platform guides |
| Health checks | Startup/liveness probe defaults targeting `/api/health-check` | §Observability in the platform guides |
| Credentials | Generates the Trilium password, keeps it in Secret Manager, and sets it at the first start of a new site | `admin_password_secret` output |

---

## 2. Container image and build

```dockerfile
ARG TRILIUM_IMAGE=triliumnext/trilium
ARG TRILIUM_VERSION=v0.108.1
FROM ${TRILIUM_IMAGE}:${TRILIUM_VERSION}
```

Up to v0.95 the image was called `triliumnext/notes`; the module uses that name when you ask for such a version.

`TRILIUM_VERSION` is an app-specific build ARG, deliberately distinct from the
generic `APP_VERSION` the Foundation injects (which would otherwise force
`FROM triliumnext/trilium:latest` regardless of the requested version).

```bash
gcloud artifacts docker images list <repo-url> --project "$PROJECT" --filter="package~trilium"
```

---

## 3. Database engine

`database_type` is fixed to `NONE`. Trilium's entire document store is a single
embedded SQLite file, `document.db`. The container's start script creates it at
the first start of a new site; the app migrates it itself.

---

## 4. Persistent storage

A dedicated Cloud Storage data bucket is provisioned and mounted at
`/home/node/trilium-data`:

- **Cloud Run:** GCS FUSE volume with `mount_options = uid=1000,gid=1000,file-mode=0664,dir-mode=0775` — matching the `node` user Trilium's container runs as (confirmed via `docker run ... id node`).
- **GKE:** GCS FUSE by default, or a StatefulSet block PVC (`stateful_pvc_enabled = true`) with `fsGroup = 1000` for larger note collections needing real POSIX file locking.

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

## 5. Core application settings

- **Data directory** — `TRILIUM_DATA_DIR=/home/node/trilium-data`.
- **Port** — `8080` by default.
- **Password.** Trilium itself reads no password from its environment. The
  module generates one, keeps it in Secret Manager, and hands it to the
  container's start script as `TRILIUM_ADMIN_PASSWORD`. At the first start of a
  new site the script creates the document and sets that password on the
  container's internal address, before the site can be reached. A site that
  already has a password is never changed. A site whose document cannot be read
  is not started, and the site does not start without a password. Change the
  password in Trilium under Options → Password; the module never sets it again.

---

## 6. Health probe behaviour

Default probes target `/api/health-check` — confirmed live (`curl` returns
`200 {"status":"ok"}` with no auth required). The root `/` path redirects (302) to
the login screen and is not used for probing.

---

For the Trilium-specific, user-facing configuration (variables by group, outputs,
and how to explore each service from the Console and CLI), see the platform guides:
**[Trilium_GKE](Trilium_GKE.md)** and **[Trilium_CloudRun](Trilium_CloudRun.md)**.

<!-- related-guides -->

## Related guides

- [Trilium on Google Cloud Run](Trilium_CloudRun.md) — this configuration deployed on Cloud Run.
- [Trilium on GKE Autopilot](Trilium_GKE.md) — this configuration deployed on GKE.
