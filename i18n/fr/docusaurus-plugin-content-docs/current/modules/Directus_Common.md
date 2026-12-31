---
title: "Directus Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Directus — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Directus_Common.md @ 2ea88681 sha256:20eb110786cb -->

# Directus Common — Configuration d'application partagée {#directus-common--shared-application-configuration}

`Directus_Common` est la **couche application partagée** pour Directus. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Directus sur laquelle s'appuient à la fois [Directus_GKE](Directus_GKE.md) et [Directus_CloudRun](Directus_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Directus, consultez les guides de plateforme ([Directus_GKE](Directus_GKE.md), [Directus_CloudRun](Directus_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Directus_Common | Où cela apparaît |
|---|---|---|
| Secrets de chiffrement | Génère et stocke automatiquement `KEY` (chiffrement des données) et `SECRET` (signature JWT) dans **Secret Manager** | Injecté en tant que variables d'environnement `KEY` et `SECRET` dans la charge de travail |
| Identifiant administrateur | Génère le mot de passe administrateur Directus et le stocke dans **Secret Manager** | Récupération via Secret Manager (voir ci-dessous) |
| Secret Redis | Construit l'URL de connexion Redis et la stocke dans **Secret Manager** (quand Redis est activé) | Injecté en tant que variable d'environnement `REDIS` |
| Image de conteneur | Éingle la version officielle de l'image Directus et le Cloud Build qui l'étend | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme le seul moteur pris en charge et définit `DB_CLIENT = "pg"` | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job de premier déploiement qui crée la base de données, l'utilisateur, les extensions et les privilèges | Sortie `initialization_jobs` |
| Stockage objet | Définit `STORAGE_LOCATIONS = "gcs"` et `STORAGE_GCS_DRIVER = "gcs"` afin que tous les imports soient envoyés vers le bucket GCS | Nom du bucket dans la sortie `storage_buckets` |
| Indicateurs d'exécution | Injecte `BOOTSTRAP = "true"` et `AUTO_MIGRATE = "true"` afin que les migrations et le remplissage initial (seeding) s'exécutent automatiquement | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la configuration par défaut des sondes de démarrage et de vivacité ciblant `/server/ping` | § Observabilité dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Quatre secrets sont générés automatiquement et stockés dans Secret Manager — aucun n'est jamais écrit en clair :

| Secret (suffixe d'ID) | Contenu | Injecté en tant que |
|---|---|---|
| `<prefix>-key` | Chaîne alphanumérique aléatoire de 32 caractères | `KEY` — utilisé pour le chiffrement des données Directus |
| `<prefix>-secret` | Chaîne alphanumérique aléatoire de 32 caractères | `SECRET` — utilisé pour la signature JWT |
| `<prefix>-admin-password` | Mot de passe aléatoire de 16 caractères (avec caractères spéciaux) | `ADMIN_PASSWORD` — compte administrateur initial |
| `<prefix>-redis` | URL de connexion Redis complète | `REDIS` — backend de cache et de limitation de débit (quand Redis est activé) |

Récupérez l'un d'eux après le déploiement :

```bash
# List all secrets for the deployment:
gcloud secrets list --project "$PROJECT" --filter="name~<resource-prefix>"

# Retrieve the admin password:
gcloud secrets versions access latest --secret=<prefix>-admin-password --project "$PROJECT"

# Retrieve the DB password (separate foundation-managed secret — name is in the Outputs):
gcloud secrets versions access latest --secret=<database_password_secret> --project "$PROJECT"
```

**Avertissement concernant la rotation des clés et des secrets.** Faire tourner `KEY` invalide immédiatement toutes les données chiffrées stockées avec l'ancienne clé. Faire tourner `SECRET` invalide tous les JWT émis et les sessions actives. Effectuez toute rotation uniquement pendant une fenêtre de maintenance planifiée.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Directus nécessite **PostgreSQL 15** ; le moteur est figé et MySQL n'est pas pris en charge. `DB_CLIENT = "pg"` est injecté automatiquement — ne le définissez pas via `environment_variables`.

Lors du premier déploiement, un job unique `db-init` s'exécute sur Cloud SQL via le proxy d'authentification et de manière idempotente :

1. crée l'utilisateur de base de données `directus` avec le mot de passe généré,
2. crée la base de données `directus`,
3. installe l'extension `uuid-ossp` (requise pour les ID internes de Directus),
4. tente d'installer l'extension `postgis` pour la prise en charge géospatiale (non bloquant si indisponible),
5. accorde tous les privilèges à l'utilisateur de l'application.

Le job s'exécute à chaque apply (`execute_on_apply = true`) et peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Paramètres d'application principaux {#4-core-application-settings}

`Directus_Common` établit l'environnement Directus de base afin que l'application démarre correctement au premier lancement :

- **Bootstrap au premier démarrage** — `BOOTSTRAP = "true"` initialise l'utilisateur administrateur initial et les collections système Directus. L'e-mail de l'administrateur prend par défaut la valeur `admin@example.com`. **Remplacez ceci via `environment_variables = { ADMIN_EMAIL = "you@example.com" }` avant le premier déploiement.**
- **Migrations à chaque démarrage** — `AUTO_MIGRATE = "true"` fait en sorte que Directus exécute `database migrate:latest` à chaque démarrage de conteneur, de sorte que la mise à niveau de `application_version` applique automatiquement les modifications de schéma.
- **Stockage de fichiers GCS** — `STORAGE_LOCATIONS = "gcs"` et `STORAGE_GCS_DRIVER = "gcs"` sont injectés automatiquement. Le nom du bucket GCS est dérivé du préfixe de ressource du déploiement et défini dans `STORAGE_GCS_BUCKET`. Tous les imports d'assets vont dans ce bucket.
- **Connexion Redis** — lorsque Redis est activé, l'URL Redis est construite à partir de `redis_host`, `redis_port` et `redis_auth` et stockée en tant que secret `REDIS`. Lorsqu'aucun hôte explicite n'est configuré et que NFS est activé, l'IP de l'hôte NFS (résolue à l'exécution à partir de la variable d'environnement `NFS_SERVER_IP`) est substituée en tant qu'hôte Redis. Cela signifie que Redis est co-localisé sur le même nœud que le montage NFS par défaut.
- **Client de base de données** — `DB_CLIENT = "pg"` est injecté ; `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USER` et `DB_PASSWORD` sont tous fournis par la couche socle. Le `docker-entrypoint.sh` fait correspondre le `DB_NAME` du socle à `DB_DATABASE` afin que Directus reçoive le nom de variable correct.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes par défaut ciblent l'endpoint `/server/ping` de Directus (un test de vivacité léger et non authentifié qui renvoie `pong`/200 — contrairement à `/server/health`, qui nécessite une session administrateur authentifiée et renvoie un 403 sur une sonde non authentifiée) :

| Sonde | Type | Chemin | Délai initial | Période | Seuil d'échec |
|---|---|---|---|---|---|
| Démarrage (Cloud Run) | HTTP | `/server/ping` | 30 s | 20 s | 10 |
| Démarrage (GKE) | HTTP | `/server/ping` | 0 s | 30 s | 10 |
| Vivacité (Cloud Run) | HTTP | `/server/ping` | 15 s | 30 s | 3 |
| Vivacité (GKE) | HTTP | `/server/ping` | 60 s | 30 s | 3 |

La sonde de démarrage alloue jusqu'à environ 230 secondes sur Cloud Run (30 s de délai initial + 20 s × 10 essais) et 300 secondes sur GKE (30 s × 10 essais, sans délai initial) pour accommoder la configuration de la base de données au premier démarrage et l'installation d'extensions, ce qui peut être lent sur une instance Cloud SQL fraîche.

Contrairement à Mautic, Directus répond directement avec HTTP 200 — sans redirection — de sorte que la même sonde HTTP fonctionne à la fois sur Cloud Run et GKE sans modification.

---

## 6. Stockage objet {#6-object-storage}

Un bucket d'imports **Cloud Storage** dédié est déclaré ici et provisionné par le socle, qui accorde également à la charge de travail l'accès au stockage pour son compte de service. Combiné au volume Filestore (NFS) partagé, cela offre à Directus un stockage de fichiers durable et multi-réplica. Directus est configuré pour utiliser GCS comme pilote de stockage principal, de sorte que les médias importés sont écrits dans le bucket plutôt que dans le système de fichiers du conteneur.

Listez et inspectez le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT"
gcloud storage ls gs://<uploads-bucket>/
```

Le nom du bucket se trouve dans la sortie `storage_buckets` du déploiement de la plateforme.

---

Pour la configuration spécifique à Directus et orientée utilisateur (variables par groupe, sorties et méthode pour explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Directus_GKE](Directus_GKE.md)** et **[Directus_CloudRun](Directus_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Directus sur Cloud Run](Directus_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Directus sur GKE Autopilot](Directus_GKE.md) — cette configuration déployée sur GKE.
