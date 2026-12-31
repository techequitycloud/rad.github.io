---
title: "Superset Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Superset — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Superset_Common.md @ 2ea88681 sha256:3cbc11a8627b -->

# Superset Common — Configuration d'application partagée {#superset-common--shared-application-configuration}

`Superset_Common` est la **couche d'application partagée** pour Apache Superset. Elle n'est pas déployée de manière isolée ; elle fournit plutôt la configuration spécifique à Superset sur laquelle s'appuient à la fois [Superset_GKE](Superset_GKE.md) et [Superset_CloudRun](Superset_CloudRun.md), garantissant ainsi un comportement identique entre les deux variantes de plateforme là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune entrée d'interface de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Superset, consultez les guides de plateforme ([Superset_GKE](Superset_GKE.md), [Superset_CloudRun](Superset_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Superset_Common | Où cela apparaît |
|---|---|---|
| Clé secrète Flask | Génère `SUPERSET_SECRET_KEY` (aléatoire de 50 caractères) et la stocke dans **Secret Manager** | Récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Étend `apache/superset:<application_version>` (par défaut `latest`, ce qui signifie `6.1.0`) avec une configuration Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** comme unique moteur pris en charge | §Base de données dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job `db-init` (création de la base de données et de l'utilisateur) et le job `app-init` (migration de schéma et création de l'administrateur) | Sortie `initialization_jobs` |
| Stockage d'objets | Déclare le compartiment (bucket) de données **Cloud Storage** | Sortie `storage_buckets` |
| Paramètres principaux | Définit le port de conteneur de base Superset (8088), les ressources par défaut et la configuration des sondes de santé | Comportement de l'application dans les guides de plateforme |
| Sondes de santé | HTTP GET `/health`, délai de démarrage 60 s / 12 échecs, vivacité 30 s / 3 échecs | §Observabilité dans les guides de plateforme |

---

## 2. Clé secrète Flask dans Secret Manager {#2-flask-secret-key-in-secret-manager}

`SUPERSET_SECRET_KEY` est générée automatiquement et stockée en tant que secret Secret Manager — elle n'est jamais définie en texte clair. Récupérez-la après le déploiement :

```bash
# The secret name includes the deployment's resource prefix; list and read it:
gcloud secrets list --project "$PROJECT" --filter="name~secret-key"
gcloud secrets versions access latest --secret=<prefix>-<appname>-key --project "$PROJECT"
```

**Avertissement concernant la rotation.** Modifier `SUPERSET_SECRET_KEY` après le premier apply invalide immédiatement toutes les sessions utilisateur actives et rend définitivement illisible tout identifiant de connexion à la base de données stocké dans les métadonnées de Superset. Considérez le secret comme immuable après le premier déploiement, ou coordonnez la rotation avec une fenêtre de maintenance planifiée et saisissez à nouveau manuellement tous les mots de passe de sources de données dans l'interface de Superset par la suite.

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour en savoir plus sur le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Superset nécessite **PostgreSQL 15** ; le moteur est fixe et MySQL n'est pas pris en charge. Lors du premier déploiement, un pipeline d'initialisation en deux phases s'exécute automatiquement.

**Phase 1 — `db-init`** (utilise `postgres:15-alpine`) :
- Attend que l'instance Cloud SQL soit prête.
- Crée l'utilisateur applicatif Superset et la base de données de manière idempotente.
- Accorde tous les privilèges sur la base de données à l'utilisateur applicatif.
- Signale au conteneur secondaire (sidecar) Cloud SQL Auth Proxy de s'arrêter afin que le pod du job puisse se terminer.

**Phase 2 — `app-init`** (utilise l'image de l'application Superset) :
- Dépend de la fin réussie de `db-init`.
- Exécute `superset db upgrade` pour appliquer toutes les migrations de schéma Flask-AppBuilder et Superset.
- Exécute `superset fab create-admin` pour créer ou mettre à jour l'utilisateur administrateur.
- Exécute `superset init` pour charger les rôles et permissions par défaut.
- Dispose d'un délai d'attente (timeout) de 30 minutes pour s'adapter aux migrations de premier lancement sur des schémas complexes.

Les deux jobs sont idempotents et peuvent être relancés en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur figurent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et configuration Cloud Build {#4-container-image-and-cloud-build-configuration}

L'image allégée `apache/superset:latest` n'inclut pas les pilotes PostgreSQL. `Superset_Common` fournit un `Dockerfile` (dans `scripts/`) qui étend l'image officielle en installant `psycopg2-binary`, ce qui nécessite une compilation native et doit être intégré lors du build. Cloud Build exécute ce build automatiquement lorsque `container_image_source = "custom"` (valeur par défaut).

L'image personnalisée est envoyée (pushed) vers Artifact Registry et étiquetée avec `application_version` du déploiement. Explorez-la avec :

```bash
gcloud artifacts repositories list --project "$PROJECT"
gcloud artifacts docker images list <registry-path> --project "$PROJECT"
```

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Superset_Common` établit l'environnement Superset de base :

- **Port du conteneur** — Superset/Gunicorn écoute sur le port **8088**.
- **Ressources par défaut** — 2 vCPU et 2 GiB de mémoire par instance de conteneur. En dessous de 1 GiB, les workers Gunicorn sont tués par le gestionnaire OOM (OOM-killed) lors de l'exécution des requêtes.
- **Worker Celery** (uniquement lorsque Redis est activé) : le script de démarrage exécute un worker aux côtés du serveur web dans le même conteneur. Il prend en charge les requêtes SQL Lab asynchrones, les miniatures (thumbnails) et le préchauffage du cache (cache warming) depuis la file d'attente. Le script surveille les deux processus ; si l'un d'eux s'arrête, le conteneur redémarre. Prévoyez 1 GiB de mémoire supplémentaire. Sans Redis, seul le serveur web s'exécute. Aucun processus beat ni navigateur n'étant présent, les alertes et rapports (Alerts & Reports) ne sont pas disponibles.
- **Connexion à la base de données** — l'application utilise le chemin de socket Unix de Cloud SQL Auth Proxy pour toutes les connexions PostgreSQL. Le chemin du socket est injecté via `DB_HOST` à l'exécution.
- **Sondes de santé** — les sondes de démarrage et de vivacité ciblent toutes deux l'endpoint `/health` de Superset (HTTP GET). La sonde de démarrage utilise un délai initial de 60 secondes et un seuil de 12 échecs (permettant jusqu'à 180 secondes) pour s'adapter à l'initialisation du pool de workers Gunicorn et aux migrations de base de données du premier démarrage.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

| Sonde | Type | Chemin | Délai initial | Période | Seuil d'échec |
|---|---|---|---|---|---|
| Démarrage (Startup) | HTTP GET | `/health` | 60 s | 10 s | 12 |
| Vivacité (Liveness) | HTTP GET | `/health` | 30 s | 30 s | 3 |

L'endpoint `/health` renvoie le code HTTP 200 lorsque le pool de workers Gunicorn de Superset est entièrement initialisé et connecté à PostgreSQL. GKE et Cloud Run utilisent tous deux des sondes HTTP — contrairement à certaines applications PHP, Superset n'émet pas de redirections HTTP→HTTPS qui casseraient les sondes HTTP.

---

## 7. Stockage d'objets {#7-object-storage}

Un compartiment (bucket) de données **Cloud Storage** dédié est déclaré ici et provisionné par le socle. L'accès lui est accordé automatiquement pour le compte de service de la charge de travail. Ce compartiment est utilisé pour les exportations de données de graphiques (charts) et toute intégration basée sur des fichiers. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Superset et destinée à l'utilisatrice ou l'utilisateur (variables par groupe, sorties, et méthode pour explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Superset_GKE](Superset_GKE.md)** et **[Superset_CloudRun](Superset_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Apache Superset sur Google Cloud Run](Superset_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Apache Superset sur GKE Autopilot](Superset_GKE.md) — cette configuration déployée sur GKE.
