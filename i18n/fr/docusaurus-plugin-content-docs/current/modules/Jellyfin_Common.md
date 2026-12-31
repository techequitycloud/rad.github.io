---
title: "Jellyfin Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Jellyfin — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Jellyfin_Common.md @ 2ea88681 sha256:cc62bac05c8e -->

# Jellyfin Common — Configuration d'application partagée {#jellyfin-common--shared-application-configuration}

`Jellyfin_Common` est la **couche application partagée** pour Jellyfin. Elle n'est
pas déployée de manière isolée ; elle fournit plutôt la configuration
spécifique à Jellyfin sur laquelle reposent à la fois [Jellyfin_GKE](Jellyfin_GKE.md) et
[Jellyfin_CloudRun](Jellyfin_CloudRun.md), afin que les deux variantes de plateforme
se comportent de manière identique là où cela importe. Les utilisateurs finaux ne configurent jamais cette couche
directement — elle ne possède aucune entrée d'UI de déploiement propre — mais comprendre ce qu'elle
fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Jellyfin, consultez les
guides de plateforme ([Jellyfin_GKE](Jellyfin_GKE.md),
[Jellyfin_CloudRun](Jellyfin_CloudRun.md)) et les guides de socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Jellyfin_Common | Où cela apparaît |
|---|---|---|
| Authentification | Génère le mot de passe du premier administrateur, `admin`, et le stocke dans **Secret Manager** ; le conteneur crée le compte avant qu'un nouveau site ne soit accessible | Sortie `admin_password_secret` du déploiement de la plateforme |
| Clé API optionnelle | Lorsque `enable_api_key = true`, génère une clé API aléatoire de 32 caractères et la stocke dans **Secret Manager** | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Encapsule légèrement l'image officielle `jellyfin/jellyfin` afin que le socle puisse la mettre en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Aucun** — Jellyfin utilise des bases de données SQLite internes sous `/config` (`database_type = "NONE"`) | §Database dans les guides de plateforme |
| Bootstrap de la base de données | **Aucun** — il n'y a pas de job `db-init` ; Jellyfin gère son propre stockage | n/a |
| Stockage objets | Déclare le bucket **Cloud Storage** `storage` qui prend en charge `/config` sur Cloud Run | Sortie `storage_buckets` |
| Paramètres principaux | Définit `JELLYFIN_CONFIG_DIR = /config` et le port du conteneur `8096` | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit les sondes de démarrage/vivacité par défaut ciblant `/health` | §Observability dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

La couche génère toujours un secret : le mot de passe du premier administrateur, `admin`,
stocké en tant que `secret-<prefix>-<app>-admin-password`. Le conteneur le lit uniquement tant que le site
n'a pas d'administrateur. Modifier le secret ultérieurement ne modifie pas le mot de passe dans Jellyfin, et un
mot de passe modifié dans Jellyfin n'est pas réécrit. Un site existant conserve ses comptes et
ses mots de passe. Jellyfin n'utilise aucune clé de chiffrement ni aucun secret de signature JWT.

Le **seul secret optionnel** est une clé API, contrôlée par `enable_api_key`
(par défaut `false`) :

- Lorsque `enable_api_key = true`, une valeur aléatoire de 32 caractères est générée et stockée
  dans Secret Manager sous le nom `secret-<prefix>-<app>-api-key` (par exemple
  `secret-<prefix>-jellyfin-api-key`).
- Lorsque `enable_api_key = false` (la valeur par défaut), aucun secret de clé API n'est créé.

**Bug connu — ce secret n'est pas réellement utilisable par Jellyfin.** Les sorties `secret_ids`
et `secret_values` associent toutes deux la valeur générée au nom de variable d'environnement
`QDRANT__SERVICE__API_KEY` — un reste de copier-coller provenant du module Qdrant_Common
à partir duquel ce module a été cloné (voir le commentaire `# Injected as QDRANT__SERVICE__API_KEY env
var` dans `main.tf`). Jellyfin ne lit jamais cette variable ni aucune autre variable d'environnement
pour l'authentification par clé API — le script d'entrée (voir §4) ne l'utilise pas non plus, et les clés API
ne peuvent être créées que via un appel authentifié au tableau de bord (Dashboard) ou à l'API REST. Ainsi aujourd'hui,
`enable_api_key = true` crée uniquement un secret Secret Manager **orphelin** ; il ne
pré-provisionne pas de clé API fonctionnelle. Jellyfin crée et gère lui-même ses clés API
via **Dashboard → API Keys** dans l'interface web — cela reste le seul moyen d'obtenir
une clé utilisable.

Récupérez le secret après le déploiement (uniquement lorsque `enable_api_key = true`) :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~api-key"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Consultez [App_Common](App_Common.md) pour en savoir plus sur le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Jellyfin n'utilise **pas** de base de données externe. Tout son état — l'index de la
médiathèque, les comptes utilisateurs, l'historique de lecture et les paramètres — réside dans des **bases de données
SQLite internes** écrites sous `/config`. Par conséquent :

- `database_type = "NONE"` — aucune instance Cloud SQL, base de données ou utilisateur n'est créé pour
  Jellyfin.
- Il n'y a **aucun job `db-init`** — Jellyfin initialise ses propres fichiers SQLite au premier
  démarrage ; rien ne doit être amorcé (bootstrapped) au préalable.
- Aucune extension PostgreSQL, aucun `pgvector` et aucun Redis ne sont impliqués.

Les bases de données étant des fichiers sur le volume persistant `/config`, la durabilité est une
fonction du backend de stockage, et non d'un service de base de données managé (voir §5 et §7). Si
vous avez besoin de tâches de chargement de données personnalisées ou de migration, vous pouvez fournir votre propre
`initialization_jobs` ; aucun n'est fourni par défaut.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

Jellyfin utilise un **Dockerfile d'encapsulation léger** (thin-wrapper) au-dessus de l'image officielle. Il ajoute un
script de point d'entrée, qui crée l'administrateur d'un nouveau site puis exécute la commande
propre à l'image amont :

```dockerfile
ARG JELLYFIN_VERSION=10.10.7
FROM jellyfin/jellyfin:${JELLYFIN_VERSION}
```

- **`image_source = "custom"`** — le socle construit l'image avec Cloud Build dans
  Artifact Registry. Le build ajoute uniquement `entrypoint.sh` et `admin-first.sh`.
- **ARG de build spécifique à l'application** — le Dockerfile lit `JELLYFIN_VERSION`, et **non** la
  variable générique `APP_VERSION` que le socle injecte (et qui forcerait la valeur à `latest`).
  Lorsque `application_version = "latest"`, la couche Common épingle le build à
  `10.10.7` ; sinon, elle transmet directement la version demandée.
- **Pas de traduction de configuration** — Jellyfin ne nécessite ni câblage de base de données ni réécriture d'URL au
  démarrage.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Jellyfin_Common` établit l'environnement minimal dont Jellyfin a besoin pour démarrer
lors du premier lancement et écrire son état sur le volume persistant :

- **`JELLYFIN_CONFIG_DIR = "/config"`** — pointe la configuration de Jellyfin, les bases de
  données SQLite, les métadonnées, les plugins, le cache de transcodage et les journaux vers le volume persistant.
  Tout ce que Jellyfin persiste réside sous ce répertoire unique.
- **Port du conteneur `8096`** — Jellyfin sert du HTTP sur le port 8096 par défaut, ce qui correspond
  au paramètre `container_port` du module.
- **Aucun paramètre de télémétrie, de file d'attente ou de mode d'exécution** — il n'y a rien de plus à
  configurer au démarrage ; l'administrateur ajoute les bibliothèques dans l'interface web.

Montage spécifique à la plateforme de `/config` :

- **Cloud Run** monte le bucket Cloud Storage `storage` sur `/config` via GCS FUSE
  (`enable_gcs_storage_volume = true`).
- **GKE** avec `stateful_pvc_enabled = true` monte un PVC de type bloc sur `/config` et définit
  `enable_gcs_storage_volume = false` pour éviter un double montage sur le même chemin.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage (startup) et de vivacité (liveness) émettent toutes deux une **requête HTTP GET `/health`**, qui renvoie
la chaîne brute `Healthy` avec un statut `200` et ne nécessite **aucune authentification** —
ainsi, les sondes réussissent dès que le serveur dessert du trafic, indépendamment de toute connexion administrateur.

- **Sonde de démarrage (startup)** — `initial_delay = 15s`, `timeout = 5s`, `period = 10s`,
  `failure_threshold = 55`.
- **Sonde de vivacité (liveness)** — `initial_delay = 30s`, `timeout = 5s`, `period = 30s`,
  `failure_threshold = 3`.

---

## 7. Stockage objets {#7-object-storage}

Un seul bucket **Cloud Storage** est déclaré ici et provisionné par le socle,
qui accorde également l'accès au compte de service de la charge de travail :

- **`name_suffix = "storage"`**, classe de stockage **STANDARD**, avec
  `public_access_prevention = "enforced"`.
- Sur Cloud Run, il prend en charge `/config` via GCS FUSE, il contient donc les bases de
  données SQLite, les métadonnées, le cache et les journaux de Jellyfin.

Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

**Remarque sur le type de stockage.** Idéalement, un serveur multimédia requiert un **stockage par blocs** pour son
répertoire `/config` gourmand en SQLite et son cache de transcodage. Sur GKE, le PVC de type bloc
(`stateful_pvc_enabled = true`) est le choix le plus adapté — E/S aléatoires à faible latence sur les
fichiers SQLite. Le montage GCS FUSE de Cloud Run fonctionne mais présente une latence plus élevée et convient
mieux à un usage léger ; les bibliothèques volumineuses et le transcodage actif fonctionnent nettement mieux sur le
PVC de type bloc GKE.

Le PVC de type bloc GKE utilise par défaut la StorageClass `standard-rwo` adossée à des SSD, ce
qui consomme le quota régional strict `SSD_TOTAL_GB` — et le passage de l'application à zéro ne
libère **pas** le PVC, de sorte qu'une campagne de modules stateful peut épuiser ce quota.
Jellyfin illustre précisément le cas média/SQLite concerné : il n'a pas besoin d'IOPS SSD,
ainsi sur un projet dont le quota est restreint, remplacez-le par du HDD avec
`-var stateful_pvc_storage_class=rad-hdd-rwo` (`pd-standard`, consommant à la place le quota
`DISKS_TOTAL_GB` beaucoup plus important) — il s'agit toujours d'un véritable périphérique bloc, préservant ainsi
l'intégrité du verrouillage en écriture SQLite pour laquelle le PVC de type bloc existe.

---

Pour la configuration spécifique à Jellyfin et orientée utilisateur (variables par groupe,
sorties et méthodes d'exploration de chaque service depuis la console et la CLI), consultez les guides
de plateforme : **[Jellyfin_GKE](Jellyfin_GKE.md)** et
**[Jellyfin_CloudRun](Jellyfin_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Jellyfin sur Google Cloud Run](Jellyfin_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Jellyfin sur GKE Autopilot](Jellyfin_GKE.md) — cette configuration déployée sur GKE.
