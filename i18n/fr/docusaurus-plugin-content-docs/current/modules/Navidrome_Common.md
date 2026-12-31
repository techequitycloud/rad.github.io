---
title: "Navidrome Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Navidrome — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Navidrome_Common.md @ 2ea88681 sha256:7b220891be56 -->

# Navidrome Common — Configuration d'application partagée {#navidrome-common--shared-application-configuration}

`Navidrome_Common` est la **couche application partagée** pour Navidrome. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à Navidrome sur laquelle s'appuient à la fois [Navidrome_GKE](Navidrome_GKE.md) et [Navidrome_CloudRun](Navidrome_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune entrée d'UI de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Navidrome, consultez les guides de plateforme ([Navidrome_GKE](Navidrome_GKE.md), [Navidrome_CloudRun](Navidrome_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Navidrome_Common | Où cela apparaît |
|---|---|---|
| Bootstrap administrateur | Lorsque `enable_admin_password = true` (**par défaut**), génère un mot de passe aléatoire de 24 caractères, le stocke dans **Secret Manager** et l'injecte sous la forme `ND_DEVAUTOCREATEADMINPASSWORD` afin que l'utilisateur `admin` soit créé automatiquement au premier démarrage | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enveloppe l'image officielle `deluan/navidrome` dans un wrapper léger afin que le socle puisse la mettre en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Aucun** — Navidrome utilise une base de données SQLite embarquée sous `/data` (`database_type = "NONE"`) | §Database dans les guides de plateforme |
| Bootstrap de base de données | **Aucun** — il n'y a pas de job `db-init` ; Navidrome gère son propre stockage | n/a |
| Stockage objet | Déclare le compartiment **Cloud Storage** `storage` qui prend en charge `/data` sur Cloud Run | Sortie `storage_buckets` |
| Paramètres principaux | Définit `ND_DATAFOLDER = /data`, `ND_MUSICFOLDER = /music`, `ND_PORT = 4533` et le port du conteneur `4533` | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit les sondes de démarrage / de vivacité par défaut ciblant `/ping` | §Observability dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Contrairement à une application s'appuyant sur une base de données, Navidrome n'a **pas de clé de chiffrement ni de secret de signature JWT** à gérer — les comptes utilisateurs et les sessions résident dans sa base de données SQLite embarquée. Le seul secret géré par cette couche est le **mot de passe administrateur du premier lancement**, contrôlé par `enable_admin_password` (par défaut `true`) :

- Lorsque `enable_admin_password = true` (par défaut), une valeur aléatoire de 24 caractères (`special = false`) est générée et stockée dans Secret Manager sous le nom `secret-<wrapper_prefix>-navidrome-admin-password`. Elle est injectée dans le conteneur en tant que variable d'environnement **`ND_DEVAUTOCREATEADMINPASSWORD`**, ce qui indique à Navidrome de créer automatiquement l'utilisateur `admin` avec ce mot de passe lors de son premier démarrage. Le nom d'utilisateur est fixé à `admin`.
- Lorsque `enable_admin_password = false`, aucun secret n'est créé et la table de correspondance des secrets du module est vide — vous créez à la place le premier administrateur via l'assistant Web du premier lancement de Navidrome lors de l'accès initial.

Le mot de passe est transmis à la charge de travail sous forme de **valeur brute** plutôt que via une lecture de source de données Secret Manager — la couche Common l'expose via la sortie `secret_values`, que le wrapper Cloud Run transfère sous la forme `module_explicit_secret_values` et que le wrapper GKE transfère sous la forme `explicit_secret_values` (en matérialisant un Secret Kubernetes natif). La sortie `secret_ids` mappe `ND_DEVAUTOCREATEADMINPASSWORD → <secret id>` et la sortie `admin_password_secret_id` affiche l'ID du secret (vide lorsque `enable_admin_password = false`).

Récupérez le mot de passe administrateur généré après le déploiement :

```bash
# List the admin-password secret for this deployment:
gcloud secrets list --project "$PROJECT" --filter="name~navidrome-admin-password"

# Read the password (log in as user "admin" with this value):
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Un utilitaire de nettoyage des secrets orphelins (`cleanup_orphaned_secrets`) supprime un secret de mot de passe administrateur périmé portant le même nom avant de le recréer, afin que les nouveaux déploiements ne provoquent pas de collision sur `409 already exists`. Consultez [App_Common](App_Common.md) pour le modèle partagé de secret et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Navidrome n'utilise **pas** de base de données externe. Tout son état — l'index de la bibliothèque musicale, les comptes utilisateurs, les playlists, le nombre de lectures et les paramètres — réside dans une **base de données SQLite embarquée** écrite sous `/data` (`ND_DATAFOLDER`). Par conséquent :

- `database_type = "NONE"` — aucune instance Cloud SQL, base de données ou utilisateur n'est créé pour Navidrome.
- Il n'y a **pas de job `db-init`** — Navidrome crée et migre son propre fichier SQLite au premier démarrage ; rien n'a besoin d'être amorcé (bootstrap) à l'avance.
- Aucune extension PostgreSQL, aucun `pgvector` et aucun Redis ne sont impliqués (`enable_postgres_extensions = false`).

La base de données étant un fichier situé sur le volume persistant `/data`, la durabilité est fonction du backend de stockage, et non d'un service de base de données géré (voir §5 et §7). Si vous avez besoin de tâches de chargement de données personnalisées ou de migration, vous pouvez fournir votre propre `initialization_jobs` ; aucun n'est fourni par défaut.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

Navidrome utilise un **Dockerfile de type wrapper léger** — il n'ajoute pas de script d'entrypoint personnalisé et exécute la commande de démarrage d'origine de l'image en l'état :

```dockerfile
ARG NAVIDROME_VERSION=0.54.5
FROM deluan/navidrome:${NAVIDROME_VERSION}
```

- **`image_source = "custom"`** — ceci est défini uniquement pour que le socle construise/mette en miroir l'image dans Artifact Registry ; aucun code d'application n'est superposé. Le build s'exécute via Cloud Build (Kaniko) et met en miroir le résultat dans le dépôt Artifact Registry partagé.
- **ARG de build spécifique à l'application** — le Dockerfile lit `NAVIDROME_VERSION`, et **non** le paramètre générique `APP_VERSION` que le socle injecte (et qui forcerait à `latest`). Lorsque `application_version = "latest"`, la couche Common fixe le build à `0.54.5` ; sinon, elle transmet directement la version demandée.
- **Pas de traduction d'entrypoint** — comme Navidrome ne nécessite aucun câblage de base de données ni réécriture d'URL au démarrage, le démarrage par défaut de l'image d'origine est utilisé tel quel.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Navidrome_Common` établit l'environnement minimal dont Navidrome a besoin pour démarrer lors du premier lancement et écrire son état sur le volume persistant (les `environment_variables` fournis par l'utilisateur l'emportent sur ces valeurs par défaut) :

- **`ND_DATAFOLDER = "/data"`** — pointe la base de données SQLite, le cache de métadonnées et l'index de recherche de Navidrome vers le volume persistant. Tout ce que Navidrome persiste réside sous ce répertoire unique.
- **`ND_MUSICFOLDER = "/music"`** — la bibliothèque musicale que Navidrome analyse. Ce chemin n'est **pas** monté automatiquement par le module ; fournissez la collection musicale via un montage `gcs_volumes` supplémentaire ou un montage NFS à `/music` (consultez les guides de plateforme). Navidrome le traite comme un contenu source en lecture seule.
- **`ND_PORT = "4533"`** — le port HTTP sur lequel Navidrome écoute, correspondant au port `container_port` du module.

Montage spécifique à la plateforme pour `/data` :

- **Cloud Run** monte le compartiment Cloud Storage `storage` sur `/data` via GCS FUSE (`enable_gcs_storage_volume = true`).
- **GKE** avec `stateful_pvc_enabled = true` (par défaut) monte un **PVC de type bloc** sur `/data` et définit `enable_gcs_storage_volume = false` pour éviter un double montage sur le même chemin. Gcsfuse ne pouvant pas héberger de manière fiable la base de données SQLite embarquée, GKE utilise donc un stockage par blocs à la place.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage (startup) et de vivacité (liveness) émettent toutes deux une requête **HTTP GET `/ping`**, qui renvoie `{"status":"ok"}` avec un statut `200` et ne nécessite **aucune authentification** — les sondes réussissent donc dès que le serveur HTTP est opérationnel, indépendamment de toute connexion administrateur.

- **Sonde de démarrage (Startup probe)** — `initial_delay = 15s`, `timeout = 5s`, `period = 10s`, `failure_threshold = 10`.
- **Sonde de vivacité (Liveness probe)** — `initial_delay = 30s`, `timeout = 5s`, `period = 30s`, `failure_threshold = 3`.

---

## 7. Stockage objet {#7-object-storage}

Un unique compartiment **Cloud Storage** est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail :

- **`name_suffix = "storage"`**, classe de stockage **STANDARD**, `force_destroy = true`, versioning désactivé, avec `public_access_prevention = "enforced"`. Son paramètre `location` est laissé vide afin que le socle le résolve vers la région de déploiement découverte automatiquement (évitant ainsi un remplacement forcé par modification de la localisation immuable lors d'un nouvel apply inter-régions).
- Sur Cloud Run, il prend en charge `/data` via GCS FUSE, et héberge ainsi la base de données SQLite, le cache de métadonnées, l'index de recherche et les journaux de Navidrome.

Affichez-le avec la commande :

```bash
gcloud storage buckets list --project "$PROJECT"
```

**Remarque sur le type de stockage.** Le répertoire `/data` de Navidrome effectue de nombreuses opérations sur SQLite et nécessite des E/S aléatoires à faible latence. Sur GKE, le PVC de type bloc (`stateful_pvc_enabled = true`) est la solution idéale et constitue le choix par défaut. Le montage GCS FUSE de Cloud Run convient pour un usage léger ou personnel, mais présente une latence plus élevée ; une bibliothèque très sollicitée ou volumineuse fonctionnera bien mieux sur le PVC de type bloc de GKE.

---

Pour la configuration spécifique à Navidrome destinée à l'utilisateur (variables par groupe, sorties et méthodes d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Navidrome_GKE](Navidrome_GKE.md)** et **[Navidrome_CloudRun](Navidrome_CloudRun.md)**.

## Guides associés {#related-guides}

- [Navidrome sur Google Cloud Run](Navidrome_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Navidrome sur GKE Autopilot](Navidrome_GKE.md) — cette configuration déployée sur GKE.
