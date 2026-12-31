---
title: "PocketBase Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module PocketBase — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/PocketBase_Common.md @ 2ea88681 sha256:e15f1ece28d9 -->

# PocketBase Common — Configuration d'application partagée {#pocketbase-common--shared-application-configuration}

`PocketBase_Common` est la **couche application partagée** pour PocketBase. Elle n'est pas
déployée seule ; à la place, elle fournit la configuration spécifique à PocketBase sur laquelle
s'appuient à la fois [PocketBase_GKE](PocketBase_GKE.md) et [PocketBase_CloudRun](PocketBase_CloudRun.md),
afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux
ne configurent jamais directement cette couche — elle ne possède aucune entrée d'UI de déploiement propre — mais
comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement PocketBase, consultez les guides de plateforme
([PocketBase_GKE](PocketBase_GKE.md), [PocketBase_CloudRun](PocketBase_CloudRun.md))
et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par PocketBase_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Encapsule l'image préconstruite `ghcr.io/muchobien/pocketbase` via un Dockerfile léger afin que le socle puisse la builder ou la mettre en miroir dans **Artifact Registry** | Sortie `container_image` du déploiement de la plateforme |
| Version de l'image | Éingle `POCKETBASE_VERSION` à `0.43.3` lorsque `application_version = "latest"`, de sorte qu'aucun tag dérivé de `pocketbase:latest` inexistant ne soit jamais demandé | `container_build_config.build_args` |
| Moteur de base de données | Fixe `database_type = "NONE"` — PocketBase intègre une base de données **SQLite embarquée** ; aucune instance Cloud SQL n'est créée | §Comportement de la base de données dans les guides de plateforme |
| Bootstrap de la base de données | **Aucun** — PocketBase crée et migre automatiquement son propre schéma SQLite au premier démarrage, aucun job `db-init` n'est donc injecté | Comportement de l'application dans les guides de plateforme |
| Stockage persistant | Déclare un unique bucket de données **Cloud Storage** (suffixe `storage`) et le monte sur `/pb_data` sur Cloud Run via GCS FUSE ; sur GKE, un PVC de type bloc est monté au même chemin à la place | Sortie `storage_buckets` |
| Secrets | Un seul : `ADMIN_PASSWORD`, le premier mot de passe généré de `admin@example.com`. PocketBase émet et stocke toute autre authentification dans sa propre base de données SQLite | Sorties `secret_ids` / `secret_values` et `admin_password_secret_id` |
| Cache / file d'attente | **Aucun** — PocketBase est un backend unique et autonome qui n'utilise pas Redis | Les deux variantes définissent `enable_redis = false` |
| Paramètres principaux | Port du conteneur `8090`, premier administrateur créé au démarrage du conteneur | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `/api/health` | §Observabilité dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

PocketBase possède un secret injecté, le **mot de passe du premier administrateur** :

- `PocketBase_Common` le génère, le conserve dans Secret Manager et le transmet au
  conteneur sous la forme `ADMIN_PASSWORD` par le biais des sorties `secret_ids` et `secret_values`. La
  sortie `admin_password_secret_id` nomme le secret ; les guides de plateforme le renvoient en tant que
  `admin_password_secret`.
- `scripts/start.sh` s'exécute à chaque démarrage du conteneur. Il lance PocketBase sur une adresse
  accessible uniquement par le conteneur et crée `admin@example.com` s'il n'y a pas encore
  d'administrateur ; sinon, rien ne change. Si la réponse n'est pas claire, le conteneur s'arrête avant
  que le site ne soit public.
- PocketBase propose un lien secret dans ses logs pour créer le premier administrateur. Personne n'en a besoin ici : l'administrateur
  existe avant le démarrage public, et le lien du démarrage privé n'est pas affiché et ne fonctionne plus par la suite.
- Au premier démarrage de la version 0.23 ou ultérieure sur des données de la version 0.22, `start.sh` commence par copier la base de données dans un dossier
  `before-0.23-<time>` au sein de `/pb_data`. Si cette opération échoue, PocketBase ne démarre pas et la base de données reste dans son état initial.
- Toute l'authentification de l'API (jetons d'administration, enregistrements d'utilisateurs, collections d'authentification) est émise et
  stockée **par PocketBase lui-même** à l'intérieur de sa base de données SQLite embarquée sous `/pb_data`.

Si vous ajoutez vos propres secrets (par exemple, un mot de passe SMTP ou une clé d'accès S3 pour
des sauvegardes externes), injectez-les via l'entrée `secret_environment_variables` de la plateforme
sur le module de variante et confirmez-les avec :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~pocketbase"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le secret durable à protéger ne se trouve pas du tout dans Secret Manager — il s'agit de la **base de données SQLite située dans le bucket de données ou le PVC**, qui contient chaque enregistrement, administrateur et jeton.

---

## 3. Image de conteneur {#3-container-image}

L'image est un **wrapper léger** construit à partir de l'image amont préconstruite :

```dockerfile
ARG POCKETBASE_VERSION=0.43.3
FROM ghcr.io/muchobien/pocketbase:${POCKETBASE_VERSION}

COPY --chmod=0755 start.sh /usr/local/bin/pocketbase-start.sh
ENTRYPOINT ["/usr/local/bin/pocketbase-start.sh"]
```

- **Image de base :** `ghcr.io/muchobien/pocketbase` — une distribution de conteneur maintenue du
  serveur PocketBase en binaire unique.
- **Build :** le socle compile ce Dockerfile avec Cloud Build (Kaniko) et le pousse
  dans le dépôt Artifact Registry du déploiement ; `enable_image_mirroring = true` par
  défaut.
- **ARG de version spécifique à l'application.** Le Dockerfile lit `POCKETBASE_VERSION`, et **non** la
  variable générique `APP_VERSION` que le socle injecte (et qui forcerait sinon à `latest`).
  `PocketBase_Common` définit `POCKETBASE_VERSION = "0.43.3"` chaque fois que
  `application_version = "latest"`, de sorte que le build résout toujours vers un tag réel et existant.
- **Point d'entrée.** `start.sh` crée le premier administrateur (§2), puis exécute
  `serve --http=0.0.0.0:8090` avec son répertoire de données sur `/pb_data`, en correspondance avec le
  port du conteneur et le point de montage du stockage.

---

## 4. Initialisation de la base de données {#4-database-initialization}

**Il n'y a pas de job d'initialisation de base de données.** PocketBase est un unique binaire Go autonome doté d'une base de données **SQLite embarquée**. Dès le premier démarrage, il crée ses propres fichiers de base de données, tables et collections système sous `/pb_data`, et applique automatiquement toutes les migrations de schéma en attente à chaque démarrage ultérieur.

Par conséquent, `PocketBase_Common` :

- définit `database_type = "NONE"` (aucune instance Cloud SQL, utilisateur ou base de données n'est provisionné),
- n'injecte **aucun** `initialization_jobs` par défaut (les jobs personnalisés restent acceptés via
  l'entrée `initialization_jobs` pour des tâches de chargement de données sur mesure), et
- n'effectue **aucune** configuration de `pgvector`/extension et ne requiert aucun `enable_cloudsql_volume`.

La seule chose qui doit persister entre les redémarrages est le répertoire `/pb_data` — voir la
section suivante.

---

## 5. Stockage persistant {#5-persistent-storage}

PocketBase conserve **l'intégralité de son état** — la base de données SQLite, les fichiers importés et les paramètres —
sous un répertoire unique, `/pb_data`. `PocketBase_Common` déclare un unique bucket de données
Cloud Storage à cet effet et le monte différemment selon la plateforme :

| Plateforme | Persistance sur `/pb_data` | Mode de raccordement |
|---|---|---|
| **Cloud Run** | Volume GCS FUSE adossé au bucket `storage` | `enable_gcs_storage_volume = true` injecte le bucket sous forme de montage FUSE à l'emplacement `/pb_data` |
| **GKE** | PVC de type bloc (ReadWriteOnce) via un **StatefulSet** | `stateful_pvc_enabled = true` monte un PVC de type bloc sur `/pb_data` ; la couche Common définit `enable_gcs_storage_volume = false` dans ce cas pour éviter un double montage au même chemin |

Le bucket est déclaré avec :

- `name_suffix = "storage"`, résolu par le socle en
  `gcs-<service_name>-storage`,
- `location = ""` pour que le socle le place dans la région de déploiement découverte automatiquement (un emplacement en dur le fixerait et pourrait forcer le remplacement du bucket à emplacement immuable lors d'un nouvel apply dans une autre région),
- `storage_class = "STANDARD"`, `force_destroy = true`, `versioning_enabled = false`,
- `public_access_prevention = "enforced"`.

Listez le bucket après le déploiement :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
gcloud storage ls gs://<data-bucket>/          # bucket name is in the platform Outputs
```

> **Remarque sur le verrouillage SQLite.** SQLite s'appuie sur des verrous au niveau du système de fichiers. Un PVC de type bloc (valeur par défaut sur GKE)
> fournit un verrouillage POSIX fiable ; GCS FUSE (Cloud Run) constitue l'option pragmatique pour une instance unique. Quoi qu'il en soit, PocketBase doit tourner en tant
> **qu'instance unique** (`max_instance_count = 1`) — des écritures concurrentes sur un même fichier SQLite corrompantes les données.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les deux variantes configurent par défaut leurs sondes de démarrage et de vivacité sur **`/api/health`** — l'endpoint de santé public et non authentifié de PocketBase, qui renvoie un code HTTP `200` dès que le serveur est prêt.
Comme il n'y a pas de base de données externe à attendre, le premier démarrage est rapide ; la sonde de démarrage par défaut utilise un délai initial de 15 secondes avec une fenêtre de 40 essais, ce qui laisse une marge confortable pour l'initialisation de SQLite.

Vérifiez-le directement une fois le service démarré :

```bash
curl -s "$SERVICE_URL/api/health"      # {"code":200,"message":"API is healthy.", ...}
```

---

Pour la configuration spécifique à PocketBase et orientée utilisateur (variables par groupe, sorties et
méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme :
**[PocketBase_GKE](PocketBase_GKE.md)** et **[PocketBase_CloudRun](PocketBase_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [PocketBase sur Google Cloud Run](PocketBase_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [PocketBase sur GKE Autopilot](PocketBase_GKE.md) — cette configuration déployée sur GKE.
