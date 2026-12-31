---
title: "Prowlarr Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Prowlarr — paramètres au niveau de l'application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Prowlarr_Common.md @ 2ea88681 sha256:7e19937807c6 -->

# Prowlarr Common — Configuration partagée de l'application {#prowlarr-common--shared-application-configuration}

`Prowlarr_Common` est la **couche d'application partagée** pour Prowlarr. Elle n'est pas déployée de manière isolée ; elle fournit plutôt la configuration spécifique à Prowlarr sur laquelle s'appuie [Prowlarr_GKE](Prowlarr_GKE.md). Les utilisateurs finaux ne configurent jamais directement cette couche (elle ne possède aucune entrée d'UI de déploiement propre), mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans le guide de la plateforme.

**Il n'y a pas d'équivalent Cloud Run à synchroniser.** La plupart des modules `*_Common` de ce catalogue existent pour garantir qu'une variante Cloud Run et une variante GKE se comportent de manière identique. Prowlarr fait exception : il est **exclusivement GKE**. L'image officielle `lscr.io/linuxserver/prowlarr` utilise s6-overlay comme processus d'initialisation, ce qui ne peut pas s'exécuter dans le bac à sable gVisor de Cloud Run (confirmé par trois déploiements de diagnostic en direct distincts : configuration par défaut, avec un volume GCS ajouté, et avec un processeur/mémoire augmentés), tous échouant de manière identique sans aucune sortie de conteneur et avec l'erreur "Application exec likely failed." Un module `Prowlarr_CloudRun` a été construit, déployé, diagnostiqué, puis supprimé du catalogue — voir [Prowlarr_GKE](Prowlarr_GKE.md) §3 pour le compte rendu complet. `Prowlarr_Common` adopte la même structure que tous les modules Common de ce catalogue utilisent uniquement par cohérence, et non parce qu'une seconde variante de plateforme existe ou est planifiée.

Pour l'infrastructure qui provisionne et exécute réellement Prowlarr, consultez le guide de la plateforme ([Prowlarr_GKE](Prowlarr_GKE.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Prowlarr_Common | Où cela apparaît |
|---|---|---|
| Authentification | Un secret généré, le premier mot de passe de l'utilisateur `admin` ; la connexion est activée au démarrage du conteneur | Sorties `secret_ids` / `secret_values` et `admin_password_secret_id` |
| Image de conteneur | L'image **officielle** `lscr.io/linuxserver/prowlarr`, déployée sans modification — pas de Dockerfile, pas de build, pas de point d'entrée personnalisé | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Aucun** — Prowlarr utilise une base de données SQLite interne et intégrée (en mode WAL) sur `/config/prowlarr.db` (`database_type = "NONE"`) | §3 ci-dessous et guide de la plateforme |
| Bootstrap de la base de données | **Aucun** — il n'y a pas de job `db-init` ; Prowlarr gère son propre schéma | n/a |
| Stockage objet | Déclare le bucket **Cloud Storage** `storage`, monté sur `/config` uniquement lorsqu'aucun PVC de type bloc n'est utilisé | Sortie `storage_buckets` |
| Paramètres principaux | Port du conteneur `9696` ; aucun environnement supplémentaire requis pour le premier démarrage | Comportement de l'application dans le guide de la plateforme |
| Contrôles de santé | Fournit les sondes de démarrage/de vivacité par défaut (TCP) | §6 ci-dessous |

---

## 2. Les secrets dans Secret Manager {#2-secrets-in-secret-manager}

Prowlarr possède **un seul secret généré** : le premier mot de passe de l'utilisateur `admin`. Il n'y a pas de clé de chiffrement ou de secret de signature JWT à créer.

Un nouveau Prowlarr n'a pas de connexion : chaque visiteur pourrait l'utiliser et choisir le mot de passe. `Prowlarr_Common` conserve donc un mot de passe généré dans Secret Manager (sortie `admin_password_secret_id`) et le transmet au conteneur en tant que `ADMIN_PASSWORD` via les sorties `secret_ids` et `secret_values`. `scripts/start.sh` s'exécute à chaque démarrage du conteneur. Si Prowlarr n'a pas de connexion, il active la connexion par formulaire avec l'utilisateur `admin` sur une adresse accessible uniquement par le conteneur, avant que le site ne soit public. Un site qui possède déjà une connexion, ou qui en définit une avec `PROWLARR__AUTH__METHOD`, est laissé intact. Si le résultat est incertain, le conteneur s'arrête avec une erreur.

```bash
gcloud secrets list --project "$PROJECT" --filter="name~prowlarr"
```

Consultez [App_Common](App_Common.md) pour connaître le modèle de secret partagé et de Workload Identity sur lequel s'appuie chaque module d'application, y compris celui-ci.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Prowlarr n'utilise **pas** de base de données externe. Tout son état — indexeurs configurés, applications *arr connectées (Sonarr, Radarr, Lidarr, Readarr) et journaux de synchronisation/d'historique — réside dans une **base de données SQLite interne et intégrée en mode WAL** sur `/config/prowlarr.db`. Par conséquent :

- `database_type = "NONE"` — aucune instance Cloud SQL, base de données ou utilisateur n'est créé.
- Il n'y a **pas de job `db-init`** — Prowlarr crée et migre son propre schéma SQLite au premier démarrage ; rien n'a besoin d'être amorcé à l'avance.
- Aucune extension PostgreSQL, aucun plugin MySQL et aucun Redis ne sont impliqués (`enable_redis` est codé en dur à `false` par `Prowlarr_GKE` via `main.tf`).

Étant donné que la base de données est un fichier situé sur le volume persistant `/config`, la durabilité dépend entièrement du backend de stockage, et non d'un service de base de données géré — voir §7. Fournissez votre propre `initialization_jobs` si vous avez besoin de tâches personnalisées de chargement de données ou de migration ; aucune n'est fournie par défaut.

---

## 4. Image de conteneur {#4-container-image}

Contrairement à plusieurs modules Common de ce catalogue qui superposent un point d'entrée personnalisé à une image de base amont, `Prowlarr_Common` déploie **l'image officielle sans modification** :

```
lscr.io/linuxserver/prowlarr:<application_version>
```

- **`image_source = "prebuilt"`, `container_build_config.enabled = false`** — il n'y a pas de Dockerfile ni d'étape de build. La commande du conteneur est `scripts/start.sh` : elle configure la connexion (§2), puis exécute le `/init` de l'image elle-même.
- **`enable_image_mirroring = true`** par défaut s'applique toujours — l'image officielle est mise en miroir dans le propre Artifact Registry du projet pour éviter les limites de taux de Docker Hub, même si rien n'est modifié dans l'image.
- **Pas d'ARG de build pour le verrouillage de version spécifique à l'app.** Plusieurs modules Common personnalisés de ce catalogue lisent un ARG de build `*_VERSION` spécifique à l'application au lieu du `APP_VERSION` générique (que le socle forcerait à `latest`) — toute cette classe de problèmes ne s'applique pas ici, car il n'y a pas de build. `application_version` est utilisé directement comme tag d'image déployé ; `latest` est remplacé par la `3.2.1.5871-ls174` de version testée.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Prowlarr_Common` établit la configuration minimale dont Prowlarr a besoin pour démarrer et servir son UI/API :

- **Port du conteneur `9696`** — Le port HTTP par défaut de Prowlarr, correspondant au `container_port` du module.
- **`/config`** — Prowlarr conserve sa base de données SQLite intégrée et tout le reste de l'état de l'application sous `/config` par défaut (chemin de données persistantes standard de l'image LinuxServer.io). Aucune variable d'environnement dédiée n'est requise — c'est la valeur par défaut de l'image elle-même.
- **Aucun paramètre de télémétrie, de file d'attente ou de mode d'exécution** — il n'y a rien de plus à configurer au démarrage ; le seul secret injecté est `ADMIN_PASSWORD` (§2).

Montage de `/config` :

- **GKE** avec le `stateful_pvc_enabled = true` (par défaut) monte un véritable PVC de type bloc sur `/config` et définit `enable_gcs_storage_volume = false` pour éviter un double montage sur le même chemin — c'est la disposition recommandée, car SQLite en mode WAL nécessite un véritable verrouillage de fichier POSIX qu'un périphérique de bloc fournit et que GCS FUSE ne gère pas de manière fiable.
- Sans le PVC, le bucket GCS `storage` est monté à la place sur `/config` via GCS FUSE.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité vérifient toutes deux le **port (TCP)**. `/ping` répond `200 {"status":"OK"}` sur un nouveau site, mais si "URL Base" ou "Allowed Hosts" sont définis dans Prowlarr, il redirige ou refuse, et le conteneur serait redémarré.

Il s'agit d'une correction réelle par rapport à la source du clone d'origine de ce module, qui pointait les deux sondes vers `/api/health` (un chemin qui n'existe pas sur Prowlarr et qui aurait échoué à chaque sonde). Cette ancienne valeur `/api/health` persiste encore dans les variables séparées au niveau du module `startup_probe_config` / `health_check_config` / `uptime_check_config` exposées par `Prowlarr_GKE` — mais pour les sondes de démarrage et de vivacité réelles du Pod, elle est inoffensive : `App_GKE` privilégie toujours le `startup_probe`/`liveness_probe` spécifique à l'application fourni ici (via la sortie `config` de `Prowlarr_Common`) par rapport aux variables de niveau supérieur `startup_probe_config`/`health_check_config`, de sorte que la valeur par défaut obsolète dans ces deux éléments n'atteint jamais le Pod en cours d'exécution. La seule exception est `uptime_check_config`, qui **est** appliquée telle quelle si un opérateur active le test de disponibilité Cloud Monitoring optionnel — voir [Prowlarr_GKE](Prowlarr_GKE.md) §6.

- **Sonde de démarrage (startup)** — `initial_delay = 15s`, `timeout = 5s`, `period = 10s`, `failure_threshold = 40`.
- **Sonde de vivacité (liveness)** — `initial_delay = 30s`, `timeout = 5s`, `period = 30s`, `failure_threshold = 3`.

---

## 7. Stockage objet {#7-object-storage}

Un unique bucket **Cloud Storage** est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail :

- **`name_suffix = "storage"`**, classe de stockage **STANDARD**, avec `public_access_prevention = "enforced"`.
- Monté uniquement sur `/config` lorsque `stateful_pvc_enabled = false` — ce n'est pas la configuration recommandée pour Prowlarr. Avec le PVC de bloc par défaut en place, ce bucket est provisionné mais inutilisé comme point de montage.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~prowlarr"
```

**Pourquoi le type de stockage importe ici.** La base de données SQLite intégrée en mode WAL de Prowlarr nécessite un système de fichiers doté d'un véritable verrouillage de fichier POSIX. Le PVC de bloc GKE (`stateful_pvc_enabled = true`, par défaut) est la solution idéale — E/S aléatoires à faible latence avec un véritable verrouillage de fichier sur le fichier SQLite. GCS FUSE ne prend pas en charge ce modèle de verrouillage de manière fiable, et ce catalogue a un historique documenté de corruption d'autres applications SQLite en mode WAL par GCS FUSE (voir UptimeKuma) — c'est exactement la raison pour laquelle Prowlarr utilise par défaut le PVC plutôt que le montage de bucket que la plupart des modules Common de ce catalogue privilégient par défaut.

---

Pour la configuration spécifique à Prowlarr destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez le guide de la plateforme : **[Prowlarr_GKE](Prowlarr_GKE.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Prowlarr sur GKE Autopilot](Prowlarr_GKE.md) — cette configuration déployée sur GKE.
