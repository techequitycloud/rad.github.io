---
title: "Emby Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Emby — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Emby_Common.md @ 2ea88681 sha256:fde1196bb284 -->

# Emby Common — Configuration d'application partagée {#emby-common--shared-application-configuration}

`Emby_Common` est la **couche application partagée** pour Emby. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Emby sur laquelle s'appuient à la fois [Emby_GKE](Emby_GKE.md) et [Emby_CloudRun](Emby_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune entrée d'UI de déploiement propre —, mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Emby, consultez les guides de plateforme ([Emby_GKE](Emby_GKE.md), [Emby_CloudRun](Emby_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Emby_Common | Où cela apparaît |
|---|---|---|
| Authentification | Génère le mot de passe du premier administrateur, `admin`, et le stocke dans **Secret Manager** ; le conteneur crée le compte avant qu'un nouveau site ne soit accessible | Sortie `admin_password_secret` du déploiement de la plateforme |
| Clé API optionnelle | Lorsque `enable_api_key = true`, génère une clé API aléatoire de 32 caractères et la stocke dans **Secret Manager**, injectée sous le nom `EMBY_API_KEY` | Injectée automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe légèrement l'image officielle `emby/embyserver` afin que le socle puisse la mettre en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Aucun** — Emby utilise des bases de données SQLite internes sous `/config` (`database_type = "NONE"`) | §Database dans les guides de plateforme |
| Bootstrap de la base de données | **Aucun** — il n'y a pas de job `db-init` ; Emby gère son propre stockage | S/O |
| Stockage objet | Déclare le bucket **Cloud Storage** `storage` qui prend en charge `/config` sur Cloud Run | Sortie `storage_buckets` |
| Paramètres principaux | Définit `EMBY_CONFIG_DIR = /config` et le port du conteneur `8096` | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de démarrage/vivacité par défaut sous forme de vérifications **TCP** sur le port 8096 (pas de chemin de santé HTTP confirmé) | §Observabilité dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

La couche génère toujours un secret : le mot de passe du premier administrateur, `admin`, stocké sous la forme `secret-<prefix>-<app>-admin-password`. Le conteneur le lit uniquement tant que le site n'a pas d'administrateur. Modifier le secret ultérieurement ne change pas le mot de passe dans Emby, et un mot de passe modifié dans Emby n'est pas réécrit. Un site existant conserve ses comptes et ses mots de passe. Emby n'utilise aucune clé de chiffrement ni aucun secret de signature JWT.

Le **seul secret optionnel** est une clé API, contrôlée par `enable_api_key` (par défaut `false`) :

- Lorsque `enable_api_key = true`, une valeur aléatoire de 32 caractères est générée et stockée dans Secret Manager sous le nom `secret-<prefix>-<app>-api-key` (par exemple `secret-<prefix>-emby-api-key`), et injectée dans le conteneur sous la forme `EMBY_API_KEY` via le mécanisme `module_secret_env_vars` du socle sur Cloud Run et GKE.
- Lorsque `enable_api_key = false` (par défaut), aucun secret de clé API n'est créé.

**Remarque.** Emby lui-même n'a pas de variable d'environnement documentée qui consomme `EMBY_API_KEY` au démarrage — à l'instar de Jellyfin (le module dont celui-ci est issu), les propres clés API d'Emby sont créées et gérées via un appel Dashboard/REST authentifié (**Dashboard → API Keys**). Ce secret existe afin que les opérateurs disposent d'un identifiant stable, adossé à Secret Manager, à confier à des clients API externes s'ils choisissent de générer une clé équivalente dans l'application ; il est délibérément nommé avec un seul souligné (contrairement au nom de configuration imbriquée hérité de la source `QDRANT__SERVICE__API_KEY`) afin qu'il soit également un SecretSync `targetKey` GKE valide et qu'il passe par le chemin normal `module_secret_env_vars` sur les deux plateformes sans câblage particulier.

Récupérez le secret après le déploiement (uniquement lorsque `enable_api_key = true`) :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~api-key"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Emby n'utilise **pas** de base de données externe. Tout son état — l'index de la médiathèque, les comptes utilisateurs, l'historique de lecture et les paramètres — réside dans des **bases de données SQLite internes** écrites sous `/config`. Par conséquent :

- `database_type = "NONE"` — aucune instance Cloud SQL, base de données ou utilisateur n'est créé pour Emby.
- Il n'y a **pas de job `db-init`** — Emby initialise ses propres fichiers SQLite au premier démarrage ; rien n'a besoin d'être amorcé à l'avance.
- Aucune extension PostgreSQL, aucun `pgvector` et aucun Redis ne sont impliqués.

Les bases de données étant des fichiers situés sur le volume persistant `/config`, la durabilité relève du backend de stockage, et non d'un service de base de données géré (voir les sections §5 et §7). Si vous avez besoin de tâches personnalisées de chargement de données ou de migration, vous pouvez fournir votre propre `initialization_jobs` ; aucun n'est fourni par défaut.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

Emby utilise un **Dockerfile de type thin-wrapper** au-dessus de l'image officielle. Il ajoute un script de point d'entrée, qui crée l'administrateur d'un nouveau site, puis exécute la commande de l'image amont (basée sur s6-overlay) :

```dockerfile
ARG EMBY_VERSION=4.10.0.15
FROM emby/embyserver:${EMBY_VERSION}
```

- **`image_source = "custom"`** — le socle construit l'image avec Cloud Build dans Artifact Registry. Le build ajoute uniquement `entrypoint.sh` et `admin-first.sh`.
- **ARG de build spécifique à l'application** — le Dockerfile lit `EMBY_VERSION`, et **non** le `APP_VERSION` générique que le socle injecte (et qui forcerait la valeur à `latest`). Lorsque `application_version = "latest"`, la couche Common épingle le build à `4.10.0.15` ; sinon, elle transmet directement la version demandée.
- **Aucune traduction de configuration** — Emby ne nécessite aucun câblage de base de données ni réécriture d'URL au démarrage. Une vérification locale `docker build` + `docker run` a confirmé que l'image démarre proprement avec seulement `EMBY_CONFIG_DIR` défini, atteint la logique de démarrage propre d'Emby Server et renvoie une redirection 302 sur `/`.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Emby_Common` établit l'environnement minimal dont Emby a besoin pour s'initialiser au premier démarrage et écrire son état sur le volume persistant :

- **`EMBY_CONFIG_DIR = "/config"`** — pointe la configuration d'Emby, les bases de données SQLite, les métadonnées, les plugins, le cache de transcodage et les journaux vers le volume persistant. Tout ce qu'Emby persiste réside sous ce répertoire unique.
- **Port du conteneur `8096`** — Emby sert le trafic HTTP sur le port 8096 par défaut, ce qui correspond à `container_port` du module.
- **Aucun paramètre de télémétrie, de file d'attente ou de mode d'exécution** — il n'y a rien de plus à configurer au démarrage ; l'administrateur ajoute les bibliothèques dans l'interface web.

Montage spécifique à la plateforme de `/config` :

- **Cloud Run** monte le bucket Cloud Storage `storage` sur `/config` via GCS FUSE (`enable_gcs_storage_volume = true`).
- **GKE** avec `stateful_pvc_enabled = true` monte un PVC de type bloc sur `/config` et définit `enable_gcs_storage_volume = false` pour éviter un double montage sur le même chemin.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité sont des vérifications **TCP** ciblant le port 8096, et non des requêtes HTTP. Contrairement à Jellyfin (la source du clone, qui documente un point de terminaison HTTP non authentifié `/health` renvoyant `200`), Emby **n'a pas de point de terminaison de santé HTTP non authentifié confirmé et documenté** — un test de conteneur en direct a révélé que `/health` renvoie `404`, tandis que `/` répond par une redirection `302` vers l'interface web, confirmant que le serveur écoute mais excluant un chemin HTTP comme cible de sonde. TCP réussit dès que le processus d'écoute d'Emby lie le port, indépendamment de tout chemin spécifique ou comportement d'authentification non vérifié en amont.

- **Sonde de démarrage (startup)** — Port TCP 8096, `initial_delay = 15s`, `timeout = 5s`, `period = 10s`, `failure_threshold = 55`.
- **Sonde de vivacité (liveness)** — Port TCP 8096, `initial_delay = 30s`, `timeout = 5s`, `period = 30s`, `failure_threshold = 3`.

---

## 7. Stockage objet {#7-object-storage}

Un seul bucket **Cloud Storage** est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail :

- **`name_suffix = "storage"`**, classe de stockage **STANDARD**, avec `public_access_prevention = "enforced"`.
- Sur Cloud Run, il prend en charge `/config` via GCS FUSE, abritant ainsi les bases de données SQLite, les métadonnées, le cache et les journaux d'Emby.

Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

**Remarque sur le type de stockage.** Idéalement, un serveur multimédia requiert un **stockage par blocs** pour son répertoire `/config` (fortement sollicité par SQLite) et son cache de transcodage. Sur GKE, le PVC de type bloc (`stateful_pvc_enabled = true`) constitue la solution idéale : des E/S aléatoires à faible latence sur les fichiers SQLite. Le montage GCS FUSE de Cloud Run fonctionne mais présente une latence plus élevée et convient mieux à un usage léger ; les bibliothèques lourdes et le transcodage actif s'accommodent nettement mieux du PVC de type bloc GKE.

Le PVC de type bloc GKE utilise par défaut la classe de stockage `standard-rwo` basée sur SSD, ce qui consomme le quota régional strict `SSD_TOTAL_GB` — et le passage à l'échelle de l'application à zéro ne libère **pas** le PVC, de sorte qu'une campagne de modules avec état peut épuiser ce quota. Emby illustre précisément le cas média/SQLite concerné : il n'a pas besoin d'IOPS de type SSD. Par conséquent, sur un projet soumis à des quotas restreints, remplacez-le par du HDD en configurant `-var stateful_pvc_storage_class=rad-hdd-rwo` (`pd-standard`, ce qui consomme à la place le quota `DISKS_TOTAL_GB` beaucoup plus important) — il s'agit toujours d'un véritable périphérique de bloc, ce qui préserve l'intégrité du verrouillage d'écriture SQLite pour laquelle le PVC de type bloc existe.

---

## 8. Licence Emby Premiere (à titre informatif) {#8-emby-premiere-licensing-informational-only}

Cette couche ne touche jamais aux licences — elle est documentée ici car il s'agit de la question la plus fréquente lors de la comparaison de ce module avec `Jellyfin_Common`. Le serveur auto-hébergé de base d'Emby (toute la surface de ce module : lecture, analyse de bibliothèque, assistant de configuration et transcodage logiciel) ne nécessite **aucune clé de licence ni aucun compte emby.media**. **Emby Premiere** est un abonnement payant distinct et optionnel, souscrit au sein de l'interface web d'Emby après le déploiement ; il débloque le transcodage accéléré matériellement, les applications clientes complètes pour mobile/TV, la TNT/DVR (Live TV) et la synchronisation hors ligne. Aucun de ces verrouillages n'est appliqué ou contourné par ce module — cela affecte uniquement ce que l'*opérateur* choisit de débloquer après le déploiement, et non le déploiement du module ou le démarrage du serveur.

---

Pour la configuration spécifique à Emby et orientée utilisateur (variables par groupe, sorties et méthodes d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Emby_GKE](Emby_GKE.md)** et **[Emby_CloudRun](Emby_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Emby sur Google Cloud Run](Emby_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Emby sur GKE Autopilot](Emby_GKE.md) — cette configuration déployée sur GKE.
