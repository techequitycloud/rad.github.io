---
title: "Focalboard Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Focalboard — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Focalboard_Common.md @ 2ea88681 sha256:d711d5bf52ea -->

# Focalboard Common — Configuration partagée de l'application {#focalboard-common--shared-application-configuration}

`Focalboard_Common` est la **couche application partagée** pour Focalboard. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Focalboard sur laquelle s'appuient à la fois [Focalboard_GKE](Focalboard_GKE.md) et [Focalboard_CloudRun](Focalboard_CloudRun.md), garantissant ainsi un comportement identique entre les deux variantes de plateforme là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède pas d'entrées d'UI de déploiement propres —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Focalboard, consultez les guides de plateforme ([Focalboard_GKE](Focalboard_GKE.md), [Focalboard_CloudRun](Focalboard_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

Focalboard (`mattermost/focalboard`) est un serveur Kanban / de tableaux de projets auto-hébergé — un backend Go qui sert une interface React précompilée. Il repose sur une base de données (PostgreSQL ici) et stocke les pièces jointes des tableaux importées sur un chemin de système de fichiers local (`filespath`). Focalboard lit sa configuration depuis un `config.json` au démarrage — il n'y a **aucune surcharge par variable d'environnement** pour la connexion à la base de données — de sorte que cette couche intègre un entrypoint personnalisé qui génère `config.json` à partir des variables `DB_*` injectées par le socle à chaque démarrage. Aucun DSN secret n'est jamais intégré en dur (baked) dans l'image.

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Focalboard_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Wrapper léger `FROM mattermost/focalboard` doté d'un entrypoint personnalisé générant `config.json` ; construit via Cloud Build (Kaniko) et mis en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Secret d'application | Génère un mot de passe administrateur (`FOCALBOARD_ADMIN_PASSWORD`, 24 caractères) dans **Secret Manager** et l'injecte en tant que variable d'environnement secrète de SERVICE | Sortie `secret_ids` ; récupérable via Secret Manager (voir ci-dessous) |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** (`database_type = POSTGRES_15`) comme moteur | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, le rôle et les privilèges (de manière idempotente) | Sortie `initialization_jobs` |
| Stockage objets | Déclare un bucket **Cloud Storage** (suffixe `storage`) pour les pièces jointes des tableaux | Sortie `storage_buckets` |
| Persistance des pièces jointes | Définit `FOCALBOARD_FILESPATH = /data` et y monte le bucket de stockage via gcsfuse (Cloud Run / GKE sans PVC) ou un PVC de blocs (GKE) | §Persistence dans les guides de plateforme |
| Paramètres principaux | Génère `config.json` : `dbtype = postgres`, port `8000`, `authMode = native`, télémétrie désactivée, tableaux partagés publics activés | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes par défaut de démarrage / de vivacité (liveness) / de disponibilité (readiness) ciblant `/` | §Observability dans les guides de plateforme |

---

## 2. Secret d'application dans Secret Manager {#2-app-secret-in-secret-manager}

Un secret d'application unique est généré automatiquement et stocké dans Secret Manager :

- **`FOCALBOARD_ADMIN_PASSWORD`** — une chaîne alphanumérique aléatoire de 24 caractères (`special = false`).
  Le premier compte d'un nouveau site est créé avant que le site ne soit public.

Récupérez le secret après le déploiement :

```bash
# List the secret for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~focalboard-admin-password"

# Read the secret value:
gcloud secrets versions access latest \
  --secret="secret-<resource_prefix>-focalboard-admin-password" --project "$PROJECT"
```

**Le mot de passe de la base de données n'est PAS le `database_password_secret` à l'échelle de la flotte.** Le mot de passe de base partagé standard du socle utilisait autrefois le jeu de caractères `override_special = "_%@"`, qui peut contenir un caractère littéral `%` faisant planter le pilote Go postgres de Focalboard : sa validation de DSN basée sur `url.Parse` et son connecteur `lib/pq` réel ne sont pas d'accord sur le fait que `%` est décodé en pourcentage, de sorte qu'aucun encodage unique de ce mot de passe ne satisfait les deux. Depuis le 13/08/2026, les générateurs partagés utilisent `override_special = "_@"`, de sorte que le mot de passe de la flotte ne contient plus `%`. `Focalboard_Common` conserve néanmoins son **second mot de passe dédié, strictement alphanumérique**, par défense en profondeur — `secret-<resource_prefix>-focalboard-safe-db-password` — et surcharge le `DB_PASSWORD` du SERVICE principal avec celui-ci via la sortie `secret_ids` ; le job `db-init` reçoit le même secret sous sa propre variable d'environnement, `FOCALBOARD_SAFE_DB_PASSWORD`, et l'utilise (et non `DB_PASSWORD`) pour définir le mot de passe réel du rôle Postgres. La sortie `database_password_secret` de la plateforme signale toujours le nom du secret de la flotte, mais ce secret ne s'authentifie **pas** auprès du rôle Postgres de Focalboard — récupérez plutôt `secret-<resource_prefix>-focalboard-safe-db-password` lorsque les véritables identifiants de base de données sont nécessaires. Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity. (Correctif vérifié, testé en production le 14/07/2026.)

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Focalboard utilise **PostgreSQL 15** ; le moteur est figé (`database_type = POSTGRES_15`).
Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant `postgres:15-alpine` et effectue de manière idempotente les actions suivantes :

1. Résout l'hôte Cloud SQL — un répertoire de socket Unix sur Cloud Run ou `127.0.0.1` (sidecar Auth Proxy) sur GKE, avec un repli sur l'IP privée (`DB_IP`) si nécessaire,
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour) le rôle applicatif avec `LOGIN CREATEDB` et le mot de passe provenant de `FOCALBOARD_SAFE_DB_PASSWORD` — un secret dédié, strictement alphanumérique (`secret-<resource_prefix>-focalboard-safe-db-password`) distinct du `DB_PASSWORD`/`database_password_secret` standard à l'échelle de la flotte ; voir la [section 2](#2-app-secret-in-secret-manager) pour en comprendre la raison,
4. Crée la base de données applicative si elle n'existe pas (possédée par `postgres`, étant donné que l'élément `postgres` de Cloud SQL ne peut pas faire `SET ROLE` vers le rôle applicatif),
5. Accorde tous les privilèges sur la base de données et le schéma `public`, et réassigne le propriétaire du schéma `public` au rôle applicatif afin que Focalboard puisse exécuter ses migrations,
6. Signale au sidecar Cloud SQL Auth Proxy de s'arrêter (`--quitquitquit`) pour que le pod du job GKE puisse se terminer.

**Aucune extension Postgres n'est installée** (`enable_postgres_extensions = false`) — Focalboard n'en a pas besoin. Focalboard applique ses **propres migrations de schéma à chaque démarrage** en tant qu'utilisateur applicatif, de sorte que la mise à niveau de la version ne nécessite aucune étape de migration séparée. Le job peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

L'image personnalisée est un wrapper léger `FROM mattermost/focalboard:<version>`, construit via Cloud Build (Kaniko) et mis en miroir dans Artifact Registry (`enable_image_mirroring = true`, `image_source = "custom"`). Le Dockerfile :

- Copie `entrypoint.sh` vers `/usr/local/bin/cloud-entrypoint.sh` et le définit comme `ENTRYPOINT`, avec le binaire du serveur Focalboard comme `CMD` (`/opt/focalboard/bin/focalboard-server`),
- Pré-crée `/data` (`chmod 0777`) en tant que répertoire de pièces jointes persistant afin qu'un nouveau montage soit accessible en écriture par le serveur,
- Expose le port **8000**.

Le tag de l'image de base est épinglé via un **ARG de build spécifique à l'application** `FOCALBOARD_VERSION` (valeur par défaut `7.11.4`), et délibérément *pas* l'ARG générique `APP_VERSION` que le socle injecte — le socle définit `APP_VERSION = application_version` (qui peut être `latest`, or `mattermost/focalboard:latest` n'est pas un tag publié). Lorsque `application_version = "latest"`, le build le mappe vers l'élément épinglé `7.11.4`.

L'entrypoint (`cloud-entrypoint.sh`, POSIX `sh`) s'exécute avant le démarrage du serveur et :

- **Construit le DSN PostgreSQL à partir des variables `DB_*` du socle** dans une chaîne de mots-clés lib/pq (`user=… password=… dbname=… host=… sslmode=…`), qui accepte un hôte sous forme de chemin de socket tel quel. Il se ramifie selon l'hôte *résolu* : un hôte de boucle locale (loopback) (`127.0.0.1`/`localhost`, l'Auth Proxy GKE) utilise `sslmode=disable` ; une véritable IP privée (Cloud Run sur VPC) utilise `sslmode=require`. Sur Cloud Run, il préfère `DB_IP` au répertoire de sockets car ce dernier ne se matérialise pas toujours.
- **Génère `/opt/focalboard/config.json`** avec `dbtype = postgres`, `port = 8000`, `filesdriver = local`, `filespath = $FOCALBOARD_FILESPATH` (par défaut `/data`), `authMode = native`, `enablePublicSharedBoards = true`, `enableLocalMode = false`, `telemetry = false` et `serverRoot` dérivés de `CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL` lorsqu'ils sont présents.
- **Exécute le serveur Focalboard** en tant que PID 1, lequel exécute ses migrations de schéma par rapport au DSN et sert l'UI Web ainsi que l'API sur le port 8000.

---

## 5. Persistance des pièces jointes et stockage objets {#5-attachment-persistence-and-object-storage}

Focalboard stocke les pièces jointes des tableaux importées sur un chemin de système de fichiers local (`filespath`), fixé ici à `/data` via `FOCALBOARD_FILESPATH`. Ce chemin bénéficie d'un support sous-jacent différent selon la plateforme :

- **Cloud Run (et GKE sans PVC de blocs)** — un bucket **Cloud Storage** (déclaré ici avec le suffixe `storage`) est monté sur `/data` via gcsfuse (`enable_gcs_storage_volume = true`), de sorte que les pièces jointes persistent lors des redémarrages d'instances.
- **GKE avec `stateful_pvc_enabled = true`** (la valeur par défaut de GKE) — un véritable **PVC de blocs** possède `/data` à la place, et l'appelant définit `enable_gcs_storage_volume = false` afin que le volume gcsfuse soit ignoré. Cela évite un double montage sur le même chemin ; gcsfuse corromprait les fichiers d'index/média écrits par Focalboard.

Listez le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut de démarrage, de vivacité (liveness) et de disponibilité (readiness) ciblent le chemin racine `/` — l'UI Web de Focalboard, qui renvoie 200 une fois que le serveur a lié son port et achevé les migrations du premier démarrage. La sonde de démarrage (startup) accorde une large marge (délai initial de 60 secondes, période de 15 secondes, 30 échecs) pour s'adapter aux migrations de schéma qui s'exécutent au premier démarrage sur une instance Cloud SQL fraîchement provisionnée.

---

Pour la configuration spécifique à Focalboard orientée utilisateur (variables par groupe, sorties, et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Focalboard_GKE](Focalboard_GKE.md)** et **[Focalboard_CloudRun](Focalboard_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Focalboard sur Google Cloud Run](Focalboard_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Focalboard sur GKE Autopilot](Focalboard_GKE.md) — cette configuration déployée sur GKE.
