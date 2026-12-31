---
title: "Memos on GKE Autopilot"
description: "Configuration reference for deploying Memos on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Memos_GKE.md @ 2ea88681 sha256:1ee90b318f2a -->

# Memos on GKE Autopilot {#memos-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Memos_GKE.png" alt="Memos on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Memos est un service de notes open-source sous licence MIT, auto-hébergé, conçu pour la capture rapide en markdown — un unique binaire Go d'environ 20 Mo avec une interface front-end React. Ce module déploie Memos sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Memos, ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## What Memos costs on RAD, and how that compares {#what-memos-costs-on-rad-and-how-that-compares}

**Running Memos in your own GCP project costs about $104.74/month in Google Cloud charges; RAD's module fee is a one-time 75 credits (or 67.5 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
If a lower running cost matters more than the deployment target, see the Cloud Run guide for the lower-cost option; otherwise, if you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD {#what-you-pay-on-rad}

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 75 credits, once | 67.5 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$104.74/month, billed to your own billing account at Google's list price | ~122 credits/day, metered hourly by RAD at list price plus margin |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| GKE Autopilot pod, 1x vCPU / 0.5 GiB | $34.29 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| NFS/cache file server (small VM) | $13.43 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~$73 |
| **Total** | **$104.74** |

### How it compares {#how-it-compares}

- There is no verified official managed SaaS for Memos to compare against, so the honest baseline is a bare VPS: a smaller box is enough -- Hetzner CX11-class or a DigitalOcean 1 vCPU/1-2GB Droplet runs **$6-12/month** -- but it still needs someone to patch it, back it up and watch it, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you.
- RAD is not meant to be cheaper than a VPS in cash terms, and usually is not -- for a personal, low-traffic note-taking service, the real argument is what RAD manages for you (backups, patching, secrets, monitoring) rather than the sticker price.
- Either way, this is a personal, low-traffic note-taking service, so the running cost above is what actually drives the bill, not the module fee -- and that running cost is the one you can pause (see below).

### Pause it for free: delete a RAD-managed project, restore it when you need it {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**This is the headline for a RAD-managed project.** Deleting a RAD-managed project first unlinks
its billing, then asks Google to delete the project outright -- Google's own 30-day recoverable
soft delete. Unlike deleting one module, this does not tear down Cloud SQL, any VM or the
compute resource one by one: the whole project simply stops, and nothing is charged while it
waits, because billing is already unlinked.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Restoring, within 30 days and only by the project's owner, asks Google to undelete the project
and reattaches its billing account, then asks you to run Update on each deployment to confirm
everything came back. Because nothing was individually destroyed, that Update finds the same
resources already there -- it is a check, not a rebuild, and an Update never charges the module
fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.

What this needs: you must own the project (not one RAD only manages billing for), you must
restore it yourself within 30 days -- after that Google deletes it for good -- and restoring is
admitted like creating a new project, so your purchased credit balance must still clear the
tier's floor (100 credits for the sandbox tier most study/demo use fits). Google says most
services are fully working again within 36 hours of a restore.

**One real gap:** nightly backups are written to a bucket inside the project, and that bucket keeps
deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count
on it once you delete the project -- even though the project itself is recoverable for 30 days. If
you have customised the app and want to keep that work, copy a backup out (to Google Drive, or a
bucket outside the project) before deleting. For a default install with nothing irreplaceable in it,
this does not matter.

### Pay only while you use it, the other way: delete and redeploy {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

In your own project (or once you are past the 30-day restore window above), the alternative is
to delete Memos outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 75 credits.

Deleting saves money only once Memos would otherwise sit unused long enough to clear that
redeploy cost against its own daily running cost -- against the own-project total above, that
works out to about 2 days or more. Most of the running cost here is usually the database and the shared file/cache VM; they stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.

**Keep data first:** nightly backups go to a bucket inside the deployment and are deleted with
it, so copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments {#lab-sessions-and-managed-environments}

- **Lab sessions, for training:** a trainer runs a session for a class. Each participant gets the
  app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies:** a partner runs the app for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
  billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
  partner hands the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR,
  by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; https://cloud.google.com/resource-manager/docs/delete-restore-projects for the pause/restore mechanics.

## 1. Overview {#1-overview}

Memos s'exécute sous la forme d'un unique job web Go. Le déploiement assemble un ensemble délibérément restreint de services Google Cloud — Memos ne comporte ni file d'attente, ni cache, ni workers d'arrière-plan :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod Go, 1 vCPU / 512 Mo par défaut, autoscaling horizontal |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — ce module standardise sur Postgres via une unique URL de connexion `MEMOS_DSN` |
| Stockage objet | aucun | Non provisionné par ce module — voir la remarque sur les pièces jointes ci-dessous |
| Cache & file d'attente | aucun | Memos n'a aucune dépendance de file d'attente ou de cache |
| Secrets | Secret Manager | Le mot de passe de la base de données (géré par le socle) et le premier mot de passe administrateur |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **PostgreSQL est le moteur standardisé.** `Memos_Common` corrige `database_type = "POSTGRES_15"`.
- **Mot de passe administrateur généré.** Le job de configuration `create-admin` crée l'utilisateur `admin` avant que le site ne soit public. La sortie `admin_password_secret` nomme le secret Secret Manager qui détient le mot de passe.
- **`workload_type = "Deployment"`, et non `StatefulSet`.** Memos ne conserve aucun état local qui doive survivre à un redémarrage de pod au-delà de ce qui se trouve déjà dans Cloud SQL — aucun PVC ni montage NFS requis.
- **L'affinité de session n'est pas requise.** Memos n'a aucun état WebSocket en mémoire lié à un pod spécifique (contrairement aux modèles de push en direct d'Activepieces ou Gotify), la valeur par défaut `session_affinity = "None"` est donc correcte.
- **`min_instance_count = 0` / `max_instance_count = 1`.** GKE Autopilot facture par pod en cours d'exécution ; le HPA peut descendre à zéro réplica en cas d'inactivité.
- **Le DSN de la base de données est calculé au démarrage du conteneur**, et non figé dans l'image. `memos-entrypoint.sh` lit les variables injectées par la plateforme `DB_*` — sur GKE, `DB_HOST` arrive en tant que `127.0.0.1` (le sidecar cloud-sql-proxy) — et construit l'unique URL de connexion `MEMOS_DSN` attendue par Memos.
- **Aucun stockage objet n'est provisionné.** Ce module ne déclare aucun bucket GCS, volume ou PVC pour les pièces jointes importées. Les notes textuelles persistent entièrement dans PostgreSQL, mais les pièces jointes binaires résideraient sur le système de fichiers éphémère du pod et ne survivraient **pas** à un redémarrage de pod.

---

## 2. Google Cloud Services & How to Explore Them {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — the Memos workload {#a-gke-autopilot--the-memos-workload}

Les pods Memos sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. L'autoscaling horizontal (HPA) dimensionne le déploiement entre les nombres minimal et maximal de réplicas.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Memos pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, le dimensionnement automatique et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL for PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Memos stocke toutes les données applicatives (notes, libellés, utilisateurs, métadonnées des ressources) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Les pods y accèdent de manière privée via le sidecar **Cloud SQL Auth Proxy** sur `127.0.0.1` ; aucune IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données et l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Secret Manager {#c-secret-manager}

Seul le secret du mot de passe de la base de données existe pour ce module — géré entièrement par le socle, et non par `Memos_Common`. Memos génère sa propre clé interne de signature de session et la stocke dans sa propre base de données au premier démarrage.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~memos"
  gcloud secrets versions access latest --secret=<db-password-secret-name> --project "$PROJECT"
  ```

### D. Networking & ingress {#d-networking--ingress}

Le service est exposé via un service Kubernetes (`LoadBalancer` par défaut) doté d'une IP externe. Une passerelle (Gateway/Ingress) avec un domaine personnalisé et un certificat TLS géré peut être ajoutée par-dessus.

- **Console :** Kubernetes Engine → Services & Ingress ; Network services (Services réseau) → Load balancing (Équilibrage de charge).
- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE" -o wide
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md).

### E. Cloud Logging & Monitoring {#e-cloud-logging--monitoring}

Les journaux des conteneurs affluent vers Cloud Logging ; les métriques de GKE et Cloud SQL affluent vers Cloud Monitoring, avec des tests de disponibilité et des politiques d'alerte facultatifs.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100 -f
  ```

---

## 3. Memos Application Behaviour {#3-memos-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `create-db-and-user.sh` en utilisant `postgres:15-alpine`. Il se connecte via le sidecar cloud-sql-proxy et crée de manière idempotente le rôle et la base de données de l'application. Ce job peut être relancé en toute sécurité.
- **Migrations de schéma au démarrage.** Memos applique sa propre configuration de schéma GORM auto-migrate à chaque démarrage de pod — aucun job de migration séparé n'est nécessaire.
- **Premier administrateur.** Connectez-vous en tant que `admin` avec le mot de passe lu par `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`. Le job de configuration `create-admin` crée le compte avant que le site ne soit créé ou mis à jour. Un site qui comporte déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs pour identifier les comptes que vous ne connaissez pas.
- **Le DSN de la base de données est calculé, et non statique.** `memos-entrypoint.sh` construit `MEMOS_DSN` à partir de `DB_HOST`/`DB_PORT`/`DB_USER`/`DB_NAME`/`DB_PASSWORD` au démarrage du conteneur — la branche de bouclage (`DB_HOST=127.0.0.1`, `sslmode=disable`) est empruntée sur GKE, puisque le sidecar cloud-sql-proxy termine déjà le TLS. Consultez [Memos_Common](Memos_Common.md) pour la logique complète de branchement.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/` — la page de connexion/d'accueil publique de Memos, accessible sans authentification.
- **Inspecter l'exécution du job :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Configuration Variables {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Memos sont répertoriés ; chaque autre paramètre d'entrée est hérité d'[App_GKE](App_GKE.md) avec son comportement standard.

### Group 1 — Project & Identity {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le cluster et les ressources régionales. |

### Group 2 — Deployment Environment {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail disposant d'un accès au projet et d'alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Group 3 — Application Identity {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `memos` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Memos` | Nom explicite affiché dans la console. |
| `application_description` | `Memos note-taking service on GKE` | Description de la charge de travail. |
| `application_version` | `latest` | Tag de suivi de déploiement. `Memos_Common` associe `"latest"` à l'argument de build Dockerfile épinglé `MEMOS_VERSION = "0.28.0"`. |

### Group 4 — Runtime & Scaling {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | Construit l'image wrapper avec le point d'entrée au DSN calculé. |
| `cpu_limit` | `1000m` | Processeur par pod. |
| `memory_limit` | `512Mi` | Mémoire par pod — suffisante pour l'empreinte réduite de Memos. |
| `min_instance_count` | `0` | minReplicas du HPA. |
| `max_instance_count` | `1` | maxReplicas du HPA ; augmentez cette valeur en cas de charge concurrente plus élevée. |
| `container_port` | `5230` | Port par défaut natif de Memos — aucun remappage effectué. |
| `enable_cloudsql_volume` | `true` | Sidecar cloud-sql-proxy pour les connexions par socket. |
| `enable_image_mirroring` | `true` | Met en miroir l'image Memos dans Artifact Registry. |
| `session_affinity` | `None` | Aucune session au niveau du pod requise. |

### Group 5 — Access & Ingress Control {#group-5--access--ingress-control}

Paramètres d'exposition de service et IAP standard d'App_GKE — voir [App_GKE](App_GKE.md).
Entrées clés : `service_type` (`LoadBalancer` par défaut), `enable_iap`, `iap_authorized_users`.

### Group 6 — Environment Variables & Secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. N'importe quelle valeur `MEMOS_*` documentée par Memos peut être définie ici. La connexion à la base de données (`MEMOS_DSN`, `MEMOS_DRIVER`) est calculée automatiquement — ne les définissez pas ici. |
| `secret_environment_variables` | `{}` | Table de correspondance entre variable d'environnement et nom de secret Secret Manager. |

### Group 7 — Backup & Restore {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Expression cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmentez cette valeur pour la production. |
| `enable_backup_import` | `false` | Restaurer à partir d'une sauvegarde lors du déploiement. |

### Group 8 — CI/CD & Binary Authorization {#group-8--cicd--binary-authorization}

Intégration Cloud Build standard d'App_GKE — voir [App_GKE](App_GKE.md).

### Group 11 — Storage & Filesystem {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `storage_buckets` | `[]` | Aucun bucket provisionné par défaut. |
| `enable_nfs` | `true` | Non utilisé — Memos ne conserve aucun état en dehors de PostgreSQL dans le câblage de ce module. |
| `stateful_pvc_enabled` | `null` | Non défini, de sorte que la logique de résolution propre à `App_GKE` s'applique (pas de PVC). Memos est sans état au niveau du pod ; aucun PVC de type bloc n'est requis. |
| `gcs_volumes` | `[]` | Ajoutez une entrée ici (montée sur le répertoire de données de Memos) si la persistance des pièces jointes est requise. |

### Group 12 — Database Backend {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES` | Figé par `Memos_Common`. |
| `application_database_name` | `memos` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `memos` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. |

### Group 13 — Jobs & Scheduled Tasks {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser les jobs intégrés `db-init` et `create-admin`. |

### Group 14 — Observability & Health {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` délai de 30s | Sonde de démarrage (startup) — cible la page de connexion publique. |
| `liveness_probe` | HTTP `/` délai de 30s | Sonde de vivacité (liveness). |
| `uptime_check_config` | `{ enabled=false }` | Test de disponibilité (uptime check) Cloud Monitoring ; nécessite un point de terminaison accessible publiquement. |

### Group 22 — VPC Service Controls & Audit Logging {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Outputs {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms Kubernetes. |
| `service_cluster_ip` | ClusterIP du service. |
| `service_external_ip` | IP du LoadBalancer externe (quand `service_type = "LoadBalancer"`). |
| `service_url` | URL du service déployé. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de l'utilisateur `admin`. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés — vides par défaut. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de la surveillance et canaux. |
| `initialization_jobs` | Noms des jobs de configuration (inclut `db-init` et `create-admin`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `kubernetes_ready` | Indique si la charge de travail Kubernetes a atteint l'état Ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit et de CMEK. |

---

## 6. Configuration Pitfalls & Sensible Defaults {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données / l'utilisateur et détruit toutes les données. |
| Premier mot de passe administrateur (`admin`) | Généré (`admin_password_secret`) | Moyen | Le secret ne conserve que le premier mot de passe ; il ne suit pas un mot de passe que vous choisissez dans Memos. |
| Auto-inscription publique | Désactiver dans l'interface de Memos | Élevé | Memos active par défaut les inscriptions ouvertes : toute personne disposant de l'URL peut créer un compte ordinaire. |
| `container_image_source` | `custom` (par défaut) | Élevé | `"prebuilt"` déploie directement l'image officielle, qui ne dispose d'aucune logique pour calculer `MEMOS_DSN` — elle doit être câblée manuellement ou le pod passe en état CrashLoopBackOffs sur échec de connexion à la base de données. |
| `stateful_pvc_enabled` | `false` (par défaut) | Faible | Memos n'a pas besoin de stockage en bloc ; l'activer entraîne une consommation de quota SSD inutile. |
| `gcs_volumes` pour les pièces jointes | Ajouter explicitement si nécessaire | Moyen | Sans cela, les pièces jointes binaires importées résident sur le système de fichiers éphémère du pod et ne survivent pas à un redémarrage de pod. |
| `min_instance_count` | `0` (par défaut) | Faible | La réduction à zéro retarde brièvement la première requête après une période d'inactivité, le temps qu'un nouveau pod soit planifié — démarrage à froid d'Autopilot, et non un bug de l'application. |

---

Pour le comportement du socle mentionné tout au long de ce document — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Memos partagée avec la variante Cloud Run est décrite dans **[Memos_Common](Memos_Common.md)**.

<!-- related-guides -->

## Related guides {#related-guides}

- [Lab pratique : Memos sur GKE Autopilot](../labs/Memos_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Memos sur Google Cloud Run](Memos_CloudRun.md) — la même application sur Cloud Run, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [Memos Common — Configuration d'application partagée](Memos_Common.md) — la configuration partagée par les deux cibles de déploiement.
