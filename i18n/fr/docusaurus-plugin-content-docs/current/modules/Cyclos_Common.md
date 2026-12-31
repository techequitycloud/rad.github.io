---
title: "Cyclos Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Cyclos — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Cyclos_Common.md @ 2ea88681 sha256:3fe4eda56602 -->

# Cyclos Common — Configuration partagée de l'application {#cyclos-common--shared-application-configuration}

`Cyclos_Common` est la **couche application partagée** pour Cyclos. Elle n'est pas déployée seule ; à la place, elle fournit la configuration spécifique à Cyclos sur laquelle s'appuient à la fois [Cyclos_GKE](Cyclos_GKE.md) et [Cyclos_CloudRun](Cyclos_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune entrée d'interface de déploiement propre — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Cyclos, consultez les guides de plateforme ([Cyclos_GKE](Cyclos_GKE.md), [Cyclos_CloudRun](Cyclos_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Cyclos_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Définit le build Cloud Build d'une image légère basée sur l'image officielle `cyclos/cyclos` | Sortie `container_image` du déploiement de la plateforme |
| Mot de passe d'installation | Génère un mot de passe et le stocke dans **Secret Manager** ; le navigateur le demande tant que Cyclos n'est pas configuré | Sortie `setup_password_secret` |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | § Database dans les guides de plateforme |
| Extensions PostgreSQL | Déclare les six extensions requises installées par `db-init` | Sortie `initialization_jobs` |
| Bootstrap de la base de données | Définit le job `db-init` du premier apply qui crée l'utilisateur, la base de données et installe les extensions | Sortie `initialization_jobs` |
| Stockage de fichiers GCS | Définit `cyclos.storedFileContentManager = gcs` et dérive le nom du bucket à partir du préfixe de la ressource | Sortie `storage_buckets` ; variables d'environnement injectées automatiquement |
| Environnement principal | Injecte `DB_HOST`, `DB_PORT`, `CYCLOS_HOME` et le nom du bucket GCS | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la configuration par défaut de la sonde de démarrage/vivacité (HTTP `/api` avec des timeouts JVM étendus) | § Observability dans les guides de plateforme |

---

## 2. Moteur de base de données et bootstrap {#2-database-engine-and-bootstrap}

Cyclos requiert **PostgreSQL 15** ; le moteur est figé et MySQL n'est pas pris en charge.
Lors du premier déploiement, un job `db-init` unique se connecte à Cloud SQL en utilisant le superutilisateur `postgres` et effectue de manière idempotente les actions suivantes :

1. Crée l'utilisateur de base de données Cyclos (`cyclos`) avec le mot de passe généré depuis Secret Manager.
2. Crée la base de données de l'application Cyclos si elle est absente.
3. Installe les six extensions PostgreSQL requises en tant que superutilisateur.
4. Accorde à l'utilisateur de l'application tous les privilèges sur la base de données et définit les valeurs par défaut pour les futurs objets.
5. Indique au proxy Cloud SQL (le cas échéant) de s'arrêter proprement.

Le job peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
# Inside psql — confirm extensions:
# \dx
```

Le nom de l'instance, de la base de données et de l'utilisateur figurent dans les sorties de déploiement de la plateforme.

---

## 3. Extensions PostgreSQL {#3-postgresql-extensions}

Les extensions suivantes sont installées automatiquement avant le démarrage de Cyclos :

| Extension | Objectif |
|---|---|
| `pg_trgm` | Recherche de texte basée sur les trigrammes et correspondance de similarité pour la recherche de membres et de transactions |
| `uuid-ossp` | Fonctions de génération d'UUID utilisées pour les identifiants d'entités Cyclos |
| `cube` | Type de données cube multidimensionnel — prérequis pour `earthdistance` |
| `earthdistance` | Calculs de distance géographique pour les fonctionnalités basées sur la localisation |
| `postgis` | Prise en charge complète des requêtes géospatiales |
| `unaccent` | Recherche de texte insensible aux accents Unicode |

Ces extensions doivent être créées en tant que superutilisateur PostgreSQL — le job `db-init` gère cela automatiquement. Vous n'avez pas besoin de définir `enable_postgres_extensions = true` dans le module de plateforme.

---

## 4. Stockage de fichiers GCS {#4-gcs-file-storage}

Un bucket **Cloud Storage** dédié est déclaré ici avec le suffixe `storage` ; le socle le nomme et le provisionne. Le bucket stocke tous les fichiers téléchargés, les photos de profil et les pièces jointes de transactions de Cyclos. Deux variables d'environnement sont injectées automatiquement :

- `cyclos.storedFileContentManager` → `gcs`
- `cyclos.storedFileContentManager.bucketName` → `gcs-<application_name><resource_prefix>-storage`, correspondant à la dénomination propre du socle `gcs-${service_name}-${name_suffix}`

Le NFS est désactivé pour le conteneur Cyclos — GCS est le seul backend de fichiers pris en charge pour les déploiements Cyclos conteneurisés.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name:cyclos"
```

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Cyclos_Common` établit l'environnement d'exécution de base de Cyclos :

- **Connexion à la base de données** — `DB_HOST` est défini sur `/var/run/postgresql` (chemin du socket PostgreSQL) comme base ; les modules de plateforme remplacent cette valeur par l'adresse IP ou le chemin du socket Cloud SQL réel. `DB_PORT` est défini sur `5432`.
- **Dossier d'accueil Cyclos (home)** — `CYCLOS_HOME` est défini sur `/usr/local/cyclos` à l'intérieur du conteneur.
- **Gestion des schémas** — `cyclos.db.managed = true` et `cyclos.db.skipLock = true` sont intégrés dans `cyclos.properties`, permettant la création et l'évolution automatiques du schéma au démarrage sans verrouillage distribué (requis pour les déploiements serverless/Autopilot).
- **Clustering** — par défaut à `none` (instance unique). Définissez `cyclos.clusterHandler =
  hazelcast` via `environment_variables` pour activer la découverte DNS Kubernetes `hazelcast.xml` intégrée pour les déploiements à plusieurs réplicas (multi-pod).

Ajustements spécifiques à la plateforme gérés ici :

- **Cloud Run** — `DB_HOST` est remplacé par l'adresse IP privée Cloud SQL pour une connexion TCP directe (`enable_cloudsql_volume = false` par défaut).
- **GKE** — `DB_HOST` prend par défaut l'adresse IP privée Cloud SQL via TCP direct.
- `enable_cloudsql_volume` prend par défaut la valeur `true` sur GKE et y est requis ; le conteneur secondaire (sidecar) Auth Proxy est additif et ne modifie pas la façon dont Cyclos se connecte.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent l'endpoint `/api` de Cyclos, qui ne renvoie un code HTTP 200 que lorsque l'application est entièrement initialisée et que le schéma est validé. Des timeouts généreux permettent de s'accommoder du démarrage de la JVM et de la phase de création du schéma lors du premier apply (2 à 5 minutes).

- **GKE** utilise des sondes HTTP pour le démarrage et la vivacité (liveness) — le trafic des sondes au sein du cluster atteint directement le conteneur sans problème de routage.
- **Cloud Run** utilise une sonde de démarrage **TCP**. Lors d'une mise à jour progressive (rolling update), une nouvelle instance Cloud Run doit acquérir le verrou d'initialisation de la base de données de Cyclos, que l'ancienne instance détient toujours. Une sonde HTTP sur `/api` ne réussirait jamais tant que Cyclos ne serait pas entièrement initialisé, créant un interblocage (deadlock). Une sonde TCP réussit dès que Tomcat écoute (~32 secondes), ce qui permet de basculer le trafic vers la nouvelle révision, laquelle envoie un signal SIGTERM à l'ancienne instance et libère le verrou. La sonde de vivacité utilise ensuite le code HTTP `/api` pour détecter tout contexte Spring non initialisé et déclencher un redémarrage propre.

---

## 7. Image de conteneur et Dockerfile {#7-container-image-and-dockerfile}

Cloud Build crée l'image à partir de `scripts/Dockerfile`, sur la base de l'image officielle `cyclos/cyclos:<version>`. Elle ajoute une valve Tomcat qui demande le nom d'utilisateur `setup` et le mot de passe d'installation (`RAD_SETUP_PASSWORD`) jusqu'à ce que Cyclos possède son premier utilisateur. `GET /api` est toujours ouvert pour les sondes de santé. La variable de plateforme `container_image_source` sélectionne la variante :

- `official` (par défaut) — les paramètres de l'image officielle.
- `custom` — copie également `cyclos.properties` et `hazelcast.xml` dans l'image.
- `prebuilt` — déploie l'image officielle sans modification, sans le mot de passe d'installation.

Fichiers pertinents dans `scripts/` :

| Fichier | Objectif |
|---|---|
| `Dockerfile` | Enveloppe `cyclos/cyclos:<version>` ; ajoute le mot de passe d'installation ; copie `cyclos.properties` et `hazelcast.xml` avec `custom` |
| `db-init.sh` | Script de configuration PostgreSQL idempotent — crée l'utilisateur, la base de données et installe les six extensions |
| `setup-gate/` | La valve Tomcat qui demande le mot de passe d'installation |
| `cyclos.properties` | Configuration principale de Cyclos — pool de base de données, gestion des schémas, stockage de fichiers GCS, clustering, journaux (logging) |
| `hazelcast.xml` | Configuration optionnelle du cluster Hazelcast pour les déploiements Kubernetes à plusieurs réplicas |

---

Pour la configuration spécifique à Cyclos et orientée utilisateur (variables par groupe, sorties, et guide d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[Cyclos_GKE](Cyclos_GKE.md)** et **[Cyclos_CloudRun](Cyclos_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Cyclos sur Google Cloud Run](Cyclos_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Cyclos sur GKE Autopilot](Cyclos_GKE.md) — cette configuration déployée sur GKE.
