---
title: "Kestra Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Kestra — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Kestra_Common.md @ 2ea88681 sha256:59bfb998452a -->

# Kestra Common — Configuration d'application partagée {#kestra-common--shared-application-configuration}

`Kestra_Common` est la **couche application partagée** pour Kestra. Elle n'est pas déployée seule ;
elle fournit plutôt la configuration spécifique à Kestra sur laquelle [Kestra_GKE](Kestra_GKE.md)
et [Kestra_CloudRun](Kestra_CloudRun.md) s'appuient, afin que les deux variantes de plateforme se comportent
de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais cette couche directement — elle n'a pas
d'entrées d'UI de déploiement propres — mais comprendre ce qu'elle fournit explique les valeurs par défaut
que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Kestra, consultez les guides de plateforme
([Kestra_GKE](Kestra_GKE.md), [Kestra_CloudRun](Kestra_CloudRun.md)) et les guides du socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Kestra_Common | Où cela apparaît |
|---|---|---|
| Identifiant administrateur | Génère le mot de passe administrateur Kestra et le stocke dans **Secret Manager** | Récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Construit une image personnalisée enveloppant `kestra/kestra` — ajoute `socat` et un point d'entrée (entrypoint) personnalisé | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement qui crée la base de données, l'utilisateur, le schéma et les privilèges | Sortie `initialization_jobs` |
| Stockage d'objets | Déclare le compartiment d'artefacts **Cloud Storage** | Sortie `storage_buckets` |
| Paramètres de base | Définit l'environnement Kestra : file d'attente/référentiel PostgreSQL, stockage GCS, authentification de base, base Flyway, port du serveur Micronaut | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la configuration par défaut des sondes de démarrage/vivacité (HTTP `/health`, fenêtre de démarrage généreuse) | §Observability dans les guides de plateforme |

---

## 2. Identifiant administrateur dans Secret Manager {#2-admin-credential-in-secret-manager}

Le mot de passe de l'administrateur Kestra est généré automatiquement (24 caractères, pas de caractères spéciaux)
et stocké en tant que secret Secret Manager — il n'est jamais défini en texte clair. Récupérez-le
après le déploiement :

```bash
# List secrets and find the admin password:
gcloud secrets list --project "$PROJECT" --filter="name~admin-password"
gcloud secrets versions access latest --secret=secret-<resource_prefix>-kestra-admin-password --project "$PROJECT"
```

Le nom de connexion est l'adresse dans `admin_email` (par défaut `admin@techequity.cloud`). Connectez-vous à l'interface
Kestra avec celui-ci et le mot de passe récupéré.

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret
est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`). Consultez
[App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Kestra nécessite **PostgreSQL 15** à la fois pour sa file d'attente de tâches interne (`KESTRA_QUEUE_TYPE=postgres`)
et son référentiel de flux (`KESTRA_REPOSITORY_TYPE=postgres`). MySQL n'est pas pris en charge.

Lors du premier déploiement, un job unique `db-init` s'exécute en utilisant `postgres:15-alpine` et
de manière idempotente :

1. Attend que PostgreSQL soit prêt via `pg_isready`.
2. Crée l'utilisateur de base de données Kestra avec le mot de passe généré (ou met à jour le mot de passe si l'utilisateur
   existe déjà).
3. Crée la base de données Kestra avec le propriétaire correct (ou le réattribue si elle existe).
4. S'accorde tous les privilèges requis sur la base de données et le schéma public.
5. Crée à nouveau le schéma public, **uniquement lorsque la base de données ne contient aucune table** : Cloud SQL y place des objets
   d'extensions, et la première migration nécessite un vide de schéma. Une base de données avec des tables n'est jamais modifiée ;
   si le job ne peut pas le déterminer, il s'arrête.
6. Signale au Cloud SQL Auth Proxy de s'arrêter via le point de terminaison `quitquitquit`.

Kestra lui-même exécute les migrations de schéma Flyway à chaque démarrage (`FLYWAY_DATASOURCES_POSTGRES_BASELINE_ON_MIGRATE=true`),
de sorte que la mise à niveau de `application_version` applique automatiquement les modifications de schéma.

Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

---

## 4. Paramètres de base de l'application {#4-core-application-settings}

`Kestra_Common` établit l'environnement de base de Kestra afin que l'application démarre
correctement au premier lancement :

- **Backends PostgreSQL** — `KESTRA_QUEUE_TYPE=postgres` et `KESTRA_REPOSITORY_TYPE=postgres`
  sont toujours définis. Ceux-ci ne peuvent pas être modifiés sans provisionner un backend différent.
- **Stockage d'artefacts GCS** — `KESTRA_STORAGE_TYPE=gcs` et `KESTRA_STORAGE_GCS_BUCKET` sont
  définis sur le compartiment provisionné automatiquement. Toutes les entrées, sorties et objets de stockage interne
  d'exécution de flux y sont écrits.
- **Authentification de base** — toujours activée, via `KESTRA_CONFIGURATION` : le nom de `admin_email`,
  le mot de passe de Secret Manager. Kestra écrit les deux par-dessus ses propres valeurs enregistrées à chaque démarrage.
- **Serveur Micronaut** — `MICRONAUT_SERVER_PORT=8080` et `ENDPOINTS_ALL_PORT=8080` garantissent
  que le serveur HTTP et les points de terminaison de santé de Kestra sont tous deux accessibles sur le port 8080 pour les sondes de santé
  de la plateforme.
- **Base Flyway** — `FLYWAY_DATASOURCES_POSTGRES_BASELINE_ON_MIGRATE=true` et
  `FLYWAY_DATASOURCES_POSTGRES_BASELINE_VERSION=0` préviennent les échecs de migration sur les instances
  Cloud SQL dont le schéma public contient déjà des objets d'extension.

Ajustements spécifiques à la plateforme gérés au niveau du wrapper :

- **Cloud Run** utilise `entrypoint.sh` pour faire le pont entre la socket Unix Cloud SQL et TCP
  `127.0.0.1:5432` à l'aide de `socat` avant d'assembler l'URL de connexion JDBC et de lancer
  `kestra server standalone`. Cela est nécessaire car Java JDBC ne peut pas se connecter nativement via des sockets
  Unix.
- **GKE** utilise le sidecar Cloud SQL Auth Proxy, qui écoute déjà sur le port TCP
  `127.0.0.1:5432`. La logique de pont de sockets `entrypoint.sh` détecte un hôte TCP et ignore la
  configuration `socat`.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes de démarrage et de vivacité ciblent toutes deux le point de terminaison `GET /health` de Kestra sur le port 8080, qui
renvoie un code HTTP 200 une fois que le serveur Micronaut est entièrement initialisé. Kestra (JVM Java) a un
démarrage sensiblement plus lent que les runtimes à langage interprété — la sonde par défaut est
délibérément généreuse :

- **Sonde de démarrage (startup probe)** — HTTP `/health`, délai initial de 30s, période de 20s, seuil d'échec de 40.
  Cela laisse jusqu'à environ 14 minutes pour le démarrage initial (montée en température de la JVM, migrations Flyway,
  chargement des plugins).
- **Sonde de vivacité (liveness probe)** — HTTP `/health`, délai initial de 180s, période de 30s, seuil d'échec de 5.
  Réduit les faux positifs lors de pics d'exécution lourds normaux.

Pour Cloud Run, la sonde de démarrage au niveau de l'infrastructure (`startup_probe_config`) utilise TCP par défaut
plutôt qu'HTTP. Cela donne à la couche de routage de Cloud Run un signal simple d'ouverture de port sans
risquer de faux positif dû à une réponse HTTP lente pendant le démarrage précoce de la JVM.

---

## 6. Stockage d'objets {#6-object-storage}

Un compartiment **Cloud Storage** dédié est déclaré ici (nommé
`gcs-<application_name><resource_prefix>-storage`) et
provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Cela
fournit à Kestra un backend de stockage d'artefacts partagé et durable qui persiste entre les redémarrages et
les remplacements de conteneurs. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~kestra.*-storage"
```

Les volumes GCS Fuse peuvent éventuellement être configurés dans les modules de plateforme pour monter des compartiments supplémentaires
directement dans le système de fichiers du conteneur, permettant aux scripts de flux de lire et d'écrire le contenu du compartiment
comme s'il s'agissait de fichiers locaux.

---

Pour la configuration spécifique à Kestra et orientée utilisateur (variables par groupe, sorties et guide d'exploration
de chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[Kestra_GKE](Kestra_GKE.md)** et **[Kestra_CloudRun](Kestra_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Kestra sur Google Cloud Run](Kestra_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Kestra sur GKE Autopilot](Kestra_GKE.md) — cette configuration déployée sur GKE.
