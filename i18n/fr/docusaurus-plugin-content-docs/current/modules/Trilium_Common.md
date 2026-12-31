---
title: "Trilium Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Trilium — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Trilium_Common.md @ 2ea88681 sha256:c439b34735f0 -->

# Trilium Common — Configuration d'application partagée {#trilium-common--shared-application-configuration}

`Trilium_Common` est la **couche application partagée** pour Trilium Notes (le fork TriliumNext activement maintenu de l'application de prise de notes hiérarchique et auto-hébergée). Elle n'est pas déployée seule ; à la place, elle fournit la configuration spécifique à Trilium sur laquelle s'appuient à la fois [Trilium_GKE](Trilium_GKE.md) et [Trilium_CloudRun](Trilium_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune entrée d'interface de déploiement qui lui soit propre.

Pour l'infrastructure qui provisionne et exécute réellement Trilium, consultez les guides de plateforme ([Trilium_GKE](Trilium_GKE.md), [Trilium_CloudRun](Trilium_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Trilium_Common | Où cela se manifeste |
|---|---|---|
| Image de conteneur | Enveloppe `triliumnext/trilium` dans un Dockerfile léger (`ARG TRILIUM_VERSION`) afin que le socle puisse la compiler/mettre en miroir via Cloud Build | Sortie `container_image` |
| Moteur de base de données | Fixe `database_type = "NONE"` — SQLite embarqué uniquement, aucune instance Cloud SQL | Comportement de l'application dans les guides de plateforme |
| Stockage persistant | Déclare le bucket de données Cloud Storage, monté sur `/home/node/trilium-data` (GCS FUSE sur Cloud Run, ou PVC StatefulSet sur GKE) | Sortie `storage_buckets` |
| Paramètres principaux | Définit `TRILIUM_DATA_DIR` et lie l'application à `0.0.0.0:8080` | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Valeurs par défaut des sondes de démarrage / de vivacité ciblant `/api/health-check` | § Observabilité dans les guides de plateforme |
| Identifiants | Génère le mot de passe de Trilium, le conserve dans Secret Manager et le définit au premier démarrage d'un nouveau site | Sortie `admin_password_secret` |

---

## 2. Image de conteneur et build {#2-container-image-and-build}

```dockerfile
ARG TRILIUM_IMAGE=triliumnext/trilium
ARG TRILIUM_VERSION=v0.108.1
FROM ${TRILIUM_IMAGE}:${TRILIUM_VERSION}
```

Jusqu'à la version v0.95, l'image s'appelait `triliumnext/notes` ; le module utilise ce nom lorsque vous demandez une telle version.

`TRILIUM_VERSION` est un argument de build (ARG) spécifique à l'application, délibérément distinct du paramètre générique `APP_VERSION` injecté par le socle (lequel imposerait sinon `FROM triliumnext/trilium:latest` quelle que soit la version demandée).

```bash
gcloud artifacts docker images list <repo-url> --project "$PROJECT" --filter="package~trilium"
```

---

## 3. Moteur de base de données {#3-database-engine}

`database_type` est fixé à `NONE`. L'ensemble du stockage de documents de Trilium consiste en un unique fichier SQLite embarqué, `document.db`. Le script de démarrage du conteneur le crée lors du premier démarrage d'un nouveau site ; l'application effectue elle-même ses migrations.

---

## 4. Stockage persistant {#4-persistent-storage}

Un bucket de données Cloud Storage dédié est provisionné et monté sur `/home/node/trilium-data` :

- **Cloud Run :** Volume GCS FUSE avec `mount_options = uid=1000,gid=1000,file-mode=0664,dir-mode=0775` — correspondant à l'utilisateur `node` sous lequel s'exécute le conteneur de Trilium (confirmé via `docker run ... id node`).
- **GKE :** GCS FUSE par défaut, ou un PVC de bloc StatefulSet (`stateful_pvc_enabled = true`) avec `fsGroup = 1000` pour les collections de notes plus importantes nécessitant un véritable verrouillage de fichier POSIX.

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

- **Répertoire de données** — `TRILIUM_DATA_DIR=/home/node/trilium-data`.
- **Port** — `8080` par défaut.
- **Mot de passe.** Trilium lui-même ne lit aucun mot de passe depuis son environnement. Le module en génère un, le conserve dans Secret Manager et le transmet au script de démarrage du conteneur en tant que `TRILIUM_ADMIN_PASSWORD`. Lors du premier démarrage d'un nouveau site, le script crée le document et définit ce mot de passe sur l'adresse interne du conteneur, avant que le site ne soit accessible. Un site disposant déjà d'un mot de passe n'est jamais modifié. Un site dont le document ne peut pas être lu ne démarre pas, et le site ne démarre pas sans mot de passe. Modifiez le mot de passe dans Trilium sous Options → Password ; le module ne le définit plus jamais par la suite.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `/api/health-check` — confirmé actif (`curl` renvoie `200 {"status":"ok"}` sans authentification requise). Le chemin racine `/` redirige (302) vers l'écran de connexion et n'est pas utilisé pour le sondage.

---

Pour la configuration spécifique à Trilium et destinée à l'utilisateur (variables par groupe, sorties, et méthode pour explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Trilium_GKE](Trilium_GKE.md)** et **[Trilium_CloudRun](Trilium_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Trilium sur Google Cloud Run](Trilium_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Trilium sur GKE Autopilot](Trilium_GKE.md) — cette configuration déployée sur GKE.
