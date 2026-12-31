---
title: "Seerr on Google Cloud Run"
description: "Configuration reference for deploying Seerr on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Seerr_CloudRun.md @ 2ea88681 sha256:cf23837391d6 -->

# Seerr on Google Cloud Run {#seerr-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Seerr_CloudRun.png" alt="Seerr on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Seerr est la fusion intervenue en 2026 de **Jellyseerr** et **Overseerr** — une
interface de demandes open-source sous licence MIT placée en amont d'un serveur
média Jellyfin, Plex ou Emby. Les utilisateurs parcourent et demandent des titres ;
un administrateur approuve la demande, et Seerr appelle les API de Sonarr et
Radarr pour déclencher l'acquisition. Ce module déploie Seerr sur **Cloud Run v2**
par-dessus le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère
l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Seerr et sur la manière
de les explorer et de les exploiter depuis la console Google Cloud et la ligne de
commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité
du service, trafic entrant et répartition de charge, mise à l'échelle et concurrence,
CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et
cycle de vie du déploiement —, reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md)
plutôt que de les répéter ici.

---

## What Seerr costs on RAD, and how that compares {#what-seerr-costs-on-rad-and-how-that-compares}

**Running Seerr in your own GCP project costs about $180.87/month in Google Cloud charges; RAD's module fee is a one-time 110 credits (or 99 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
If a lower running cost matters more than the deployment target, see the GKE guide for the lower-cost option; otherwise, if you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD {#what-you-pay-on-rad}

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 110 credits, once | 99 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$180.87/month, billed to your own billing account at Google's list price | ~113 credits/day, metered hourly by RAD at list price plus margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| Cloud Run, 2x vCPU / 4 GiB (alwaysOn) | $110.42 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| NFS/cache file server (small VM) | $13.43 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| **Total** | **$180.87** |

### How it compares {#how-it-compares}

- Running it yourself on a bare VPS is still the cheapest cash option -- Hetzner CPX22 (2 vCPU/4GB) runs about **$24/month**, a DigitalOcean 2 vCPU/4GB Droplet is also **$24/month**, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about **$49/month** -- plus the admin's own time for backups, security patches and upgrades, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you -- but RAD's price is never meant to beat a VPS, only to replace the admin time a VPS still needs.
- Seerr sits in front of a household media server rather than the public internet, so it runs continuously but at low traffic -- note this module needs `alwaysOn` compute to keep request-triggered acquisition responsive, which is why its own running cost is higher than most apps in this batch.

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

In your own project (or once you are past the 30-day restore window above), the alternative is to delete Seerr outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 110 credits.

Deleting saves money only once Seerr would otherwise sit unused long enough to clear that redeploy cost against its own daily running cost -- against the own-project total above, that works out to about 2 days or more. Most of the running cost here is usually the database and the NFS/cache VM; they stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.

**Keep data first:** nightly backups go to a bucket inside the deployment and are deleted with it, so copy the latest backup out before deleting if you want to keep it.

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

Seerr s'exécute sous la forme d'un conteneur unique Node.js/Next.js sur Cloud Run v2.
Le déploiement associe un petit ensemble de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Processus Node.js unique, 2 vCPU / 4 Go par défaut |
| Base de données | Cloud SQL PostgreSQL 15 | Contient les données des requêtes et des utilisateurs ; les migrations s'exécutent automatiquement à chaque démarrage |
| Stockage objet | Cloud Storage | Un bucket `storage` monté sur `/app/config` via GCS FUSE — contient `settings.json`, les paramètres de l'application Seerr |
| Cache & file d'attente | aucun | Seerr n'a aucune dépendance envers Redis ou une file d'attente |
| Secrets | Secret Manager | Le mot de passe de base de données généré et le mot de passe généré de l'administrateur (sortie `admin_password_secret`) |
| Trafic entrant (Ingress) | URL Cloud Run | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **Véritablement préconstruit — aucune image personnalisée.** `container_image_source = "prebuilt"` déploie
  `ghcr.io/seerr-team/seerr` directement ; il n'y a pas d'étape Cloud Build pour
  l'image principale. Seule la commande de démarrage du conteneur est remplacée (élément suivant).
- **L'administrateur est créé pour vous ; il n'y a pas d'assistant de configuration.** Avant que Seerr
  n'écoute, la commande de démarrage crée un administrateur local (`admin_email`, mot de passe
  généré dans Secret Manager) sur un site qui ne comporte aucun utilisateur. Voir §3.
- **`DB_TYPE=postgres` est défini sans condition.** La logique de source de données propre
  à Seerr (`process.env.DB_TYPE === 'postgres'`, confirmée via `/app/dist/datasource.js`
  dans l'image réelle) se replie sur un fichier SQLite interne au conteneur — effacé à
  chaque redémarrage, sans erreur — si cette variable venait à manquer. `Seerr_Common`
  la définit comme une variable d'environnement statique afin qu'un déploiement standard soit toujours correct.
- **Port 5055, chemin de santé `/api/v1/status`.** Confirmé par des tests locaux `docker run`
  et un déploiement réel : `GET /api/v1/status` renvoie un objet JSON
  non authentifié `200` (`{"version":...,"commitTag":...}`) une fois l'application prête.
- **Deux états distincts.** PostgreSQL stocke les données des requêtes et des utilisateurs.
  Les paramètres propres de l'application Seerr (serveurs média connectés, curseurs de découverte,
  agents de notification) sont écrits dans un fichier `settings.json` standard sous `/app/config`
  **quel que soit le moteur de base de données** — confirmé par l'inspection directe du système de
  fichiers du conteneur. Ce module monte un volume GCS persistant à cet emplacement en plus de la
  connexion Postgres.
- **`DB_PASS`, et non `DB_PASSWORD`.** La source de données TypeORM de Seerr lit
  une variable d'environnement `DB_PASS` nommée spécifiquement pour le mot de passe de la base de données.
  Ce module définit `db_password_env_var_name = "DB_PASS"` en correspondance.

---

## 2. Google Cloud Services & How to Explore Them {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services
et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — the Seerr service {#a-cloud-run--the-seerr-service}

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les logs
  et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence et
la répartition du trafic.

### B. Cloud SQL — request/user data {#b-cloud-sql--requestuser-data}

- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql databases list --instance=<instance-name> --project "$PROJECT"
  ```

### C. Cloud Storage — the settings volume {#c-cloud-storage--the-settings-volume}

Le bucket `storage` est monté sur `/app/config` via GCS FUSE. Il contient
`settings.json` (ainsi que `settings.old.json`, un répertoire `db/` et `logs/`) —
la configuration propre au niveau application de Seerr, distincte de tout ce qui est
stocké dans PostgreSQL.

- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~seerr"
  gcloud storage ls "gs://<bucket-name>/"
  ```

### D. Secret Manager {#d-secret-manager}

Deux secrets résident ici : le mot de passe de base de données généré automatiquement
et le mot de passe généré de l'administrateur (sortie `admin_password_secret`).

- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~seerr"
  ```

### E. Networking & ingress {#e-networking--ingress}

- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  ```

### F. Cloud Logging & Monitoring {#f-cloud-logging--monitoring}

- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Seerr Application Behaviour {#3-seerr-application-behaviour}

- **Pas de job de schéma de base de données au premier déploiement.** L'élément `dist/index.js` de Seerr
  appelle explicitement `dbConnection.runMigrations()` à chaque démarrage, de sorte qu'il n'y a pas de
  job `db-init`/migrate dans ce module et qu'aucun n'est nécessaire. `initialization_jobs`
  est vide par défaut.
- **L'administrateur est créé avant que Seerr n'écoute.** Un nouveau site Seerr affiche son
  assistant de configuration à n'importe qui : quiconque se connecte en premier avec un compte Plex,
  Jellyfin ou Emby devient administrateur. Ce module neutralise ce comportement. Avant que Seerr
  n'écoute, la commande de démarrage du conteneur crée un administrateur local sur un site qui ne
  comporte aucun utilisateur — l'e-mail figurant dans `admin_email`, un mot de passe généré dans Secret Manager — et
  marque le site comme configuré avec le type de serveur média spécifié dans `media_server_type`.
  L'assistant de configuration public n'est plus proposé, et la connexion par l'intermédiaire
  d'un serveur média est désactivée. Un inconnu ne peut plus devenir administrateur en se connectant en premier
  ou en déclarant son propre serveur. Un site qui possède déjà des utilisateurs et sa propre configuration
  n'est jamais modifié.
- **Après l'installation.**
  1. Lisez le mot de passe ; la sortie `admin_password_secret` nomme le secret :
     ```bash
     gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"
     ```
  2. Connectez-vous sur `/login` avec l'e-mail et le mot de passe (la connexion
     via le compte Seerr).
  3. Saisissez le serveur média dans Paramètres (Settings). Pour Jellyfin ou Emby : son adresse et une
     clé API créée dans le tableau de bord du serveur média. Jusque-là, la clé stockée est un
     texte fictif (placeholder). Connectez ensuite Sonarr/Radarr.
  4. Activez la connexion via le serveur média sous Paramètres (Settings) → Utilisateurs (Users), si les
     utilisateurs du serveur média doivent pouvoir se connecter.

  La connexion d'un serveur Plex avec cet administrateur local n'est pas testée.
- **`media_server_type` peut être modifié** et appliqué à nouveau tant qu'aucun serveur n'est
  connecté. Par la suite, il est ignoré.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent toutes deux `GET /api/v1/status`
  — un `200` non authentifié avec une charge utile JSON une fois que l'application a terminé
  son démarrage et sa connexion à Postgres.
- **Inspecter l'exécution des jobs (devrait ne rien afficher, par conception) :**
  ```bash
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

### ⚠ Le piège DB_TYPE — la chose la plus importante à savoir sur ce module {#-the-db_type-trap--the-most-important-thing-to-know-about-this-module}

La sélection de la source de données de Seerr repose sur la vérification d'une seule
variable d'environnement facile à rater, confirmée par la lecture de `/app/dist/datasource.js` à
l'intérieur de l'image en cours d'exécution :

```js
exports.isPgsql = process.env.DB_TYPE === 'postgres';
```

Si `DB_TYPE` n'est pas défini exactement sur `postgres`, Seerr se replie **silencieusement**
sur un fichier de base de données SQLite interne au conteneur — aucune erreur, aucun avertissement
dans les logs, et un déploiement qui par ailleurs semble parfaitement sain (le conteneur démarre,
le test de santé réussit, l'interface se charge). Chaque écriture — y compris chaque paramètre que vous
modifiez — va dans un fichier effacé à chaque redémarrage ou démarrage à froid.

`Seerr_Common` comble cette lacune avec une variable d'environnement statique définie
sans condition en amont de toute valeur fournie par l'appelant `environment_variables` :

```hcl
environment_variables = merge(
  { DB_TYPE = "postgres" },
  var.environment_variables
)
```

Un déploiement standard de ce module est correct dès sa mise en place. Le risque
n'apparaît que si vous effectuez un fork du module Common ou si vous remplacez `environment_variables`
de manière globale au lieu d'empiler des ajouts — vérifiez que `DB_TYPE=postgres`
survit à une telle modification avec :

```bash
gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" \
  --format='value(spec.template.spec.containers[0].env)' | grep DB_TYPE
```

---

## 4. Configuration Variables {#4-configuration-variables}

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Seerr are listed; every other input is
inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

### Group 3 — Application Identity {#group-3--application-identity}

| Variable | Default | Description |
|---|---|---|
| `application_name` | `seerr` | Base name for resources. |
| `display_name` | `Seerr` | Human-readable name shown in the platform UI. |
| `application_version` | `latest` | Pulled directly as the `ghcr.io/seerr-team/seerr` image tag — no build step involved. |
| `admin_email` | `admin@example.com` | Sign-in email of the site's administrator. On a site that has no user the module creates this administrator with a generated password (Secret Manager, output `admin_password_secret`) before the site can be reached; the setup wizard is not shown. (e.g., `you@example.com`) |
| `media_server_type` | `jellyfin` | Kind of media server you will connect: `jellyfin`, `emby` or `plex`. After the installation sign in as the administrator, enter the server under Settings, then switch on sign-in through the media server under Settings, Users. The kind can be changed here and applied again as long as no server is connected. |

### Group 4 — Runtime & Scaling {#group-4--runtime--scaling}

| Variable | Default | Description |
|---|---|---|
| `container_port` | `5055` | Confirmed via local `docker run` and live deployment. |
| `container_image_source` | `prebuilt` | Seerr only supports the official image; `Seerr_Common` also hardcodes this internally. |
| `min_instance_count` / `max_instance_count` | `1` / `5` | See §6 below — `max_instance_count = 5` is a looser default than Seerr's single-writer settings model would suggest. |
| `enable_image_mirroring` | `true` | Mirrors the image into Artifact Registry (avoids GHCR rate limits). |

### Group 11 — Storage & Filesystem {#group-11--storage--filesystem}

| Variable | Default | Description |
|---|---|---|
| `storage_buckets` | one `data` bucket | Additional bucket, separate from the automatic `storage` bucket. |
| `gcs_volumes` | `[]` | The `storage` bucket mount at `/app/config` is added automatically; use this for *additional* volumes only. |

### Group 12 — Database Backend {#group-12--database-backend}

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Required — Seerr has no non-Postgres path. |
| `db_name` / `db_user` | `seerr` / `seerr` | Forwarded to `Seerr_Common`, injected as `DB_NAME`/`DB_USER`. |
| `db_password_env_var_name` | `DB_PASS` | **Critical** — Seerr's datasource reads `DB_PASS` specifically, not the Foundation's default `DB_PASSWORD`. |

### Group 13 — Jobs & Scheduled Tasks {#group-13--jobs--scheduled-tasks}

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Empty and typically stays that way — `dbConnection.runMigrations()` runs on every boot inside the app itself. |

### Group 14 — Observability & Health {#group-14--observability--health}

| Variable | Default | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/api/v1/status` (via `Seerr_Common`) | Unauthenticated `200` JSON status endpoint; the variant's own `variables.tf` default (HTTP `/`) is superseded by `Seerr_Common`'s more accurate default. |

---

## 5. Outputs {#5-outputs}

| Output | Description |
|---|---|
| `service_name` / `service_url` | Cloud Run service name and URL. |
| `database_instance_name` / `database_name` / `database_user` / `database_password_secret` | Cloud SQL instance and Seerr database identifiers. |
| `storage_buckets` | The `storage` bucket backing `/app/config`. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `initialization_jobs` | Created initialization job names (empty for Seerr). |
| `admin_password_secret` | Secret Manager secret with the generated password of the administrator. |

---

## 6. Configuration Pitfalls & Sensible Defaults {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Variable d'environnement `DB_TYPE` | Conserver la valeur par défaut de `Seerr_Common` (`postgres`) intacte | **Critique** | Une variable `DB_TYPE` manquante ou surchargée bascule silencieusement Seerr sur un fichier SQLite par conteneur effacé à chaque redémarrage — l'application a l'air saine, mais rien ne persiste. |
| `db_password_env_var_name` | Laisser sur `DB_PASS` | **Critique** | La source de données TypeORM de Seerr lit uniquement `DB_PASS` ; la valeur par défaut du socle `DB_PASSWORD` seule n'est jamais lue, et l'application ne peut pas s'authentifier auprès de Postgres. |
| `max_instance_count` | Définir `1` si les modifications de paramètres (config du serveur média, curseurs de découverte, agents de notification) ne doivent jamais entrer en concurrence | Moyen | `settings.json` est un fichier mutable unique, et non une base de données transactionnelle — des écritures simultanées provenant de plusieurs instances risquent de provoquer une perte d'écriture. La valeur par défaut du module est `5`, plus souple que la valeur sûre à écriture unique. |
| `gcs_volumes` / stockage sur `/app/config` | Laisser le montage automatique du bucket `storage` en place | **Critique** | Supprimer ou mal configurer ce volume entraîne la perte de tous les paramètres au niveau de l'application (serveurs média, curseurs, agents de notification) lors du prochain démarrage à froid, même si les données Postgres restent intactes. |
| Chemin de la sonde | Laisser sur `/api/v1/status` | Élevé | Un chemin de sonde authentifié ou inexistant rendrait la révision durablement non saine alors même que l'application a démarré correctement. |
| `admin_email` | Votre propre adresse | Moyen | C'est le nom de connexion de l'administrateur sur un site qui n'a pas d'utilisateur. Le modifier ultérieurement ne change pas un administrateur déjà existant. |
| `media_server_type` | Le type de serveur que vous allez connecter | Moyen | Il n'est appliqué que tant qu'aucun serveur média n'est connecté ; par la suite, il est ignoré. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service,
mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez
**[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Seerr et
partagée avec la variante GKE est décrite dans **[Seerr_Common](Seerr_Common.md)**.

<!-- related-guides -->

## Related guides {#related-guides}

- [Hands-on lab: Seerr on Cloud Run](../labs/Seerr_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Seerr on GKE Autopilot](Seerr_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Seerr Common — Shared Application Configuration](Seerr_Common.md) — the configuration shared by both deployment targets.
