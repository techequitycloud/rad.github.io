---
title: "PhotoPrism Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module PhotoPrism — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/PhotoPrism_Common.md @ 2ea88681 sha256:5763914b7ee7 -->

# PhotoPrism Common — Configuration d'application partagée {#photoprism-common--shared-application-configuration}

`PhotoPrism_Common` est la **couche d'application partagée** pour PhotoPrism. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à PhotoPrism sur laquelle s'appuient à la fois [PhotoPrism_GKE](PhotoPrism_GKE.md) et [PhotoPrism_CloudRun](PhotoPrism_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement PhotoPrism, consultez les guides de plateforme ([PhotoPrism_GKE](PhotoPrism_GKE.md), [PhotoPrism_CloudRun](PhotoPrism_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par PhotoPrism_Common | Où cela apparaît |
|---|---|---|
| Identifiant admin | Génère un mot de passe `admin` de 24 caractères, le stocke dans **Secret Manager** et l'injecte en tant que `PHOTOPRISM_ADMIN_PASSWORD` | Récupération via Secret Manager (voir ci-dessous) ; sorties `secret_ids` / `admin_password_secret_id` |
| Image de conteneur | Encapsule l'image officielle `photoprism/photoprism` via un Dockerfile léger et la build/met en miroir dans **Artifact Registry** avec Cloud Build (Kaniko) | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **SQLite intégré** (`PHOTOPRISM_DATABASE_DRIVER = sqlite`) — aucune instance Cloud SQL n'est provisionnée (`database_type = "NONE"`) | §Database dans les guides de plateforme |
| Amorçage de la base de données | **Aucun** — PhotoPrism crée et migre son propre schéma SQLite au premier démarrage ; aucun job `db-init` n'est injecté | Sortie `initialization_jobs` (vide sauf si l'appelant ajoute des jobs personnalisés) |
| Stockage persistant | Déclare un unique bucket **Cloud Storage** (`storage`) et, sur Cloud Run, le monte en tant que volume GCS FUSE sur `/photoprism` | Sortie `storage_buckets` ; §Persistence dans les guides de plateforme |
| Paramètres de base | Définit l'environnement PhotoPrism de base : pilote SQLite, chemins de stockage/originaux/import, hôte/port HTTP, utilisateur admin, mode d'authentification, URL du site | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/api/v1/status` | §Observability dans les guides de plateforme |

---

## 2. Identifiant admin dans Secret Manager {#2-admin-credential-in-secret-manager}

Un unique secret est généré automatiquement et stocké dans Secret Manager. Il n'est jamais défini en texte clair :

- **`PHOTOPRISM_ADMIN_PASSWORD`** — une chaîne aléatoire alphanumérique de 24 caractères (`special = false`). C'est le mot de passe du compte administrateur PhotoPrism initial, dont le nom d'utilisateur est `PHOTOPRISM_ADMIN_USER` (par défaut `admin`, provenant de `admin_username`). Le secret est nommé `secret-<wrapper_prefix>-<application_name>-admin-password`. La clé `PHOTOPRISM_ADMIN_PASSWORD` ne contient aucun séparateur `__`, c'est donc un GKE SecretSync `targetKey` valide et il s'achemine proprement via `module_secret_env_vars` à la fois sur Cloud Run et GKE.

Récupérez le mot de passe administrateur après le déploiement :

```bash
# List the secret for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~admin-password"

# Read the current admin password:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

PhotoPrism lit `PHOTOPRISM_ADMIN_PASSWORD` au démarrage et (re)définit le mot de passe du compte administrateur pour qu'il corresponde, de sorte que la valeur dans Secret Manager soit toujours la source de vérité. Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données — SQLite intégré (pas de Cloud SQL) {#3-database-engine--embedded-sqlite-no-cloud-sql}

PhotoPrism s'exécute en **mode SQLite intégré** : `PHOTOPRISM_DATABASE_DRIVER = "sqlite"` est défini, `database_type = "NONE"` et `enable_cloudsql_volume = false` le sont également. Aucune instance Cloud SQL n'est provisionnée, il n'y a pas de job `db-init` et aucune connexion de base de données externe à configurer. Le fichier de base de données SQLite et le cache d'index résident sous `/photoprism/storage`, sur le même volume monté que les photos importées.

Étant donné que l'ensemble de l'état de l'application — la base de données SQLite, l'index multimédia, le cache de miniatures et les originaux — réside sur un seul volume accessible en écriture, PhotoPrism doit s'exécuter en tant qu'**instance unique** (`min_instance_count = max_instance_count = 1`). Un second rédacteur concurrent corromprait la base de données SQLite et l'index.

---

## 4. Disposition du stockage persistant {#4-persistent-storage-layout}

Tout ce que PhotoPrism rend persistant réside sous `/photoprism` :

- `/photoprism/storage` — la base de données SQLite, les fichiers sidecar et le cache de miniatures (`PHOTOPRISM_STORAGE_PATH`)
- `/photoprism/originals` — les photos et vidéos importées/téléversées (`PHOTOPRISM_ORIGINALS_PATH`)
- `/photoprism/import` — la zone de staging pour le workflow d'importation (`PHOTOPRISM_IMPORT_PATH`)

Le montage d'un volume unique sur `/photoprism` couvre donc l'ensemble. Les deux variantes de plateforme prennent en charge ce chemin différemment :

- **Cloud Run** monte le bucket Cloud Storage déclaré en tant que volume **GCS FUSE** sur `/photoprism` (`enable_gcs_storage_volume = true`).
- **GKE** le remplace par un **PVC de stockage par blocs** sur le même chemin (`stateful_pvc_enabled = true`) et définit `enable_gcs_storage_volume = false` pour éviter un double montage. gcsfuse ne pouvant pas prendre en charge de manière sûre SQLite ou l'index multimédia, GKE utilise toujours le PVC de blocs.

Le bucket `storage` est déclaré ici avec `public_access_prevention = "enforced"`, `force_destroy = true`, le versionnement désactivé et un `location` vide afin que le socle le place dans la région de déploiement découverte automatiquement. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

## 5. Image de conteneur et build {#5-container-image-and-build}

L'image personnalisée est un wrapper léger par rapport à l'image amont officielle :

```dockerfile
ARG PHOTOPRISM_VERSION=261223
FROM photoprism/photoprism:${PHOTOPRISM_VERSION}
```

- **ARG de build spécifique à l'application.** Le Dockerfile lit `PHOTOPRISM_VERSION`, et **non** l'élément générique `APP_VERSION` que le socle injecte (et qui forcerait à `latest`). `photoprism/photoprism` utilise des tags d'images d'archivage (rolling) basés sur les dates ; ainsi, lorsque l'appelant laisse `application_version = "latest"`, le module épingle un tag récent et judicieux (`261223`) ; sinon, il transmet directement la version demandée.
- **Build et mise en miroir.** `image_source = "custom"` avec `enable_image_mirroring = true`, de sorte que le wrapper soit buildé avec Cloud Build (Kaniko) et mis en miroir dans Artifact Registry avant le déploiement.
- **Pas de point d'entrée personnalisé.** Le point d'entrée de l'image amont est utilisé tel quel ; toute la configuration est fournie via des variables d'environnement (ci-dessous). PhotoPrism effectue sa propre création de schéma SQLite et sa migration au démarrage.

---

## 6. Paramètres de l'application principale {#6-core-application-settings}

`PhotoPrism_Common` établit l'environnement PhotoPrism de base afin que l'application démarre correctement au premier lancement (toutes les valeurs se fusionnent sous tout `environment_variables` fourni par l'appelant, où une clé fournie par l'utilisateur l'emporte) :

- **Base de données** — `PHOTOPRISM_DATABASE_DRIVER = "sqlite"`.
- **Chemins de stockage** — `PHOTOPRISM_STORAGE_PATH = "/photoprism/storage"`, `PHOTOPRISM_ORIGINALS_PATH = "/photoprism/originals"`, `PHOTOPRISM_IMPORT_PATH = "/photoprism/import"`.
- **Serveur HTTP** — `PHOTOPRISM_HTTP_HOST = "0.0.0.0"`, `PHOTOPRISM_HTTP_PORT = "2342"` (correspondant à `container_port = 2342`).
- **Compte administrateur** — `PHOTOPRISM_ADMIN_USER` (par défaut `admin`) plus le secret injecté `PHOTOPRISM_ADMIN_PASSWORD` ; `PHOTOPRISM_AUTH_MODE = "password"`.
- **URL du site** — `PHOTOPRISM_SITE_URL` = `var.site_url` (vide par défaut ; PhotoPrism revient alors à l'hôte de la requête). Définissez-la sur l'URL déployée pour des liens de partage corrects et des redirections OAuth.

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut ciblent **`GET /api/v1/status`**, qui renvoie `200` une fois que le serveur HTTP PhotoPrism est en cours d'exécution et que l'index SQLite est prêt.

- **Sonde de démarrage** — HTTP `/api/v1/status`, délai initial de 15 secondes, période de 10 secondes, seuil d'échec de 20 (environ une fenêtre de 3 minutes et demie après le délai) — suffisamment généreux pour la création du schéma SQLite au premier démarrage et le préchauffage de l'index.
- **Sonde de vivacité** — HTTP `/api/v1/status`, délai initial de 30 secondes, période de 30 secondes, seuil d'échec de 3.

Les deux valeurs par défaut peuvent être remplacées par variante via `startup_probe` / `liveness_probe`.

---

## 8. Sorties du module {#8-module-outputs}

`PhotoPrism_Common` expose les éléments suivants à ses appelants :

| Sortie | Description |
|---|---|
| `config` | La configuration complète du module PhotoPrism (image, port, variables d'environnement, sondes, volumes, ressources) transmise au socle en tant que `application_config`. |
| `storage_buckets` | La définition unique du bucket `storage` transmise en tant que `module_storage_buckets`. |
| `secret_ids` | La correspondance `PHOTOPRISM_ADMIN_PASSWORD → <secret id>`, transmise en tant que `module_secret_env_vars`. |
| `secret_values` | Les valeurs brutes des secrets (sensibles) pour une injection explicite, en contournant les lectures de sources de données Secret Manager. |
| `admin_password_secret_id` | L'ID du secret Secret Manager contenant le mot de passe administrateur généré. |
| `path` | Le chemin du module, utilisé pour localiser le répertoire `scripts/` pour le build. |

---

Pour la configuration spécifique à PhotoPrism orientée utilisateur (variables par groupe, sorties et comment explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[PhotoPrism_GKE](PhotoPrism_GKE.md)** et **[PhotoPrism_CloudRun](PhotoPrism_CloudRun.md)**.

## Guides associés {#related-guides}

- [PhotoPrism sur Google Cloud Run](PhotoPrism_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [PhotoPrism sur GKE Autopilot](PhotoPrism_GKE.md) — cette configuration déployée sur GKE.
