---
title: "Dify Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Dify — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Dify_Common.md @ 3499d464 sha256:dc54bd3b4080 -->

# Dify Common — Configuration d'application partagée {#dify-common--shared-application-configuration}

`Dify_Common` est la **couche application partagée** pour Dify. Elle n'est pas déployée seule ;
à la place, elle fournit la configuration spécifique à Dify sur laquelle reposent [Dify_GKE](Dify_GKE.md) et
[Dify_CloudRun](Dify_CloudRun.md), garantissant ainsi que les deux variantes de plateforme se comportent de manière identique
sur les points essentiels. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune entrée
dans l'interface de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation
de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Dify, consultez les guides des plateformes
([Dify_GKE](Dify_GKE.md), [Dify_CloudRun](Dify_CloudRun.md)) et les guides du socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Dify_Common | Où cela apparaît |
|---|---|---|
| Secret d'application | Génère un `SECRET_KEY` de 64 caractères et le stocke dans **Secret Manager** | Récupéré depuis Secret Manager ; injecté sous forme de `SECRET_KEY` dans chaque pod / instance |
| Image de conteneur | Définit `langgenius/dify-api` comme image de base et l'encapsule avec supervisord (API + worker Celery + Celery beat dans un seul conteneur) | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme le seul moteur pris en charge | §Database dans les guides des plateformes |
| Extension pgvector | Active l'extension PostgreSQL `vector` afin que l'instance Cloud SQL serve également de magasin de vecteurs | `VECTOR_STORE=pgvector` sans base de données vectorielle séparée |
| Amorçage de la base de données | Définit le job de premier apply qui crée l'utilisateur et la base de données | Sortie `initialization_jobs` |
| Stockage objet | Déclare un bucket **Cloud Storage** (suffixe `storage`, ex. `gcs-dify<resource-prefix>-storage`) | Sortie `storage_buckets` |
| Environnement de base | Définit toutes les variables d'environnement de référence de Dify (adresse de liaison, paramètres gunicorn, URL Redis, pilote de stockage, connexion pgvector, CORS, URL de service) | Comportement de l'application dans les guides des plateformes |
| Tests de santé | Fournit le comportement par défaut des sondes HTTP de démarrage et de vivacité (ciblant toutes deux `/health`) | §Observability dans les guides des plateformes |

---

## 2. SECRET_KEY dans Secret Manager {#2-secret_key-in-secret-manager}

Un `SECRET_KEY` aléatoire de 64 caractères est généré automatiquement et stocké en tant que secret
Secret Manager — il n'est jamais défini en texte clair. Cette clé est utilisée par le serveur Flask de Dify pour la signature des JWT,
le chiffrement des sessions et les jetons CSRF. Récupérez-la après le déploiement :

```bash
# The secret name follows the deployment's resource prefix; list and read it:
gcloud secrets list --project "$PROJECT" --filter="name~secret-key"
gcloud secrets versions access latest --secret=<secret-key-secret> --project "$PROJECT"
```

**Ne faites pas pivoter et ne modifiez pas ce secret après le premier déploiement.** Toutes les instances en cours d'exécution (API et
worker Celery) doivent partager la même valeur ; une incohésion provoque des échecs d'authentification entre
les services et déconnecte tous les utilisateurs.

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est
indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`). Consultez
[App_Common](App_Common.md) pour en savoir plus sur le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données, pgvector et amorçage {#3-database-engine-pgvector-and-bootstrap}

Dify requiert **PostgreSQL 15** ; le moteur est fixe et MySQL n'est pas pris en charge. L'extension PostgreSQL `vector`
est activée automatiquement sur l'instance Cloud SQL, permettant à Dify d'utiliser
la même base de données à la fois comme magasin d'application et comme magasin de vecteurs (`VECTOR_STORE=pgvector`)
— aucun service vectoriel séparé tel que Weaviate ou Qdrant n'est nécessaire dans la configuration par défaut.

Lors du premier déploiement, un job `db-init` unique se connecte à Cloud SQL via l'Auth Proxy
et effectue de manière idempotente les actions suivantes :

1. crée (ou met à jour le mot de passe de) l'utilisateur de l'application,
2. accorde ce rôle d'utilisateur à `postgres` afin qu'il puisse en prendre la propriété,
3. crée la base de données Dify (si elle est absente) dont cet utilisateur est propriétaire,
4. accorde à l'utilisateur tous les privilèges sur la base de données.

Le job utilise l'image `postgres:15-alpine` et peut être relancé sans risque. Inspectez la base de données
directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur figurent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et supervisord {#4-container-image-and-supervisord}

`Dify_Common` construit une image personnalisée qui étend `langgenius/dify-api:<version>` en installant
supervisord et en copiant un point d'entrée de plateforme (`/platform-entrypoint.sh`). Au démarrage,
le point d'entrée applique plusieurs correctifs avant de passer le relais à supervisord :

1. **Remappage de DB_HOST.** Si `DB_HOST` est un répertoire de socket Unix Cloud SQL (commençant par `/`), il est
   rememplacé par `DB_IP` (l'IP TCP privée Cloud SQL) et `sslmode=require` est ajouté à
   `DB_EXTRAS`, de sorte que pgvector et SQLAlchemy accèdent à la base de données via TCP avec TLS plutôt que via un
   socket.
2. **Ré-évaluation des espaces réservés `$(VAR)`.** `DB_USERNAME`, `DB_DATABASE`, `REDIS_HOST`,
   `CELERY_BROKER_URL`/`CELERY_BACKEND`, `EVENT_BUS_REDIS_URL` et les valeurs de connexion `PGVECTOR_*` sont tous
   ré-exportés explicitement à partir de l'environnement conteneurisé désormais pleinement résolu (voir la section §5) au lieu de
   reposer sur leurs valeurs littérales `$(...)`.
3. **Remplacement de l'URL Web.** Si `DIFY_WEB_URL` est présent (injecté par la variante CloudRun/GKE lorsqu'un
   service `web` séparé est déployé), `CONSOLE_WEB_URL`/`APP_WEB_URL` sont remplacés par cette
   valeur afin que les liens e-mail et les redirections OAuth ciblent le front-end orienté navigateur plutôt que le
   service API.
4. supervisord lance ensuite trois processus dans le même conteneur :
   - Le serveur API gunicorn (`MODE=api`) sur le port 5001.
   - Le worker Celery (`MODE=worker`) qui vide la file d'attente des tâches depuis Redis.
   - Celery beat (`MODE=beat`), le planificateur des tâches périodiques de Dify (déclencheurs de planification
   des workflows, nettoyage, maintenance des jeux de données). Sans lui, aucune d'elles ne s'exécute.

Ce modèle co-localisé signifie que l'API web, le worker d'arrière-plan et le planificateur sont régis par
les mêmes contrôles de mise à l'échelle Cloud Run ou GKE et partagent la même allocation de CPU/mémoire. Chaque
conteneur exécute son propre beat, de sorte que les modules d'application fixent par défaut `max_instance_count` à 1 : avec
davantage de conteneurs, chaque tâche périodique s'exécute une fois par conteneur.

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

`Dify_Common` établit toutes les variables d'environnement de référence de Dify afin que l'application démarre
correctement lors du premier lancement :

- **Processus et liaison** — `DIFY_BIND_ADDRESS=0.0.0.0`, `DIFY_PORT=5001`,
  `SERVER_WORKER_AMOUNT=2`, `SERVER_WORKER_CONNECTIONS=1000`, `GUNICORN_TIMEOUT=360`.
- **Migrations** — `MIGRATION_ENABLED=true` indique à Flask-Migrate de s'exécuter à chaque démarrage,
  appliquant automatiquement les modifications de schéma lors de la mise à niveau de la version.
- **Base de données** — `DB_TYPE=postgresql`, `DB_USERNAME=$(DB_USER)`, `DB_DATABASE=$(DB_NAME)` sont définis
  en tant que configuration statique, mais **Cloud Run n'interpole pas les références `$(VAR)`** (il s'agit d'une
  fonctionnalité de référence d'environnement spécifique à Kubernetes) et même sur GKE, la substitution dépend de l'ordre, si bien que
  ces espaces réservés ne sont pas résolus de manière fiable par la plateforme elle-même. `entrypoint.sh` réexporte
  `DB_USERNAME`/`DB_DATABASE` à partir de `DB_USER`/`DB_NAME` déjà résolus une fois que chaque variable d'environnement est
  disponible dans le conteneur, ce qui rend les valeurs correctes au moment de l'exécution.
- **Redis et Celery** — Trois chemins de connexion Redis sont construits à partir de `redis_host`,
  `redis_port` et `redis_auth` :
  - `CELERY_BROKER_URL` et `CELERY_BACKEND` — `redis://...:<port>/1` (Celery utilise la base de données 1).
  - `EVENT_BUS_REDIS_URL` — `redis://...:<port>/0` (le streaming SSE/WebSocket utilise la base de données 0).
  - Lorsque `redis_host` est vide, l'espace réservé d'exécution `$(NFS_SERVER_IP)` est utilisé comme
    solution de repli ; étant donné que Cloud Run ne le résout pas non plus, `entrypoint.sh` reconstitue
    `REDIS_HOST` et toutes les URL dérivées de Redis une fois que `NFS_SERVER_IP` est disponible dans
    l'environnement du conteneur.
- **Stockage** — `STORAGE_TYPE=google-storage`, `GOOGLE_STORAGE_BUCKET_NAME=<prefix>-storage`.
  L'identité du service de la charge de travail (via Workload Identity / ADC) accorde l'accès ; aucun fichier de clé JSON
  n'est utilisé.
- **Vector store** — `VECTOR_STORE=pgvector`, `PGVECTOR_HOST=$(DB_IP)`, toutes les autres
  variables de connexion pgvector étant configurées à partir d'espaces réservés injectés par la plateforme. `PGVECTOR_PASSWORD`
  est de même ré-exporté par `entrypoint.sh` à partir du secret résolu `DB_PASSWORD`, étant donné que
  l'espace réservé statique `$(DB_PASSWORD)` est déclaré avant le bloc de variables d'environnement de secret et n'est jamais
  substitué par Cloud Run. L'hôte, l'utilisateur et la base de données sont renseignés de la même manière lorsqu'ils
  contiennent encore une valeur littérale `$(...)` ; une base de données vectorielle configurée manuellement n'est pas modifiée, son mot de passe inclus.
- **URLs de service** — `CONSOLE_API_URL`, `CONSOLE_WEB_URL`, `SERVICE_API_URL`, `APP_API_URL`,
  `APP_WEB_URL` et `FILES_URL` ont toutes pour valeur par défaut `var.service_url` (l'URL transmise par le
  module wrapper). `entrypoint.sh` remplace `CONSOLE_WEB_URL`/`APP_WEB_URL` par `DIFY_WEB_URL`
  lorsque la variante CloudRun/GKE provisionne un service front-end `web` séparé.
- **CORS** — `WEB_API_CORS_ALLOW_ORIGINS="*"` et `CONSOLE_CORS_ALLOW_ORIGINS="*"`. Remplacez
  ces valeurs via `environment_variables` dans le module de plateforme pour les déploiements de production.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité ciblent toutes deux `/health` avec un type HTTP et un délai initial de 30 secondes.

- **GKE** maintient des sondes HTTP ciblant `/health` avec un délai initial de 30 secondes et un
  seuil d'échec de 30 tentatives (300 secondes au total), offrant suffisamment de temps pour que Flask-Migrate se termine au
  premier démarrage.
- **Cloud Run** utilise la même cible HTTP `/health` avec le même délai initial. Contrairement
  aux applications basées sur PHP qui redirigent HTTP vers HTTPS, l'API Dify dessert du HTTP en clair sur le port
  5001 sans redirection, de sorte que les sondes HTTP fonctionnent correctement sur les deux plateformes.

---

## 7. Stockage objet {#7-object-storage}

Un bucket **Cloud Storage** dédié (suffixe `storage`, ex. `gcs-dify<resource-prefix>-storage`,
défini comme `GOOGLE_STORAGE_BUCKET_NAME`) est déclaré ici et provisionné par le socle. Le
compte de service de la charge de travail se voit accorder l'accès automatiquement via Workload Identity. Dify utilise ce
bucket pour tous les fichiers importés (documents, images, audio), de sorte que le bucket doit exister avant le
premier import. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Dify et orientée utilisateur (variables par groupe, sorties et manière
d'explorer chaque service depuis la Console et la CLI), consultez les guides des plateformes :
**[Dify_GKE](Dify_GKE.md)** et **[Dify_CloudRun](Dify_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Dify sur Google Cloud Run](Dify_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Dify sur GKE Autopilot](Dify_GKE.md) — cette configuration déployée sur GKE.
