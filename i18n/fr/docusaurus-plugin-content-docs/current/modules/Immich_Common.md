---
title: "Immich Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Immich — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Immich_Common.md @ 2ea88681 sha256:fcf44db15162 -->

# Immich Common — Configuration d'application partagée {#immich-common--shared-application-configuration}

`Immich_Common` est la **couche d'application partagée** pour Immich. Elle n'est pas déployée seule ; elle fournit la configuration spécifique à Immich sur laquelle s'appuie [Immich_GKE](Immich_GKE.md). Contrairement à la plupart des paires d'applications sur la plateforme, il n'y a délibérément **pas de variante Immich CloudRun** : la bibliothèque de médias d'Immich repose sur un système de fichiers local (elle n'a pas de backend de stockage S3/GCS) et les transferts de photos/vidéos atteignent régulièrement plusieurs gigaoctets — ce qui ne correspond pas au modèle de requête de Cloud Run —, la variante GKE est donc l'unique consommatrice de cette couche. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut visibles dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Immich, consultez le guide de la plateforme ([Immich_GKE](Immich_GKE.md)) ainsi que les guides de socle ([App_GKE](App_GKE.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Immich_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Build personnalisé léger `FROM ghcr.io/immich-app/immich-server` ajoutant un point d'entrée cloud ; compilé via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Résolution de version | `application_version = "latest"` résout vers la version testée **`v4.0.1`** ; exposé en tant que `resolved_version` pour que l'image de machine learning reste strictement synchronisée | Tags d'image sur les deux conteneurs |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** (Immich nécessite PostgreSQL >= 14, < 20) et active l'extension `vector` sur l'instance | §Database dans le guide de la plateforme |
| Amorçage de la base de données | Définit le job `db-init` du premier déploiement — base de données, utilisateur, privilèges, extensions `pgvector` + `earthdistance` | Sortie `initialization_jobs` |
| Recherche vectorielle | Définit `DB_VECTOR_EXTENSION = "pgvector"` — la solution de repli documentée d'Immich (Cloud SQL ne dispose pas de VectorChord) | Comportement de recherche intelligente |
| Bibliothèque de médias | Définit `IMMICH_MEDIA_LOCATION` (par défaut `/usr/src/app/upload`) ; la variante GKE y monte exactement le volume NFS partagé | §Storage dans le guide de la plateforme |
| Paramètres principaux | `IMMICH_PORT = 2283`, `IMMICH_ENV = production`, télémétrie désactivée | Comportement de l'application |
| Contrôles de santé | Sondes de démarrage/de vivacité par défaut ciblant `GET /api/server/ping` (non authentifié) | §Observability dans le guide de la plateforme |
| Secrets | Le mot de passe du premier administrateur, généré et stocké dans **Secret Manager**. Les clés de signature JWT d'Immich résident dans la base de données ; `DB_PASSWORD` est injecté par le socle sous le nom exact lu par Immich | Sortie `admin_password_secret` |
| Stockage objet | **Aucun** (`storage_buckets = []`) — la bibliothèque de médias est sur NFS, pas sur GCS | Aucun bucket géré par le module |

---

## 2. Image de conteneur et résolution de version {#2-container-image-and-version-resolution}

L'image personnalisée est délibérément légère — une seule couche par rapport à l'image officielle :

```dockerfile
ARG IMMICH_VERSION=v4.0.1
FROM ghcr.io/immich-app/immich-server:${IMMICH_VERSION}
```

ainsi que le point d'entrée cloud, chaîné via `tini` dans l'élément amont
`CMD ["./start.sh"]`. Le port 2283 est exposé et l'élément amont
`WORKDIR /usr/src/app` est conservé.

Deux faits relatifs aux versions sont déterminants :

- **Immich ne publie aucun tag `latest`** — uniquement `release` (stable continu) et
  des tags épinglés `vX.Y.Z`. `Immich_Common` résout `application_version = "latest"`
  vers la version testée `v4.0.1` au moment du plan.
- **L'ARG de build est spécifique à l'application (`IMMICH_VERSION`) intentionnellement.** Le socle
  injecte `APP_VERSION` dans le paramètre `build_args` de chaque build personnalisé et l'emporte lors de la fusion ;
  si le Dockerfile avait utilisé `APP_VERSION`, un déploiement `latest`
  essaierait de récupérer l'élément inexistant `immich-server:latest`. Le tag résolu est également exporté en tant que
  sortie `resolved_version`, que la variante GKE utilise pour l'image de
  machine learning précompilée (`ghcr.io/immich-app/immich-machine-learning:<same tag>`)
  afin que le serveur et le ML ne divergent jamais.

---

## 3. Le point d'entrée cloud — pourquoi le mappage des variables d'environnement à l'exécution {#3-the-cloud-entrypoint--why-runtime-env-mapping}

`scripts/entrypoint.sh` s'exécute avant le démarrage d'Immich et associe les variables d'environnement injectées par le socle aux noms attendus par Immich :

| Nom Immich | Mappé depuis | Remarques |
|---|---|---|
| `DB_HOSTNAME` | `DB_HOST` ou `DB_IP` (solution de repli `127.0.0.1`) | Un chemin de *répertoire de sockets* Cloud SQL Auth Proxy est réécrit vers `127.0.0.1` — le proxy écoute également sur localhost en TCP |
| `DB_USERNAME` | `DB_USER` | |
| `DB_DATABASE_NAME` | `DB_NAME` | |
| `DB_PORT` | — | Valeurs par défaut `5432` |
| `REDIS_HOSTNAME` | `REDIS_HOST` (partie hôte) | La plateforme injecte l'IP Redis co-hébergée sur le serveur NFS lorsque `enable_redis = true` ; `REDIS_HOST` peut arriver sous la forme `host` ou `host:port`, et le point d'entrée supprime tout port afin que `REDIS_HOSTNAME` soit un nom d'hôte ou une IP nu(e) ; **vide → le point d'entrée s'arrête (code de sortie 1) avec une erreur claire** (Immich nécessite Redis) |
| `REDIS_PORT` | `REDIS_HOST` (partie port) | Extrait d'un paramètre `host:port` `REDIS_HOST` lorsqu'il est présent ; valeur par défaut `6379` sinon |
| `REDIS_PASSWORD` | `REDIS_AUTH` | Uniquement lorsqu'il est défini |
| `DB_PASSWORD` | _(aucun mappage nécessaire)_ | Le socle l'injecte sous le nom exact lu par Immich |

**Pourquoi un point d'entrée plutôt que des références `$(VAR)` Kubernetes :** Kubernetes
résout `$(VAR)` uniquement par rapport aux entrées d'environnement définies *plus tôt* dans
la liste d'environnement (triée par ordre alphabétique). `DB_DATABASE_NAME` se trie avant `DB_NAME`, de sorte
qu'une référence `DB_DATABASE_NAME = "$(DB_NAME)"` atteindrait Immich sous la forme de la chaîne littérale
`$(DB_NAME)`. Le mappage à l'exécution dans le point d'entrée contourne entièrement cette contrainte d'ordre.

Le point d'entrée fait l'écho des éléments résolus `DB_HOSTNAME`, `DB_DATABASE_NAME`,
`DB_USERNAME`, `REDIS_HOSTNAME:PORT`, et de l'emplacement des médias avant d'exécuter un `exec` sur
le script de démarrage amont — les premières lignes du journal du pod montrent exactement à quoi Immich
s'est connecté. Il **résout également le script de démarrage selon les structures d'images** : Immich
v3 a déplacé l'application vers `/usr/src/app/server` (script de démarrage à
l'emplacement `/usr/src/app/server/bin/start.sh`) tandis que les images plus anciennes conservent
`/usr/src/app/start.sh` — le point d'entrée teste les deux candidats et ajuste le
répertoire de travail avant `exec`.

**L'administrateur en premier.** Avant le `exec` final, le point d'entrée démarre Immich sur
`127.0.0.1:3999` et demande si un administrateur existe. Sur un nouveau site, il crée
`admin_email` avec le mot de passe généré, puis arrête cette instance privée et démarre
Immich normalement. Sans réponse claire, le conteneur s'arrête et redémarre ; il n'ouvre pas
le site. La vérification s'exécute à chaque démarrage.

---

## 4. Moteur de base de données et amorçage {#4-database-engine-and-bootstrap}

Immich nécessite PostgreSQL ; `Immich_Common` épingle `database_type = "POSTGRES_15"`.
Lors du premier déploiement, un job ponctuel (`db-init`, image `postgres:15-alpine`,
délai d'attente de 600 secondes, `execute_on_apply = true`) exécute `scripts/db-init.sh`, qui effectue
de manière idempotente les actions suivantes :

1. Détecte le socket Unix Cloud SQL Auth Proxy (ou bascule vers `DB_IP`/`DB_HOST` via TCP),
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour) l'utilisateur de l'application avec le mot de passe généré,
4. Crée (ou reconfigure) la base de données de l'application avec cet utilisateur comme propriétaire,
5. Accorde tous les privilèges sur la base de données et le schéma `public`,
6. **Pré-crée l'extension `pgvector`** en tant que superutilisateur afin que l'élément
   `CREATE EXTENSION IF NOT EXISTS` d'Immich devienne une opération neutre sans privilège requis, accorde
   `cloudsqlsuperuser` à l'utilisateur de l'application pour que les migrations amont puissent gérer
   elles-mêmes les extensions, et **pré-crée `earthdistance`** (utilisée par Immich pour
   le géocodage inversé),
7. Signalise au conteneur secondaire (sidecar) Cloud SQL Auth Proxy de s'arrêter proprement.

Le job peut être réexécuté sans risque. Deux faits relatifs à la recherche vectorielle :

- **Cloud SQL ne dispose pas de VectorChord**, l'extension vectorielle privilégiée d'Immich. L'environnement
  d'exécution est par conséquent configuré avec `DB_VECTOR_EXTENSION = "pgvector"` —
  la solution de repli officiellement reconnue par Immich. Fonctionnellement complet ;
  la construction d'index et les requêtes sont plus lentes que sous VectorChord sur de grandes bibliothèques.
- L'extension `vector` est *également* activée au niveau de l'instance via
  `enable_postgres_extensions = true` / `postgres_extensions = ["vector"]`, et
  le job `db-init` la pré-crée de manière défensive dans la base de données.

Immich applique ses propres migrations de schéma à chaque démarrage — aucun job de migration distinct n'existe ni n'est nécessaire.

---

## 5. Bibliothèque de médias — NFS, pas de stockage objet {#5-media-library--nfs-not-object-storage}

Immich ne dispose **pas de backend de stockage S3/GCS** : `IMMICH_MEDIA_LOCATION` doit être un véritable
chemin de système de fichiers contenant chaque original, vignette et vidéo transcodée.
`Immich_Common` définit par défaut le répertoire de téléchargement intégré au conteneur d'Immich
`/usr/src/app/upload` (la variable `media_location`), et la variante GKE y monte
exactement le volume NFS partagé de la plateforme (`nfs_mount_path`) afin que la bibliothèque
survive aux redémarrages et replanifications des pods. C'est également la raison pour laquelle la couche ne déclare aucun bucket GCS
(`storage_buckets = []`) et pourquoi la variante GKE valide
`enable_nfs = true` et `max_instance_count = 1` au moment du plan.

---

## 6. Paramètres principaux de l'application {#6-core-application-settings}

Valeurs par défaut injectées dans `config.environment_variables` (les valeurs fournies par
l'appelant `environment_variables` venant s'y substituer) :

| Variable | Valeur | Remarques |
|---|---|---|
| `IMMICH_PORT` | `"2283"` | Correspond à `container_port = 2283` |
| `IMMICH_MEDIA_LOCATION` | `/usr/src/app/upload` | Bibliothèque de médias adossée à NFS |
| `DB_VECTOR_EXTENSION` | `"pgvector"` | Solution de repli Cloud SQL (pas de VectorChord) |
| `IMMICH_ENV` | `"production"` | API + workers d'arrière-plan dans le même processus (l'amont a fusionné le conteneur des microservices dans la v1.106) |
| `IMMICH_TELEMETRY_INCLUDE` | `""` | Télémétrie désactivée par défaut |

Valeurs par défaut des ressources : `cpu_limit = "2000m"`, `memory_limit = "4Gi"`.

Le **conteneur de machine learning** (recherche intelligente CLIP, reconnaissance faciale — inférence sur CPU, sans GPU) ne fait intentionnellement *pas* partie de l'élément `config` de cette couche
(`additional_services = []` ici) : la variante GKE le définit de manière intégrée (inline) pour que la liste des services
soit connue au moment du plan (un chemin de sortie de module serait « connu après l'apply » et perturberait la planification `for_each`). La variante consomme `resolved_version` pour
l'étiqueter, redéfinit `IMMICH_PORT = "3003"` dans ses variables d'environnement (l'image ML lit la même
variable que le serveur), et injecte son URL dans le serveur en tant que
`IMMICH_MACHINE_LEARNING_URL` — le véritable nom DNS du Service Kubernetes
(`http://<service>-ml:3003`), défini via `module_env_vars` car le mécanisme
`output_env_var_name` du socle compose une URL avec un nom nu non résoluble (stocké dans
la variable d'environnement inutilisée `IMMICH_ML_URL_FOUNDATION_UNUSED`).

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut ciblent le protocole HTTP `GET /api/server/ping` — l'endpoint de vivacité **non authentifié** d'Immich (renvoie `{"res":"pong"}`). Les sondes s'exécutent sans authentification (kubelet), de sorte qu'une page de santé protégée par authentification renverrait une erreur 401/403 et bloquerait
le déploiement. La sonde de démarrage autorise 55 échecs à un intervalle de 10 secondes après un délai initial de 30 secondes (environ 5 minutes) — ce qui suffit pour les migrations de schéma du premier démarrage ; la sonde de vivacité vérifie toutes les 30 secondes avec un seuil de 3 échecs.

---

## 8. Sorties {#8-outputs}

| Sortie | Type | Description |
|---|---|---|
| `config` | `object` | Configuration complète de l'application consommée par le socle (image + configuration de build, port, contrat de base de données, variables d'environnement, job `db-init`, sondes). |
| `secret_ids` | `map(string)` | `RAD_ADMIN_PASSWORD` — le secret contenant le mot de passe du premier administrateur. |
| `secret_values` | `map(string)` | Le mot de passe généré (sensible). |
| `storage_buckets` | `list(object)` | `[]` — la bibliothèque de médias est adossée à NFS. |
| `resolved_version` | `string` | Tag d'image réellement déployé (`latest` → `v4.0.1`) ; maintient le conteneur de machine learning strictement synchronisé avec le serveur. |
| `path` | `string` | Chemin absolu vers le répertoire du module ; résout `scripts_dir`. |
| `resource_prefix` | `string` | Préfixe de nommage des ressources (transmis depuis l'entrée). |
| `service_name` | `string` | `<application_name><resource_prefix>`. |

---

Pour la configuration spécifique à Immich et destinée à l'utilisateur (variables par groupe, sorties, exploration des services depuis la console et la CLI, ainsi que le tableau des pièges classés par niveau de risque), consultez le guide de la plateforme : **[Immich_GKE](Immich_GKE.md)**.

## Guides associés {#related-guides}

- [Immich sur GKE Autopilot](Immich_GKE.md) — cette configuration déployée sur GKE.
