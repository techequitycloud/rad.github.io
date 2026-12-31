---
title: "Calibre-Web Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Calibre-Web — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/CalibreWeb_Common.md @ 2ea88681 sha256:471e3a087b34 -->

# Calibre-Web Common — Configuration d'application partagée {#calibre-web-common--shared-application-configuration}

`CalibreWeb_Common` est la **couche application partagée** pour Calibre-Web. Elle n'est
pas déployée seule ; à la place, elle fournit la configuration spécifique à Calibre-Web
sur laquelle s'appuient [CalibreWeb_GKE](CalibreWeb_GKE.md) et
[CalibreWeb_CloudRun](CalibreWeb_CloudRun.md), afin que les deux variantes de plateforme
se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais
cette couche directement — elle ne possède aucune entrée d'interface de déploiement — mais comprendre
ce qu'elle fournit permet d'expliquer les valeurs par défaut visibles dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Calibre-Web, consultez les
guides de plateforme ([CalibreWeb_GKE](CalibreWeb_GKE.md),
[CalibreWeb_CloudRun](CalibreWeb_CloudRun.md)) et les guides de socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par CalibreWeb_Common | Où cela apparaît |
|---|---|---|
| Authentification | Génère un mot de passe de 24 caractères pour le premier administrateur, `admin`, et le stocke dans **Secret Manager** ; une étape de démarrage de l'image remplace le mot de passe connu publiquement par celui-ci | Page de connexion ; secret injecté en tant que `CALIBRE_ADMIN_PASSWORD` |
| Secret du mot de passe admin | Crée toujours `secret-<prefix>-<app>-admin-password` et l'expose via la variable d'environnement `CALIBRE_ADMIN_PASSWORD` | Sorties `secret_ids` / `admin_password_secret_id` ; récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Encapsule l'image officielle `lscr.io/linuxserver/calibre-web` pour permettre au socle de la mettre en miroir dans Artifact Registry | Sortie `container_image` du déploiement de plateforme |
| Moteur de base de données | **Aucun** — Calibre-Web utilise des bases de données SQLite internes sous `/config` (`database_type = "NONE"`) | §Database dans les guides de plateforme |
| Bootstrap de base de données | **Aucun** — il n'y a pas de job `db-init` ; Calibre-Web gère son propre stockage | S.O. |
| Stockage objet | Déclare le compartiment **Cloud Storage** `storage` qui prend en charge `/config` sur Cloud Run | Sortie `storage_buckets` |
| Paramètres principaux | Définit `PUID = 1000`, `PGID = 1000`, `TZ = Etc/UTC` et le port du conteneur `8083` | Comportement de l'application dans les guides de plateforme |
| Sondes de santé | Fournit les sondes de démarrage / de vivacité par défaut ciblant `/` (la page de connexion, `200`) | §Observability dans les guides de plateforme |

---

## 2. Les secrets dans Secret Manager {#2-secrets-in-secret-manager}

L'image amont démarre avec une connexion connue publiquement. `CalibreWeb_Common` génère à la place un
mot de passe fort, et `scripts/secure-admin` le définit avant le démarrage du serveur web :

- **`CALIBRE_ADMIN_PASSWORD`** — une valeur alphanumérique aléatoire de 24 caractères
  (`special = false`) stockée dans Secret Manager sous
  `secret-<prefix>-<app>-admin-password` (par exemple
  `secret-<prefix>-calibreweb-admin-password`). Il est injecté dans le conteneur en
  tant que variable d'environnement secrète via le mécanisme `module_secret_env_vars`
  du socle. La clé n'a pas de `__`, il s'agit donc d'un SecretSync GKE `targetKey` valide.

> **Remarque concernant la première connexion.** Connectez-vous en tant que `admin` avec ce mot de passe. Sur un site existant,
> cela remplace le mot de passe uniquement tant que celui connu publiquement fonctionne encore ; un mot de passe
> que vous avez défini vous-même n'est jamais modifié. Si l'étape échoue, Calibre-Web ne démarre pas.

Récupérez le secret après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~admin-password"

# Read the generated admin password:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Calibre-Web n'utilise **pas** de base de données externe. Tout son état — la
base de données de l'application (`app.db`), la base de données de métadonnées de la bibliothèque Calibre
(`metadata.db`), la configuration, le cache et les journaux — réside dans des **fichiers SQLite internes**
écrits sous `/config`. Les livres se trouvent dans `/config/books` ; `/books` est un lien vers
ce dernier. Une étape de démarrage de l'image y crée une bibliothèque vide s'il n'y en a pas, et y pointe
Calibre-Web si aucune bibliothèque n'est définie. Par conséquent :

- `database_type = "NONE"` — aucune instance Cloud SQL, base de données ou utilisateur n'est créé pour
  Calibre-Web.
- Il n'y a **pas de job `db-init`** — Calibre-Web initialise ses propres fichiers SQLite au
  premier démarrage ; rien n'a besoin d'être amorcé à l'avance.
- Aucune extension PostgreSQL, aucun `pgvector` et aucun Redis ne sont impliqués.

Puisque les bases de données sont des fichiers situés sur le volume persistant `/config`, la
durabilité dépend du système de stockage sous-jacent, et non d'un service de base de données géré (voir §5 et §7). Si
vous avez besoin de tâches de chargement de données personnalisées ou de migration, vous pouvez fournir votre propre
`initialization_jobs` ; aucun n'est fourni par défaut.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

Calibre-Web utilise un **Dockerfile d'encapsulation léger** — il n'ajoute pas de script
de point d'entrée personnalisé et exécute l'init s6 d'origine de l'image LinuxServer sans modification :

```dockerfile
ARG CALIBREWEB_VERSION=0.6.24
FROM lscr.io/linuxserver/calibre-web:${CALIBREWEB_VERSION}
```

- **`image_source = "custom"`** — cette valeur est définie uniquement pour que le socle
  construise/mette en miroir l'image dans Artifact Registry (via Cloud Build / Kaniko) ; il n'y
  a aucun code d'application superposé.
- **ARG de build spécifique à l'application** — le Dockerfile lit `CALIBREWEB_VERSION`, et **non** le
  paramètre générique `APP_VERSION` que le socle injecte (et qui forcerait à `latest`).
  Lorsque `application_version = "latest"`, la couche Common épingle le build à
  `0.6.24` ; sinon, elle transmet directement la version demandée.
- **Pas de traduction du point d'entrée** — comme Calibre-Web ne nécessite aucun câblage de base de données ni réécriture
  d'URL au démarrage, le démarrage par défaut de l'image amont est utilisé tel quel. L'image
  LinuxServer réduit les privilèges vers `PUID:PGID` (`1000:1000`) et conserve tout l'état
  sous `/config`.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`CalibreWeb_Common` établit l'environnement minimal dont Calibre-Web a besoin pour démarrer
lors du premier lancement et écrire son état sur le volume persistant :

- **`PUID = "1000"` / `PGID = "1000"`** — l'utilisateur/groupe vers lequel l'image LinuxServer
  rétrograde ses privilèges ; possède le point de montage `/config` pour que Calibre-Web puisse lire et écrire ses
  fichiers SQLite.
- **`TZ = "Etc/UTC"`** — fuseau horaire du conteneur ; surchargez-le via `environment_variables`.
- **Port du conteneur `8083`** — Calibre-Web sert du HTTP sur le port 8083 par défaut,
  ce qui correspond au paramètre `container_port` du module.
- **Aucun paramètre de télémétrie, de file d'attente ou de mode d'exécution** — il n'y a rien d'autre à
  configurer au démarrage ; la bibliothèque est créée et définie lors du premier lancement.

Montage spécifique à la plateforme de `/config` :

- **Cloud Run** monte le compartiment Cloud Storage `storage` sur `/config` via GCS FUSE
  (`enable_gcs_storage_volume = true`).
- **GKE** avec `stateful_pvc_enabled = true` monte un PVC de type bloc sur `/config` et définit
  `enable_gcs_storage_volume = false` pour éviter un double montage sur le même chemin. Un
  véritable PVC de type bloc est recommandé car gcsfuse peut corrompre SQLite ou les index de médias.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité émettent toutes deux une **requête HTTP GET sur `/`**, ce qui renvoie
la page de connexion de Calibre-Web (`200`) et ne nécessite **aucune authentification** — les sondes
réussissent donc dès que le serveur répond, indépendamment de toute connexion administrateur.

- **Sonde de démarrage (startup)** — `initial_delay = 15s`, `timeout = 5s`, `period = 10s`,
  `failure_threshold = 10`.
- **Sonde de vivacité (liveness)** — `initial_delay = 30s`, `timeout = 5s`, `period = 30s`,
  `failure_threshold = 3`.

---

## 7. Stockage objet {#7-object-storage}

Un unique compartiment **Cloud Storage** est déclaré ici et provisionné par le socle,
qui accorde également l'accès au compte de service de la charge de travail :

- **`name_suffix = "storage"`**, classe de stockage **STANDARD**, `force_destroy = true`,
  versionnement désactivé, avec `public_access_prevention = "enforced"`.
- L'emplacement du compartiment est laissé vide afin que le socle le résolve vers la
  région de déploiement découverte automatiquement (`coalesce(bucket.location, region)`), ce qui correspond
  aux modules testés et évite un remplacement forcé (force-replace) du compartiment à emplacement immuable lors
  d'un nouvel apply inter-région.
- Sur Cloud Run, il prend en charge `/config` via GCS FUSE, et abrite donc les bases de données
  SQLite de Calibre-Web (`app.db`, `metadata.db`), sa configuration, son cache et ses journaux.

Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

**Remarque concernant le type de stockage.** Le répertoire `/config` de Calibre-Web fait un usage intensif de SQLite et
nécessite idéalement du **stockage de blocs**. Sur GKE, le PVC de bloc (`stateful_pvc_enabled = true`)
est la solution idéale — E/S aléatoires à faible latence sur les fichiers SQLite, sans les
inconvénients de cohérence de gcsfuse. Le montage GCS FUSE de Cloud Run convient pour une instance unique
à dimensionnement fixe et un usage léger ; les bibliothèques plus volumineuses fonctionnent nettement mieux sur le PVC de bloc GKE.

---

Pour la configuration spécifique à Calibre-Web et orientée utilisateur (variables par groupe,
sorties, et comment explorer chaque service depuis la console et la CLI), consultez les guides de
plateforme : **[CalibreWeb_GKE](CalibreWeb_GKE.md)** et
**[CalibreWeb_CloudRun](CalibreWeb_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Calibre-Web sur Google Cloud Run](CalibreWeb_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Calibre-Web sur GKE Autopilot](CalibreWeb_GKE.md) — cette configuration déployée sur GKE.
