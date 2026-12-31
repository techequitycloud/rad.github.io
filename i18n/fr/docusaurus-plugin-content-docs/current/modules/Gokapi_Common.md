---
title: "Gokapi Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Gokapi — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Gokapi_Common.md @ 2ea88681 sha256:841d0308fc1f -->

# Gokapi Common — Configuration d'application partagée {#gokapi-common--shared-application-configuration}

`Gokapi_Common` est la **couche application partagée** pour Gokapi. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Gokapi sur laquelle s'appuient à la fois [Gokapi_GKE](Gokapi_GKE.md) et [Gokapi_CloudRun](Gokapi_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Gokapi, consultez les guides de plateforme ([Gokapi_GKE](Gokapi_GKE.md), [Gokapi_CloudRun](Gokapi_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Gokapi_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère le mot de passe du premier administrateur (`admin`) et, uniquement lorsque `enable_api_key = true`, un jeton API aléatoire de 32 caractères ; les deux sont stockés dans **Secret Manager** | Injecté en tant que `RAD_ADMIN_PASSWORD` et `GOKAPI_API_KEY`, récupérables via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enveloppe l'image officielle `f0rc3/gokapi` avec un Dockerfile de build personnalisé léger et un point d'entrée (entrypoint) qui crée le premier administrateur ; build via Cloud Build / Kaniko | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe `database_type = "NONE"` — Gokapi n'a aucune base de données externe | §Base de données dans les guides de plateforme |
| Bootstrap de base de données | Aucun. Aucun job `db-init` n'est injecté ; seuls les éléments `initialization_jobs` fournis par l'utilisateur sont acceptés | Sortie `initialization_jobs` (vide sauf si fournie par l'utilisateur) |
| Stockage objet | Déclare le compartiment (bucket) de données **Cloud Storage** suffixé par `storage` et le monte éventuellement en tant que volume GCS Fuse sur `/data` | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement Gokapi de base : chemins des répertoires de configuration/données et port d'écoute fixe | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/` | §Observabilité dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Il n'y a pas de clé de chiffrement ni de secret JWT. Cette couche crée :

- **`RAD_ADMIN_PASSWORD`** (toujours) — le mot de passe généré du premier administrateur, `admin`, stocké en tant que `secret-<wrapper_prefix>-gokapi-admin-password`. Le point d'entrée le lit uniquement tant que le site n'a pas d'administrateur (voir [Section 4](#4-container-image-and-entrypoint)).
- **`GOKAPI_API_KEY`** (uniquement lorsque `var.enable_api_key = true`, par défaut `false`) — un jeton alphanumérique aléatoire de 32 caractères (`random_password`, `special = false`), stocké dans Secret Manager sous le nom `secret-<wrapper_prefix>-gokapi-api-key` et injecté en tant que variable d'environnement `GOKAPI_API_KEY`. Il s'agit d'un **jeton de commodité pour l'opérateur uniquement** — les véritables clés API de téléchargement/versement de Gokapi sont normalement générées depuis l'interface d'administration. Il n'y a pas de risque de rotation au sens habituel (rien n'en dépend cryptographiquement), mais sa rotation modifie la valeur qui a pu être communiquée à un appelant externe en tant que `GOKAPI_API_KEY`.

Récupérez-les après le déploiement :

```bash
# List the secrets (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~gokapi"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

L'ID du secret de l'administrateur est la sortie `admin_password_secret` des deux variantes de plateforme. Notez que l'ID du secret du jeton API n'est **pas** exposé de manière générique via le nom de clé de la carte de sortie `secret_ids` de ce module — il apparaît comme l'entrée `GOKAPI_API_KEY` de `secret_ids` (Cloud Run) ou comme la sortie `gokapi_api_key_secret_id` (GKE, injecté sous forme de Secret Kubernetes natif plutôt que via SecretSync). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity sur lequel s'appuient les deux variantes de plateforme.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

**Aucun (SQLite sur stockage monté).** `Gokapi_Common` code en dur `database_type = "NONE"` dans la sortie `config` qu'il renvoie au socle. Il n'y a pas d'instance Cloud SQL, pas de job `db-init` et aucun utilisateur/mot de passe de base de données d'aucune sorte. Gokapi gère son état entièrement par lui-même : il écrit une base de données SQLite interne sous `GOKAPI_CONFIG_DIR` et stocke les fichiers téléchargés sous `GOKAPI_DATA_DIR`, ces deux éléments étant pointés par ce module vers des sous-dossiers d'un volume unique monté (voir [Section 7](#7-object-storage)).

La sortie `initialization_jobs` est vide par défaut — `Gokapi_Common` via `main.tf` ne transmet les jobs que lorsque l'appelant fournit explicitement `var.initialization_jobs` ; aucun job de bootstrap de base de données par défaut n'est injecté car il n'y a pas de base de données à initialiser. Les champs `db_name` et `db_user` de la sortie `config` du module sont codés en dur à des chaînes vides, et `enable_cloudsql_volume = false` / `enable_postgres_extensions =
false` sont également fixes — tout cela est présent uniquement pour satisfaire le schéma générique du socle, et non parce que Gokapi les utilise.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image est un **wrapper léger** doté d'un point d'entrée concis :

```dockerfile
ARG GOKAPI_VERSION=v2.2.4
FROM f0rc3/gokapi:${GOKAPI_VERSION}
RUN rm -rf /app/data && ln -s /data/data /app/data
# ... copies admin-first.sh and entrypoint.sh
ENTRYPOINT ["/usr/local/bin/cloud-entrypoint.sh"]
CMD ["/app/run.sh"]
```

Le wrapper permet au socle de builder l'image en amont `f0rc3/gokapi` dans Artifact Registry sous `container_build_config` (`dockerfile_path = "Dockerfile"`, `context_path = "."`), plutôt que de la récupérer directement depuis Docker Hub au moment du déploiement.

Le build utilise un **argument de build spécifique à l'application**, `GOKAPI_VERSION`, au lieu du paramètre générique `APP_VERSION` que le socle injecte dans chaque build personnalisé (ce qui forcerait autrement le tag de l'image à `"latest"` — un tag que `f0rc3/gokapi` ne publie pas de manière fiable sous une forme stable). `Gokapi_Common` le résout ainsi :

```hcl
GOKAPI_VERSION = var.application_version == "latest" ? "v2.2.4" : var.application_version
```

Ainsi, la valeur par défaut `application_version = "latest"` à l'échelle de la campagne de la plateforme continue de pointer vers un tag testé et connu pour être bon (`v2.2.4`) plutôt que de casser le build. Le fichier `cloudbuild.yaml` dans `scripts/` met en miroir ce contenu exact de Dockerfile de manière intégrée (inline) en tant qu'étape de build Kaniko, s'auto-réparant face à un fichier vide ou manquant avant le build.

Sur un site sans administrateur, le point d'entrée (`entrypoint.sh`, avec `admin-first.sh`) exécute la configuration propre de Gokapi en mode privé, sur un port aléatoire et dans un dossier temporaire — stockage local, pas de chiffrement, un seul administrateur `admin` — puis lance Gokapi normalement. Un site déjà configuré est laissé tel quel. Si la vérification ne donne pas de réponse claire, le conteneur s'arrête et redémarre. Toute autre configuration d'exécution s'effectue purement par le biais de variables d'environnement (voir ci-dessous) et du volume monté.

---

## 5. Paramètres principales de l'application {#5-core-application-settings}

`Gokapi_Common` établit l'environnement Gokapi de base afin que l'application démarre correctement lors du premier lancement. Contrairement à la plupart des modules Common d'application, il y a très peu de paramètres à définir car Gokapi est un petit binaire Go autonome :

- **Répertoires de configuration et de données** — `GOKAPI_CONFIG_DIR = "/data/config"` (configuration de l'app plus la base de données de métadonnées SQLite) et `GOKAPI_DATA_DIR =
  "/data/data"` (fichiers téléchargés). Tous deux sont des sous-dossiers du point de montage persistant unique situé à `/data`, ce qui laisse le binaire de l'application à `/app` intact par rapport au montage.
- **Port d'écoute** — `GOKAPI_PORT = "53842"` est **codé en dur** dans la sortie `environment_variables` de ce module, correspondant au port fixe `container_port =
  53842` du module. Cette valeur est définie quelle que soit la plateforme et ne découle d'aucun variable.
- **Aucun autre paramètre de base.** Il n'y a pas de mode file d'attente, pas d'indicateur de télémétrie, pas de paramètre de mode d'exécution et pas de bascule d'inscription — le point d'entrée complète le reste de la configuration (voir [Section 4](#4-container-image-and-entrypoint)).

Les ajustements spécifiques à la plateforme sont minimes et résident presque entièrement en dehors de cette couche Common :

- **Cloud Run** transmet `container_port = var.container_port` via la fusion de `gokapi.tf` dans la configuration par application qui atteint le socle, de sorte que la valeur est techniquement active — mais la modifier pour qu'elle ne soit plus `53842` acheminerait du trafic vers un port sur lequel le conteneur (fixé à `GOKAPI_PORT = "53842"` ici) n'écoute pas réellement. Laissez la valeur par défaut.
- **GKE** déclare la variable équivalente `container_port` mais ne la transmet jamais au socle — elle y est inerte. La décision de persistance de GKE (PVC en mode bloc vs. GCS Fuse) est également pilotée par la variante GKE, et non directement par cette couche Common, bien que le mécanisme (`enable_gcs_storage_volume`) y soit implémenté — voir [Section 7](#7-object-storage).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent toutes deux `/` — la racine publique de Gokapi (son interface utilisateur) —, qui ne nécessite pas d'authentification et renvoie 200 dès que le binaire est à l'écoute, sans dépendance envers une base de données externe (puisqu'il n'y en a pas) :

- **Sonde de démarrage (startup)** — HTTP GET `/`, `initial_delay_seconds = 15`, `timeout_seconds = 5`, `period_seconds = 10`, `failure_threshold = 55` (environ 100 secondes de budget de nouvelle tentative après le délai initial).
- **Sonde de vivacité (liveness)** — HTTP GET `/`, `initial_delay_seconds = 30`, `timeout_seconds = 5`, `period_seconds = 30`, `failure_threshold = 3`.

Ces deux valeurs par défaut sont définies une seule fois dans la section `variables.tf` de ce module (`startup_probe` / `liveness_probe`) et sont identiques sur Cloud Run et GKE — aucune variante de plateforme ne les surcharge. Comme Gokapi n'a pas de base de données à attendre, la fenêtre de démarrage est comparativement courte par rapport aux modules d'application adossés à une base de données.

---

## 7. Stockage objet {#7-object-storage}

C'est la couche où se décide réellement la stratégie de persistance de Gokapi, et elle diffère significativement entre les deux variantes de plateforme, même si la déclaration sous-jacente est la même.

`Gokapi_Common` déclare toujours un compartiment (bucket) Cloud Storage via sa sortie `storage_buckets` (`name_suffix = "storage"`, classe `STANDARD`, `force_destroy = true`, sans versioning, `public_access_prevention =
"enforced"` et un champ `location` vide pour que le socle résolve la région de déploiement découverte automatiquement). Ce compartiment est provisionné chaque fois que `create_cloud_storage = true` (valeur par défaut de la plateforme), indépendamment de la manière dont il finit par être utilisé.

Le fait que ce compartiment soit réellement **monté** est contrôlé par `var.enable_gcs_storage_volume` (valeur par défaut `true` dans ce module) :

```hcl
_gokapi_extra_storage_volumes = var.enable_gcs_storage_volume ? [
  { name = "storage", mount_path = "/data", read_only = false }
] : []
```

- **Sur Cloud Run**, il n'y a aucun concept de PVC ou de stockage par blocs, de sorte que `Gokapi_CloudRun` laisse `enable_gcs_storage_volume` à sa valeur par défaut `true` et n'expose aucune variable pour le désactiver — le montage GCS Fuse à `/data` est le **seul** chemin de persistance dont dispose Gokapi sur cette plateforme. La base de données SQLite (`GOKAPI_CONFIG_DIR`) et chaque fichier téléchargé (`GOKAPI_DATA_DIR`) résident sur ce montage. GCS Fuse ne fournit pas de verrouillage de fichiers POSIX réel, ce qui représente un risque réel pour une application adossée à SQLite — consultez les sections sur les pièges dans [Gokapi_CloudRun](Gokapi_CloudRun.md#6-configuration-pitfalls--sensible-defaults).
- **Sur GKE**, `Gokapi_GKE` utilise par défaut un véritable PVC par blocs (`stateful_pvc_enabled = true`, qui résout également automatiquement `workload_type` en `StatefulSet`), monté sur le même chemin `/data`. Pour éviter un conflit de double montage sur ce chemin, le wrapper GKE définit `enable_gcs_storage_volume = false` chaque fois que le PVC du StatefulSet est actif — le compartiment `storage` est donc toujours créé (en supposant `create_cloud_storage =
  true`) mais reste **inutilisé** à moins qu'un opérateur ne désactive explicitement `stateful_pvc_enabled`, auquel cas le volume GCS Fuse de ce module se réactive au même chemin de montage.

Des volumes supplémentaires fournis par l'appelant (`var.gcs_volumes`) sont concaténés en amont du propre montage `storage` de ce module dans la liste `gcs_volumes` transmise au socle, de sorte qu'un montage personnalisé ne déplace jamais le montage du compartiment `storage`.

Liste du compartiment (présent sur les deux plateformes, monté uniquement selon la logique ci-dessus) :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
```

---

Pour la configuration spécifique à Gokapi et destinée à l'utilisateur (variables par groupe, sorties et méthodes pour explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Gokapi_GKE](Gokapi_GKE.md)** et **[Gokapi_CloudRun](Gokapi_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Gokapi sur Google Cloud Run](Gokapi_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Gokapi sur GKE Autopilot](Gokapi_GKE.md) — cette configuration déployée sur GKE.
