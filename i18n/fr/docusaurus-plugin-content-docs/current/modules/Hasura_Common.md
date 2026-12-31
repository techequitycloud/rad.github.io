---
title: "Hasura Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Hasura — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Hasura_Common.md @ 2ea88681 sha256:0964163e7880 -->

# Hasura Common — Configuration d'application partagée {#hasura-common--shared-application-configuration}

`Hasura_Common` est la **couche application partagée** pour Hasura. Elle n'est pas déployée de
manière autonome ; elle fournit plutôt la configuration spécifique à Hasura sur laquelle
reposent à la fois [Hasura_GKE](Hasura_GKE.md) et [Hasura_CloudRun](Hasura_CloudRun.md), afin que
les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne
configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement —, mais comprendre
ce qu'elle fournit permet d'expliquer les valeurs par défaut visibles dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Hasura, consultez les guides de
plateforme ([Hasura_GKE](Hasura_GKE.md), [Hasura_CloudRun](Hasura_CloudRun.md)) et les guides du
socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Hasura_Common | Où cela apparaît |
|---|---|---|
| Secret cryptographique | Génère `HASURA_GRAPHQL_ADMIN_SECRET` (32 caractères) et le stocke dans **Secret Manager** | Injecté automatiquement ; récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Encapsule l'image officielle `hasura/graphql-engine` avec un point d'entrée personnalisé ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage d'objets | Aucun — Hasura est sans état (stateless) (`storage_buckets = []`) | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement Hasura de base : console activée, port du serveur, les deux URL de connexion assemblées à l'exécution | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/healthz` | §Observability dans les guides de plateforme |

---

## 2. Le secret cryptographique dans Secret Manager {#2-the-cryptographic-secret-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini
en texte clair :

- **`HASURA_GRAPHQL_ADMIN_SECRET`** — une chaîne aléatoire de 32 caractères (lettres et chiffres,
  pas de caractères spéciaux). Il accorde un accès complet aux API GraphQL et de métadonnées
  (`/v1/graphql`, `/v1/metadata`) ainsi qu'à la console web intégrée à `/console`.
  Les clients le présentent comme l'en-tête de requête `x-hasura-admin-secret`. Il est stocké sous
  l'ID de secret `secret-<resource-prefix>-hasura-admin-secret`.

Récupérez le secret après le déploiement :

```bash
# Find the admin secret for this deployment:
gcloud secrets list --project "$PROJECT" --filter="name~admin-secret"

# Read its value (this is your x-hasura-admin-secret):
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Contrairement à une clé de chiffrement, le secret admin ne touche pas aux données stockées — sa rotation est
sans risque, mais elle invalide immédiatement tout client (ou workflow d'automatisation / n8n)
envoyant encore l'ancienne valeur, veillez donc à mettre à jour ces consommateurs lors du même changement. Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est
indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez
[App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Hasura requiert **PostgreSQL 15** ; le moteur est figé et MySQL ou d'autres moteurs ne
sont pas pris en charge — le catalogue de métadonnées propre à Hasura et la source de données connectée par défaut
résident tous deux dans Postgres. Lors du premier déploiement, un job ponctuel (`db-init`) s'exécute à l'aide
de `postgres:15-alpine` et de manière idempotente :

1. Détecte le socket Unix de Cloud SQL Auth Proxy et crée un lien symbolique pour un accès via `psql`,
2. Attend que PostgreSQL soit joignable (jusqu'à 60 essais),
3. Crée (ou met à jour le mot de passe du) rôle d'application avec `LOGIN`,
4. Crée la base de données de l'application avec ce rôle comme propriétaire (si absente),
5. Accorde tous les privilèges sur la base de données au rôle,
6. Signale à Cloud SQL Auth Proxy de s'arrêter proprement (`quitquitquit`).

Au premier démarrage, Hasura installe automatiquement son propre schéma de catalogue de métadonnées dans la base de données — il n'y a pas de job de migration séparé. Le job `db-init` peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée encapsule `hasura/graphql-engine:<version>` avec un point d'entrée
shell POSIX léger (`hasura-entrypoint.sh`) qui s'exécute avant `graphql-engine serve`. Le tag de base
provient d'un ARG de build `HASURA_VERSION` spécifique à l'application (par défaut `v2.51.11` ;
`"latest"` est redirigé vers ce tag épinglé) — et délibérément **pas** le
`APP_VERSION` générique que le socle injecte et écraserait autrement.

Le point d'entrée existe parce qu'Hasura a besoin de deux chaînes de connexion et que Cloud Run
n'interpole pas `$(VAR)` dans les valeurs de variables d'environnement :

- **Assemble `HASURA_GRAPHQL_DATABASE_URL`** (la source de données connectée par défaut) et
  **`HASURA_GRAPHQL_METADATA_DATABASE_URL`** (où Hasura stocke ses propres métadonnées)
  à partir des éléments injectés par la plateforme `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`.
  Pour un déploiement à base de données unique, les deux pointent vers la même base de données.
- **Encode le mot de passe en URL** en pur shell POSIX (pourcentage d'encodage RFC 3986) — l'image de base
  Hasura n'embarque ni node, ni python, ni jq, et des caractères tels que `@ : / ? # % & +`
  corrompraient autrement le DSN.
- **Se branche sur `DB_HOST`** pour que le DSN corresponde à la façon dont la plateforme livre Postgres :
  - un **répertoire de sockets** (`/cloudsql/...`, intégration Cloud SQL native de Cloud Run)
    → format de socket libpq `postgres://user:pass@/db?host=/cloudsql/<inst>` ;
  - **`127.0.0.1`/`localhost`** (le sidecar cloud-sql-proxy de GKE, TLS déjà
    terminé) → loopback simple, pas de `sslmode` ;
  - **tout autre hôte** (TCP IP privée directe) → `?sslmode=require` (Cloud SQL rejette
    les connexions IP privée non chiffrées).
- **Définit `HASURA_GRAPHQL_ENABLE_CONSOLE = "true"`** et lie
  `HASURA_GRAPHQL_SERVER_PORT = 8080`, puis `exec graphql-engine serve` en tant que PID 1.

`HASURA_GRAPHQL_ADMIN_SECRET` est injecté par la plateforme à partir de Secret Manager et lu
directement depuis l'environnement par le moteur — aucun mappage nécessaire.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Hasura_Common` établit l'environnement Hasura de base afin que l'application démarre
correctement lors du premier lancement :

- **Console** — `HASURA_GRAPHQL_ENABLE_CONSOLE = "true"` ; la console d'administration est servie
  à `/console`, protégée par le secret admin. Définissez-la à `"false"` via
  `environment_variables` en production et gérez les métadonnées avec la CLI `hasura`.
- **Port** — `HASURA_GRAPHQL_SERVER_PORT = 8080` (le `container_port`).
- **Auth** — `HASURA_GRAPHQL_ADMIN_SECRET` protège les API GraphQL et de métadonnées ainsi que
  la console ; `/healthz` reste public pour les sondes.
- **Ressources** — `cpu_limit = "1000m"`, `memory_limit = "512Mi"` par défaut ; augmentez
  la mémoire pour une forte concurrence de requêtes ou des métadonnées volumineuses.
- **Pas de stockage** — Hasura est sans état (stateless) ; `storage_buckets` renvoie une liste vide.

Ajustements spécifiques à la plateforme traités ici :

- **Cloud Run** — le point d'entrée construit le DSN au format socket ou IP privée et active
  un fonctionnement compatible avec la mise à l'échelle à zéro (tout l'état est externe).
- **GKE** — le point d'entrée cible le sidecar Auth Proxy sur `127.0.0.1` (loopback
  simple, pas de SSL) ; le secret admin est monté par CSI dans l'espace de noms.

Des variables d'environnement en texte clair supplémentaires transmises via l'entrée
`environment_variables` de la plateforme sont fusionnées par-dessus ces valeurs par défaut (par exemple
`HASURA_GRAPHQL_DEV_MODE`, `HASURA_GRAPHQL_CORS_DOMAIN` ou
`HASURA_GRAPHQL_UNAUTHORIZED_ROLE`).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent **`/healthz`** — l'endpoint de santé public et non authentifié
d'Hasura qui renvoie `200 OK` une fois que le moteur a démarré et s'est connecté à Postgres.
Comme `/v1/graphql`, `/v1/metadata` et `/console` nécessitent tous le secret admin,
pointer une sonde vers l'un d'eux renvoie 401 et la charge de travail ne devient jamais Ready —
`/healthz` est la bonne cible.

- **Cloud Run** utilise des sondes HTTP sur `/healthz` avec un délai initial de 30 secondes et une
  fenêtre de démarrage de 30 essais (permettant l'installation du catalogue de métadonnées au premier démarrage).
- **GKE** utilise les mêmes sondes HTTP `/healthz` (démarrage `failure_threshold = 30`,
  vivacité `failure_threshold = 3`).

---

## 7. Stockage d'objets {#7-object-storage}

Hasura stocke **tout** l'état — métadonnées, schéma et données — dans PostgreSQL. Il n'y a pas
de besoin de stockage de fichiers, de sorte que `storage_buckets` est une liste vide et aucun bucket GCS n'est
provisionné. Les charges utiles des déclencheurs d'événements (event triggers) et les résultats de requêtes ne sont pas persistés dans le stockage d'objets.

---

Pour la configuration spécifique à Hasura et orientée utilisateur (variables par groupe, sorties et
façon d'explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[Hasura_GKE](Hasura_GKE.md)** et **[Hasura_CloudRun](Hasura_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Hasura sur Google Cloud Run](Hasura_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Hasura sur GKE Autopilot](Hasura_GKE.md) — cette configuration déployée sur GKE.
