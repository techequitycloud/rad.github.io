---
title: "Budibase Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Budibase — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Budibase_Common.md @ 2ea88681 sha256:2545a6684840 -->

# Budibase Common — Configuration partagée de l'application {#budibase-common--shared-application-configuration}

`Budibase_Common` est la **couche application partagée** pour Budibase. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Budibase sur laquelle s'appuient à la fois [Budibase_GKE](Budibase_GKE.md) et [Budibase_CloudRun](Budibase_CloudRun.md), de sorte que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'UI de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Budibase, consultez les guides de plateforme ([Budibase_GKE](Budibase_GKE.md), [Budibase_CloudRun](Budibase_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Budibase_Common | Où cela apparaît |
|---|---|---|
| Identifiants internes | Génère sept secrets stables — `INTERNAL_API_KEY`, `JWT_SECRET`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `API_ENCRYPTION_KEY`, `REDIS_PASSWORD`, et le mot de passe administrateur CouchDB — et les stocke dans **Secret Manager** | Injectés automatiquement en tant que variables d'environnement de secret de service ; récupérables via Secret Manager (voir ci-dessous) |
| Premier administrateur | Génère le mot de passe du premier administrateur (`admin_email`) et le stocke dans **Secret Manager** ; Budibase crée le compte au démarrage s'il n'y a aucun utilisateur | Sortie `admin_password_secret` |
| Image de conteneur | Construit un **wrapper fin de type pass-through** `FROM budibase/budibase` (l'image officielle tout-en-un) via Cloud Build, en épinglant le tag de base via un ARG de build spécifique à l'application `BUDIBASE_VERSION` | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **`database_type = "NONE"`** — Budibase intègre son propre **CouchDB** (ainsi que MinIO et Redis) au sein du conteneur unique ; il n'y a pas de base de données managée externe | § Comportement de l'application dans les guides de plateforme |
| Modèle d'état | Tout l'état réside dans le répertoire de données du conteneur `/data` (documents CouchDB + stockage d'objets MinIO), identifié par les secrets générés | § Persistance dans les guides de plateforme |
| Stockage d'objets | Déclare un compartiment **Cloud Storage** (suffixe `storage`) provisionné par le socle | Sortie `storage_buckets` |
| Paramètres de base | Définit l'environnement Budibase de base : mode production auto-hébergé, utilisateur administrateur CouchDB, niveau de journalisation, port `80` | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de démarrage/vivacité/disponibilité par défaut ciblant le chemin racine non authentifié `/` | § Observabilité dans les guides de plateforme |

---

## 2. Identifiants internes dans Secret Manager {#2-internal-credentials-in-secret-manager}

L'image tout-en-un de Budibase exécute CouchDB, MinIO, Redis et les processus de l'application/du worker/du proxy ensemble, et elle associe les données sur `/data` à un ensemble d'identifiants internes. `Budibase_Common` génère chacun d'eux **une seule fois**, le stocke dans Secret Manager et l'injecte dans le conteneur en cours d'exécution en tant que variable d'environnement de secret de **service**. Ces valeurs **doivent rester constantes d'un redémarrage à l'autre** — si l'une d'elles change après le premier démarrage, les données déjà écrites sur `/data` (chiffrées/associées à l'ancienne valeur) deviennent illisibles.

| Variable d'environnement de secret | Objectif |
|---|---|
| `INTERNAL_API_KEY` | Clé partagée pour les appels internes de service à service entre les applications/workers groupés |
| `JWT_SECRET` | Signe les jetons de session utilisateur ; sa rotation déconnecte tout le monde |
| `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` | Identifiants pour le magasin d'objets MinIO intégré qui héberge les actifs et pièces jointes de l'application |
| `API_ENCRYPTION_KEY` | Chiffre les secrets/identifiants de connexion stockés ; **sa rotation corrompt toutes les données chiffrées** |
| `REDIS_PASSWORD` | Mot de passe pour le serveur Redis intégré au conteneur |
| `COUCH_DB_PASSWORD` | Mot de passe administrateur pour le CouchDB intégré (associé à `COUCH_DB_USER`, valeur par défaut `admin`) |

Un huitième secret, `BB_ADMIN_USER_PASSWORD`, est le mot de passe du premier administrateur. Budibase l'utilise, ainsi que `BB_ADMIN_USER_EMAIL`, uniquement tant qu'il n'y a pas d'utilisateur. Un mot de passe modifié ultérieurement dans Budibase n'est pas réécrit.

Les ID de secret Secret Manager suivent le modèle `secret-<resource-prefix>-<app>-<name>` (par exemple `secret-<prefix>-budibase-api-encryption-key`). Récupérez-les après le déploiement :

```bash
# List the Budibase secrets for this deployment:
gcloud secrets list --project "$PROJECT" --filter="name~budibase"

# Read a specific secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Consultez [App_Common](App_Common.md) pour en savoir plus sur le secret partagé et le modèle Workload Identity.

---

## 3. Image de conteneur et build {#3-container-image-and-build}

Budibase est fourni sous forme d'image **tout-en-un** préconstruite sur Docker Hub (`budibase/budibase`) qui intègre CouchDB + MinIO + Redis + les applications/worker/proxy Budibase et sert du HTTP sur le **port 80**. `Budibase_Common` ne modifie **pas** le runtime — il construit un **wrapper fin de type pass-through** de sorte que le tag de l'image de base soit épinglé de manière déterministe :

- `image_source = "custom"` avec un `Dockerfile` d'une ligne (`FROM budibase/budibase:${BUDIBASE_VERSION}`), construit via Cloud Build (Kaniko) et mis en miroir dans Artifact Registry (`enable_image_mirroring = true`).
- Le tag de base est épinglé via l'ARG de build **`BUDIBASE_VERSION`** spécifique à l'application, et **non** via le générique `APP_VERSION`. Le socle injecte `APP_VERSION = application_version` (`"latest"` par défaut) dans `build_args` et l'emporte lors de la fusion, de sorte qu'un Dockerfile basé sur `APP_VERSION` se résoudrait toujours en `:latest`. `BUDIBASE_VERSION` est défini par le `build_args` de `Budibase_Common` et n'est jamais écrasé.
- Aucun remplacement de `ENTRYPOINT`/`CMD` — le lanceur tout-en-un amont est hérité tel quel.

L'image déployée et le dépôt Artifact Registry sont signalés dans les sorties de la plateforme (`container_image`, `container_registry`).

---

## 4. Base de données et amorçage au premier démarrage {#4-database-and-first-boot-bootstrap}

Il n'y a **pas de base de données managée externe** et **pas de job `db-init`** à exécuter. Avec `database_type = "NONE"`, Budibase auto-provisionne son CouchDB et son MinIO intégrés au premier démarrage à l'intérieur du conteneur. `Budibase_Common` ne prend en compte que les valeurs `initialization_jobs` **fournies par l'utilisateur** ; par défaut, la liste est vide.

Environnement de base défini par cette couche :

- `BUDIBASE_ENVIRONMENT = "PRODUCTION"` et `SELF_HOSTED = "1"` — mode production auto-hébergé avec tous les services colocalisés.
- `COUCH_DB_USER = "admin"` (le mot de passe associé est injecté comme secret `COUCH_DB_PASSWORD`).
- `LOG_LEVEL = "info"`.
- `BB_ADMIN_USER_EMAIL` — l'e-mail de connexion du premier administrateur (`admin_email`).

L'état résidant sur `/data`, ce répertoire doit reposer sur un **stockage persistant**, sous peine de voir chaque redémarrage effacer l'instance — la variante GKE monte un PVC de bloc sur `/data`, tandis que Cloud Run ne dispose d'aucun disque local durable (consultez les guides de plateforme).

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Le proxy nginx intégré de Budibase sert une page `200` non authentifiée sur le chemin racine `/` une fois que les services intégrés sont opérationnels. Les trois sondes ciblent `/` :

- **Sonde de démarrage (Startup probe)** — HTTP `/`, délai initial de 60 secondes, période de 15 secondes, fenêtre de 40 essais (une fenêtre généreuse car le conteneur doit démarrer CouchDB, MinIO, Redis et la couche application avant de répondre).
- **Sonde de vivacité (Liveness probe)** — HTTP `/`, délai initial de 60 secondes, période de 30 secondes.
- **Sonde de disponibilité (readiness)** — HTTP `/`, délai initial de 30 secondes, période de 10 secondes.

---

## 6. Stockage d'objets {#6-object-storage}

Un seul compartiment **Cloud Storage** (suffixe de nom `storage`, classe `STANDARD`, `public_access_prevention = enforced`) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Le propre magasin d'actifs/pièces jointes de Budibase est le **MinIO** intégré sur `/data` ; le compartiment GCS est disponible pour l'intégration du stockage au niveau du socle. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Budibase et destinée à l'utilisateur (variables par groupe, sorties et méthodes d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Budibase_GKE](Budibase_GKE.md)** et **[Budibase_CloudRun](Budibase_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Budibase sur Google Cloud Run](Budibase_CloudRun.md) — non proposé pour les nouveaux sites ; comment migrer un site existant vers GKE.
- [Budibase sur GKE Autopilot](Budibase_GKE.md) — cette configuration déployée sur GKE.
