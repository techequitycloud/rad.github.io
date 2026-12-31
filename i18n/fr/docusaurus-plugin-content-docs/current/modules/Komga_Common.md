---
title: "Komga Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Komga — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Komga_Common.md @ 2ea88681 sha256:726e7a7e1c45 -->

# Komga Common — Configuration d'application partagée {#komga-common--shared-application-configuration}

`Komga_Common` est la **couche application partagée** pour Komga. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à Komga sur laquelle s'appuient [Komga_GKE](Komga_GKE.md) et [Komga_CloudRun](Komga_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Komga, consultez les guides de plateforme ([Komga_GKE](Komga_GKE.md), [Komga_CloudRun](Komga_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Komga_Common | Où cela apparaît |
|---|---|---|
| Authentification | Génère le mot de passe du premier administrateur (`admin_email`) et crée cet utilisateur avant qu'un nouveau site ne soit accessible | Sortie `admin_password_secret` |
| Image de conteneur | Une image légère construite avec Cloud Build au-dessus de `gotson/komga` officielle | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Aucun** — Komga utilise une base de données SQLite intégrée (`database.sqlite`, mode WAL) sous `/config` (`database_type = "NONE"`) | §Database dans les guides de plateforme |
| Bootstrap de la base de données | **Aucun** — il n'y a pas de job `db-init` ; Komga gère son propre stockage et son schéma (les migrations Flyway s'exécutent automatiquement au démarrage) | S/O |
| Stockage objet | Déclare le seau **Cloud Storage** `storage` qui prend en charge `/config` sur Cloud Run (et sur GKE lorsque le PVC de type bloc est désactivé) | Sortie `storage_buckets` |
| Paramètres principaux | Définit le port du conteneur `25600` et, éventuellement, le dimensionnement du tas JVM via `JAVA_TOOL_OPTIONS` | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de démarrage / de vivacité par défaut ciblant `/actuator/health` | §Observability dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Le seul secret généré est le mot de passe du premier administrateur. La variable des wrappers `admin_email` (valeur par défaut `admin@example.com`) définit l'e-mail de connexion de cet utilisateur. Sur un nouveau site, le point d'entrée de l'image lance Komga uniquement sur localhost, crée l'administrateur, puis ouvre le site. Komga ne nécessite aucune clé de chiffrement, aucun jeton d'administrateur ni aucun secret de signature JWT fourni par l'opérateur.

Le secret n'est lu que tant que le site n'a pas d'utilisateur : un site existant conserve ses comptes, et un mot de passe modifié dans Komga n'est pas réécrit. Avec `container_image_source = "prebuilt"`, l'image officielle s'exécute sans modification et n'utilise pas le secret.

Le mot de passe est transmis en tant que `RAD_ADMIN_PASSWORD` via deux sorties :

- `secret_ids` (transmis au socle en tant que `module_secret_env_vars`)
- `secret_values` (transmis sous forme de correspondance explicite de valeurs de secrets)

Les secrets que vous ajoutez vous-même via l'entrée `secret_environment_variables` de la plateforme sont listés à côté :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~komga"
```

Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Komga ne prend **pas** en charge de base de données externe. Tout son état — l'index de la bibliothèque, les comptes d'utilisateurs, la progression de la lecture, les signets, les collections et les paramètres — réside dans une **base de données SQLite intégrée** (`database.sqlite`, mode WAL) écrite sous `/config`, aux côtés de l'index de recherche en texte intégral Lucene, du cache de miniatures, de la file d'attente des tâches (`tasks.sqlite`) et des journaux. Confirmé via une demande de fonctionnalité en amont de Komga (ticket #1327, ouvert et non implémenté) — il n'y a pas d'option de base de données externe à activer. Par conséquent :

- `database_type = "NONE"` — aucune instance Cloud SQL, aucune base de données et aucun utilisateur ne sont créés pour Komga.
- Il n'y a **pas de job `db-init`** — Komga exécute ses propres migrations de schéma Flyway au premier démarrage (confirmé via les journaux du conteneur local : `org.flywaydb.core.FlywayExecutor`) ; rien n'a besoin d'être amorcé à l'avance.
- Aucune extension PostgreSQL, aucun plugin MySQL et aucun Redis ne sont impliqués.

La base de données étant un fichier sur le volume persistant `/config`, la durabilité est fonction du backend de stockage, et non d'un service de base de données managé (voir §5 et §7). Si vous avez besoin de tâches personnalisées de chargement de données ou de migration, vous pouvez fournir votre propre `initialization_jobs` ; aucune n'est fournie par défaut.

---

## 4. Image de conteneur {#4-container-image}

Komga propose une image multi-architecture (`gotson/komga`). Ce module construit une image légère par-dessus :

- **`image_source = "custom"`** — Cloud Build exécute `scripts/Dockerfile` (`FROM gotson/komga:<version>`), qui ajoute uniquement le point d'entrée créant l'administrateur avant qu'un nouveau site ne soit accessible.
- **`container_image_source = "prebuilt"`** dans le wrapper déploie l'image officielle sans modification. Un nouveau site n'a alors pas d'administrateur jusqu'à ce que le premier visiteur en crée un.
- **`application_version`** est transmis comme argument de build `KOMGA_VERSION` et utilisé comme tag d'image (par ex. `"latest"`, `"1.25.0"`).

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Komga_Common` établit l'environnement minimal dont Komga a besoin pour démarrer lors du premier lancement et écrire son état sur le volume persistant :

- **Port du conteneur `25600`** — Komga dessert HTTP sur le port 25600 par défaut (confirmé via `EXPOSE` de l'image), ce qui correspond à `container_port` du module.
- **Répertoire d'état fixe `/config`** — défini via la valeur par défaut de la variable d'environnement `KOMGA_CONFIGDIR` de l'image (confirmée via `docker inspect`). La configuration de Komga, la base de données SQLite intégrée, l'index de recherche Lucene, le cache de miniatures, la file d'attente des tâches et les journaux résident tous dans ce répertoire unique.
- **Dimensionnement optionnel du tas JVM** — `jvm_heap_max` (vide par défaut), lorsqu'il est défini, injecte `JAVA_TOOL_OPTIONS = "-Xmx<value>"` ; son respect par la JVM Eclipse Temurin de l'image est confirmé par des tests de conteneur locaux (`Picked up
  JAVA_TOOL_OPTIONS`).
- **Aucun paramètre de télémétrie, de file d'attente ou de mode d'exécution** — il n'y a rien de plus à configurer au démarrage ; l'administrateur ajoute les bibliothèques dans l'interface web.

Montage spécifique à la plateforme de `/config` :

- **Cloud Run** monte le partage Filestore (NFS) sur `/config` (`Komga_CloudRun` par défaut `enable_nfs = true`, `nfs_mount_path = "/config"`) et définit `enable_gcs_storage_volume = false`. Bien que `/config` soit sur NFS, ce module définit `KOMGA_DATABASE_CHECKLOCALFILESYSTEM` et `KOMGA_TASKSDB_CHECKLOCALFILESYSTEM` sur `false` : les vérifications de démarrage de Komga rejetteront tout système de fichiers réseau par type, bien que NFS fournisse le verrouillage dont SQLite a besoin. Le seau `storage` est monté sur `/config` via GCS FUSE uniquement si NFS ne l'est pas.
- **GKE** avec `stateful_pvc_enabled = true` (par défaut) monte un PVC de type bloc sur `/config` et définit `enable_gcs_storage_volume = false` pour éviter un double montage au même chemin (l'absence de véritable verrouillage de fichiers de gcsfuse corromprait également les fichiers WAL SQLite de Komga).

Notez que ce module ne persiste que le répertoire d'**état** de Komga. Le contenu réel de la bibliothèque (bandes dessinées, mangas) doit être fourni par des volumes montés — un `gcs_volumes` supplémentaire ou un montage NFS — que vous enregistrez ensuite en tant que bibliothèques dans l'interface de Komga.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité émettent toutes deux un **HTTP GET `/actuator/health`**, l'endpoint public et non authentifié de Spring Boot Actuator de Komga qui renvoie `200 {"status":"UP"}` une fois que le serveur est opérationnel — ce qui a été confirmé par des tests de conteneur locaux. **N'utilisez pas** `/api/v1/actuator/health` — le préfixe d'API versionné est protégé par authentification et renvoie `401 Unauthorized` même lorsque l'application est saine.

- **Sonde de démarrage** — `initial_delay = 15s`, `timeout = 5s`, `period = 10s`, `failure_threshold = 55`.
- **Sonde de vivacité** — `initial_delay = 30s`, `timeout = 5s`, `period = 30s`, `failure_threshold = 3`.

---

## 7. Stockage objet {#7-object-storage}

Un unique seau **Cloud Storage** est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail :

- **`name_suffix = "storage"`**, classe de stockage **STANDARD**, `force_destroy = true`, versioning désactivé, avec `public_access_prevention = "enforced"`.
- Le seau `location` est laissé vide afin que le socle le résolve via la région de déploiement découverte automatiquement (évitant un remplacement forcé du seau à emplacement immuable lors d'un nouvel apply inter-région).
- Il prend en charge `/config` via GCS FUSE uniquement lorsque ni NFS (par défaut sur Cloud Run) ni un PVC de type bloc (par défaut sur GKE) n'y est monté.

Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

**Remarque sur le type de stockage.** L'élément `/config` de Komga contient une base de données SQLite en mode WAL, qui nécessite un véritable verrouillage de fichiers pour rester cohérente — gcsfuse ne fournit pas cela. Sur GKE, le PVC de type bloc (`stateful_pvc_enabled = true`) le fournit ; sur Cloud Run, le partage NFS le fait. Sur GCS FUSE, les bases de données ne sont pas persistées, n'exécutez donc pas `/config` dessus.

---

Pour la configuration spécifique à Komga et destinée à l'utilisateur (variables par groupe, sorties et méthodes d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Komga_GKE](Komga_GKE.md)** et **[Komga_CloudRun](Komga_CloudRun.md)**.

## Guides associés {#related-guides}

- [Komga sur Google Cloud Run](Komga_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Komga sur GKE Autopilot](Komga_GKE.md) — cette configuration déployée sur GKE.
