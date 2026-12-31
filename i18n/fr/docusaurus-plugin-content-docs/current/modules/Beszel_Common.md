---
title: "Beszel Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Beszel — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Beszel_Common.md @ 2ea88681 sha256:58a0a28fcc71 -->

# Beszel Common — Configuration d'application partagée {#beszel-common--shared-application-configuration}

`Beszel_Common` est la **couche application partagée** pour Beszel. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Beszel sur laquelle s'appuient à la fois [Beszel_GKE](Beszel_GKE.md) et [Beszel_CloudRun](Beszel_CloudRun.md), de sorte que les deux variantes de plateforme se comportent de manière identique là où cela importe. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède pas ses propres entrées d'interface de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Beszel, consultez les guides de plateforme ([Beszel_GKE](Beszel_GKE.md), [Beszel_CloudRun](Beszel_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

Beszel est un hub de surveillance de serveurs léger et open source (construit sur PocketBase — Go avec une base de données SQLite intégrée). Son hub dessert une interface Web et une API REST sur un seul port ; les agents installés sur les machines surveillées lui rapportent les statistiques de processeur, de mémoire, de disque, de réseau et de conteneur Docker, et il stocke les données historiques et déclenche des alertes configurables.

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Beszel_Common | Où cela apparaît |
|---|---|---|
| Premier administrateur | Génère un mot de passe dans **Secret Manager** et crée l'administrateur (`admin_email`) avant qu'un nouveau site ne soit accessible | Sortie `admin_password_secret` du déploiement de la plateforme |
| Image de conteneur | Copie le programme du hub à partir de l'image officielle `henrygd/beszel:${BESZEL_VERSION}` sur une base Alpine et ajoute un point d'entrée ; construit via Cloud Build (Kaniko) et mis en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Aucun** (`database_type = "NONE"`). Beszel intègre sa propre base de données PocketBase/SQLite sous `/beszel_data` ; aucune instance Cloud SQL n'est provisionnée | §Comportement de l'application dans les guides de plateforme |
| Amorçage de la base de données | **Pas de job d'initialisation.** Beszel crée et migre son propre schéma SQLite au premier démarrage | Sortie `initialization_jobs` (vide) |
| Stockage d'objets | Déclare un bucket de données **Cloud Storage** (suffixe `storage`), monté en FUSE sur `/beszel_data` sur Cloud Run pour la persistance | Sortie `storage_buckets` |
| Modèle de persistance | Cloud Run : bucket GCS FUSE sur `/beszel_data` ; GKE : PVC de type bloc (StatefulSet) sur `/beszel_data` | §Persistance dans les guides de plateforme |
| Paramètres de base | Fixe `container_port = 8090` et un profil à instance unique (`min = max = 1`) — un seul rédacteur SQLite, pas de passage à l'échelle horizontal | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `/api/health` (200, non authentifié) | §Observabilité dans les guides de plateforme |

---

## 2. Secrets — le mot de passe du premier administrateur {#2-secrets--the-first-administrators-password}

`Beszel_Common` génère un secret, `secret-<prefix>-<app>-admin-password`, et le transmet au conteneur en tant que `RAD_ADMIN_PASSWORD` ; `RAD_ADMIN_EMAIL` contient `admin_email`. Le point d'entrée utilise les deux uniquement tant que le site n'a aucun utilisateur (voir la [Section 3](#3-container-image-and-build)). Ses sorties `secret_ids` et `secret_values` transportent le secret vers le socle.

Il n'y a pas d'autre secret d'application, ni de secret de mot de passe de base de données, puisque Beszel n'a pas de base de données Cloud SQL :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~beszel"
```

Consultez [App_Common](App_Common.md) pour le modèle de Workload Identity partagé.

---

## 3. Image de conteneur et build {#3-container-image-and-build}

L'image personnalisée récupère le programme du hub à partir de l'image en amont et le place sur une petite base disposant d'un shell, dont le point d'entrée a besoin :

```dockerfile
ARG BESZEL_VERSION=0.21.2
FROM henrygd/beszel:${BESZEL_VERSION} AS beszel
FROM alpine:3.22
RUN apk add --no-cache ca-certificates curl tzdata
COPY --from=beszel /beszel /beszel
# ... copies admin-first.sh and entrypoint.sh
ENTRYPOINT ["/usr/local/bin/cloud-entrypoint.sh"]
CMD ["/beszel", "serve", "--http=0.0.0.0:8090"]
```

- **ARG de version spécifique à l'application.** Le Dockerfile lit `BESZEL_VERSION`, et **non** le `APP_VERSION` générique injecté par le socle (qu'il force à `latest`). Lorsque `application_version = "latest"`, `Beszel_Common` épingle `BESZEL_VERSION = "0.21.2"` (la propre valeur par défaut judicieuse du Dockerfile) afin que le tag de l'image de base corresponde toujours à une version publiée réelle ; toute version explicite est transmise directement.
- **Point d'entrée.** Sur un site sans utilisateur, il démarre Beszel sur `127.0.0.1` uniquement, crée l'administrateur, l'arrête, puis démarre Beszel normalement. Un site qui possède déjà un utilisateur est laissé tranquille. Si la vérification ne donne pas de réponse claire, le conteneur s'arrête et redémarre.
- **Construit, pas seulement référencé.** `image_source = "custom"` avec `container_build_config.enabled = true` : le socle exécute un Cloud Build (Kaniko) qui construit le wrapper et le pousse dans Artifact Registry, puis la charge de travail s'exécute à partir de l'image mise en miroir.

Inspectez l'image déployée et le registre :

```bash
gcloud artifacts docker images list \
  us-central1-docker.pkg.dev/$PROJECT/<repo>/beszel --project "$PROJECT"
```

Le nom du dépôt Artifact Registry est indiqué dans les sorties de déploiement de la plateforme (`container_registry` / `artifact_registry_repository`).

---

## 4. Base de données — intégrée, sans amorçage {#4-database--embedded-no-bootstrap}

Beszel n'utilise **pas** Cloud SQL. `database_type = "NONE"`, `enable_cloudsql_volume
= false`, et aucun nom de base de données ni utilisateur ne sont définis. Beszel intègre une base de données SQLite gérée par PocketBase (ainsi que ses fichiers importés et de sauvegarde) sous `/beszel_data` — la valeur par défaut `DATA_DIR` de l'image.

Par conséquent, `Beszel_Common` ne définit **aucun job d'initialisation** : Beszel crée et migre son propre schéma automatiquement au premier démarrage, et le refait à chaque mise à niveau de version. Des jobs personnalisés peuvent toujours être fournis via `initialization_jobs` pour des tâches ponctuelles de chargement de données ou de migration, mais aucun n'est requis.

---

## 5. Persistance — `/beszel_data` {#5-persistence--beszel_data}

Tout l'état de Beszel (la base de données SQLite, la configuration importée et les métriques historiques) réside sous `/beszel_data`. `Beszel_Common` déclare un seul bucket de données Cloud Storage (suffixe `storage`, emplacement laissé vide afin que le socle le résolve vers la région de déploiement) et, sur Cloud Run, le monte en tant que volume **GCS FUSE** sur `/beszel_data` (`enable_gcs_storage_volume = true`).

Sur GKE, l'application s'appuie à la place sur un **PVC de type bloc** au même chemin. Lorsqu'un PVC StatefulSet est monté sur `/beszel_data` (`Beszel_GKE` avec `stateful_pvc_enabled = true`, la valeur par défaut de GKE), le module définit `enable_gcs_storage_volume = false` pour éviter un conflit de double montage à ce chemin.

Étant donné qu'un seul fichier de base de données SQLite constitue la source de vérité, Beszel est une application à **écriture unique** — `min_instance_count = max_instance_count = 1` par défaut ; ne le faites pas passer à l'échelle horizontalement (scale-out).

Listez le bucket de données avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~beszel"
```

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut ciblent **`GET /api/health`** — l'endpoint de santé public et non authentifié de Beszel, qui renvoie `200` une fois que le hub est prêt.

- **Sonde de démarrage (startup) :** HTTP `/api/health`, délai initial de 15 secondes, période de 10 secondes, 55 nouvelles tentatives — une marge généreuse pour la création du schéma au premier démarrage.
- **Sonde de vivacité (liveness) :** HTTP `/api/health`, délai initial de 30 secondes, période de 30 secondes, 3 nouvelles tentatives.

Les deux variantes peuvent remplacer ces chemins dans leur propre `variables.tf`, mais la valeur par défaut `/api/health` est le bon endpoint de vivacité non authentifié pour le hub (l'interface utilisateur et les routes de données `/api/*` nécessitent la session administrateur).

---

Pour la configuration spécifique à Beszel et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Beszel_GKE](Beszel_GKE.md)** et **[Beszel_CloudRun](Beszel_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Beszel sur Google Cloud Run](Beszel_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Beszel sur GKE Autopilot](Beszel_GKE.md) — cette configuration déployée sur GKE.
