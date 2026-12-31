---
title: "Changedetection Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Changedetection — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Changedetection_Common.md @ 2ea88681 sha256:258715fa4c92 -->

# Changedetection Common — Configuration d'application partagée {#changedetection-common--shared-application-configuration}

`Changedetection_Common` est la **couche application partagée** pour changedetection.io.
Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à changedetection.io sur laquelle s'appuient à la fois [Changedetection_GKE](Changedetection_GKE.md) et [Changedetection_CloudRun](Changedetection_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède pas ses propres entrées d'interface de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement changedetection.io, consultez les guides de plateforme ([Changedetection_GKE](Changedetection_GKE.md), [Changedetection_CloudRun](Changedetection_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Changedetection_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Encapsule l'image officielle `ghcr.io/dgtlmoon/changedetection.io` avec un Dockerfile minimal et la construit/met en miroir via Cloud Build (Kaniko) dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **`database_type = "NONE"`** — changedetection.io est autonome et n'utilise aucune base de données SQL | §Database dans les guides de plateforme |
| Stockage d'objets | Déclare un compartiment de stockage de données **Cloud Storage** (suffixe `storage`) qui contient toutes les données de surveillance | Sortie `storage_buckets` |
| Stockage de données persistant | Définit `DATASTORE_PATH = /datastore` et monte le stockage de données sur `/datastore` (GCS FUSE sur Cloud Run, PVC en mode bloc sur GKE) | §Persistence dans les guides de plateforme |
| Paramètres principaux | Définit l'environnement de base : chemin du stockage de données, port du conteneur et (sur Cloud Run) l'hôte de lien de notification `BASE_URL` | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de démarrage/vivacité par défaut ciblant l'interface Web sur `/` (HTTP 200) | §Observability dans le guides de plateforme |
| Secrets | Le premier mot de passe d'un nouveau site ; le jeton d'API REST optionnel est généré au sein de l'interface Web | Sorties `secret_ids` / `secret_values` / `admin_password_secret_id` |

---

## 2. Image de conteneur et build {#2-container-image-and-build}

changedetection.io est une application **Python/Flask** auto-hébergée qui surveille les pages Web à la recherche de modifications et envoie des notifications. Le module n'utilise pas directement l'image en amont ; il intègre un conteneur minimal `Dockerfile` pour que le socle puisse construire et mettre en miroir une copie locale au projet dans Artifact Registry :

```dockerfile
ARG CHANGEDETECTION_VERSION=0.71.5
FROM ghcr.io/dgtlmoon/changedetection.io:${CHANGEDETECTION_VERSION}
```

- **Chemin de build.** `image_source = "custom"` avec `container_build_config.enabled = true`.
  L'image est construite via Cloud Build en utilisant Kaniko et poussée vers le dépôt Artifact Registry du déploiement.
- **ARG de version spécifique à l'application.** Le Dockerfile lit **`CHANGEDETECTION_VERSION`**,
  et non l'élément générique `APP_VERSION` injecté par le socle (qui est forcé à `latest`).
  Lorsque `application_version = "latest"`, le build épingle un tag valide connu (`0.71.5`) ;
  sinon, il utilise la version demandée. Cela évite de résoudre un tag de base dérivé de `:latest` qui n'existe pas.
- **Mise en miroir.** `enable_image_mirroring` utilise par défaut `true` pour éviter les limites de taux du registre et améliorer la fiabilité des pulls.

Inspectez l'image déployée :

```bash
# The image reference is reported by the platform deployment output:
gcloud artifacts docker images list \
  <region>-docker.pkg.dev/$PROJECT/<repo-name> --project "$PROJECT"
```

---

## 3. Base de données — aucune {#3-database--none}

changedetection.io stocke tout son état sur disque, et non dans une base de données relationnelle.
`Changedetection_Common` définit par conséquent **`database_type = "NONE"`**, ne déclare aucun
`db_name`/`db_user`, et n'injecte **aucun job d'initialisation de base de données**. Il n'y a pas d'instance Cloud SQL, pas de job `db-init`, ni d'étape de migration de schéma. L'entrée
`initialization_jobs` est transmise sans modification pour les opérateurs qui souhaitent exécuter des tâches de chargement de données personnalisées, mais aucun job par défaut n'est ajouté.

Puisqu'il n'y a pas de base de données, il n'y a également **aucun besoin de Redis** — les deux wrappers de plateforme désactivent explicitement Redis.

---

## 4. Stockage de données persistant (compartiment Cloud Storage / PVC) {#4-persistent-datastore-cloud-storage-bucket--pvc}

Toutes les configurations de surveillance, les instantanés de pages et l'historique résident sous un unique répertoire de stockage de données. Le module standardise cela sur **`DATASTORE_PATH = /datastore`** et l'associe à un stockage persistant :

- **`storage_buckets`** déclare un compartiment (`name_suffix = "storage"`,
  classe `STANDARD`, `force_destroy = true`, versioning désactivé,
  `public_access_prevention = enforced`). Le socle le provisionne en tant que
  `gcs-<service_name>-storage` dans la région du déploiement et accorde l'accès au compte de service
  de la charge de travail.
- **`enable_gcs_storage_volume`** (par défaut `true`) monte ce compartiment en tant que volume **GCS FUSE**
  sur `/datastore`. C'est ainsi que Cloud Run persiste les données.
- Sur **GKE avec `stateful_pvc_enabled = true`**, le wrapper définit
  `enable_gcs_storage_volume = false` afin que le **PVC en mode bloc** du StatefulSet soit monté sur
  `/datastore` à la place — évitant ainsi un double montage au même chemin. Un PVC en mode bloc est
  fortement recommandé pour GKE car changedetection.io écrit un stockage de données basé sur des fichiers (JSON de surveillance plus fichiers d'instantanés d'historique) qui se comporte mieux sur un volume bloc POSIX que sur FUSE par-dessus du stockage d'objets.

Listez le compartiment de stockage de données :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
gcloud storage ls gs://<data-bucket>/          # bucket name is in the platform Outputs
```

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Changedetection_Common` établit l'environnement de base afin que l'application démarre
correctement lors du premier lancement :

- **`DATASTORE_PATH = "/datastore"`** — défini explicitement pour qu'il corresponde toujours au chemin du volume monté sur les deux plates-formes (la valeur par défaut de l'image est également `/datastore`).
- **Port du conteneur `5000`** — changedetection.io sert son interface Web sur le port 5000
  (`container_port = 5000`).
- **`BASE_URL`** — l'URL absolue utilisée dans les liens de notification. Sur Cloud Run, le
  wrapper y injecte l'URL prédite du service sous ce nom via
  `service_url_env_var_name = "BASE_URL"`. Sur GKE, il revient à l'opérateur de la définir
  (l'URL interne du cluster ne constitue pas un lien de notification utile).
- Tout paramètre `environment_variables` supplémentaire fourni par l'opérateur est fusionné par-dessus
  (par ex. `FETCH_WORKERS`, `PLAYWRIGHT_DRIVER_URL`).

---

## 6. Secrets — le premier mot de passe {#6-secrets--the-first-password}

changedetection.io démarre sans son propre mot de passe. Un nouveau site s'en voit donc attribuer un généré automatiquement avant de pouvoir être accessible ; il se trouve dans Secret Manager (`admin_password_secret_id`). Il est défini uniquement sur un site sans données : un mot de passe que le propriétaire définit, modifie ou supprime dans **Settings → General** est conservé, et un site antérieur à cette modification n'est pas altéré.

Le jeton d'accès de l'API REST optionnelle est généré et géré au sein de l'interface Web (**Settings → API**), et non ici ;
`api_key_secret_id` est toujours vide.

Le stockage de données lui-même n'est pas chiffré au niveau de l'application. IAP ou Cloud Armor peuvent être placés en amont du service
(consultez les guides de plateforme).

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les sondes par défaut ciblent la racine de l'interface Web `/`, qui renvoie **HTTP 200** dès que le
serveur Flask est prêt. Aucune authentification n'est requise au niveau du transport, ce qui fait de
`/` une cible de sonde sûre sur les deux plates-formes :

- **Sonde de démarrage (startup)** — HTTP `GET /`, délai initial de 15 secondes, période de 10 secondes,
  seuil d'échec de 10 nouvelles tentatives.
- **Sonde de vivacité (liveness)** — HTTP `GET /`, délai initial de 30 secondes, période de 30 secondes,
  seuil d'échec de 3 nouvelles tentatives.

Les guides des différentes variantes peuvent surcharger ces chemins et minutages dans leurs propres blocs `variables.tf`.

---

Pour la configuration spécifique à changedetection.io et orientée utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Changedetection_GKE](Changedetection_GKE.md)** et
**[Changedetection_CloudRun](Changedetection_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Changedetection sur Google Cloud Run](Changedetection_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Changedetection sur GKE Autopilot](Changedetection_GKE.md) — cette configuration déployée sur GKE.
