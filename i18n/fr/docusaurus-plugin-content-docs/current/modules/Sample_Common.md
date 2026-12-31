---
title: "Sample Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Sample — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Sample_Common.md @ 2ea88681 sha256:fd8900bbf2e9 -->

# Sample Common — Configuration d'application partagée {#sample-common--shared-application-configuration}

`Sample_Common` est la **couche application partagée** pour le module Sample. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Sample sur laquelle s'appuient à la fois [Sample_GKE](Sample_GKE.md) et [Sample_CloudRun](Sample_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune entrée d'interface utilisateur de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement l'application Sample, consultez les guides de plateforme ([Sample_GKE](Sample_GKE.md), [Sample_CloudRun](Sample_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Sample_Common | Où cela apparaît |
|---|---|---|
| Clé secrète Flask | Génère un `SECRET_KEY` aléatoire de 32 caractères et le stocke dans **Secret Manager** | Injecté en tant que variable d'environnement `SECRET_KEY` à l'exécution |
| Image de conteneur | Construit une image personnalisée **Python 3.11-slim / Gunicorn** à partir du Dockerfile fourni via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme le seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job `db-init` du premier apply qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage objet | Ne déclare aucun bucket GCS supplémentaire (`storage_buckets = []`) | Aucun bucket supplémentaire au-delà de ce que vous configurez dans le module de plateforme |
| Paramètres principaux | Définit `container_port = 8080`, `FLASK_ENV = production`, les sondes de démarrage et de vivacité pointant vers `/healthz` | Comportement de l'application dans les guides de plateforme |
| Sidecar Redis | Lorsque `enable_redis = true`, ajoute un service `redis:alpine` à `additional_services` | Un service Redis interne déployé aux côtés de l'application Flask |

---

## 2. `SECRET_KEY` Flask dans Secret Manager {#2-flask-secret_key-in-secret-manager}

Le `SECRET_KEY` Flask est généré automatiquement (32 caractères, alphanumérique, sans caractères spéciaux) et stocké en tant que secret Secret Manager. Il n'est jamais défini en texte clair. Récupérez-le après le déploiement :

```bash
# The secret name follows the deployment's resource prefix; list and read it:
gcloud secrets list --project "$PROJECT" --filter="name~secret-key"
gcloud secrets versions access latest --secret=<secret-key-secret> --project "$PROJECT"
```

Le secret est injecté directement dans le conteneur de l'application au démarrage via la variable d'environnement `SECRET_KEY`. Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

L'application Sample nécessite **PostgreSQL 15** ; le moteur est fixé à `POSTGRES_15` et MySQL n'est pas pris en charge. Lors du premier déploiement, un job `db-init` unique s'exécute `db-init.sh` en utilisant l'image `postgres:15-alpine` et effectue de manière idempotente les opérations suivantes :

1. Détecte le socket Unix de Cloud SQL Auth Proxy sous `/cloudsql` et le mappe vers `/tmp/.s.PGSQL.5432`.
2. Attend que PostgreSQL accepte les connexions via `pg_isready`.
3. Crée l'utilisateur de l'application (ou met à jour le mot de passe s'il existe déjà).
4. Accorde le rôle utilisateur à `postgres` (requis pour Cloud SQL où `postgres` n'est pas un véritable superutilisateur).
5. Crée la base de données de l'application avec l'utilisateur comme propriétaire, ou met à jour le propriétaire si la base de données existe déjà.
6. Accorde tous les privilèges sur la base de données à l'utilisateur de l'application.
7. Signale à Cloud SQL Auth Proxy de s'arrêter via `POST http://127.0.0.1:9091/quitquitquit`.

Le job peut être relancé en toute sécurité. Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et application Flask {#4-container-image-and-flask-application}

`Sample_Common` construit une image personnalisée à partir de `scripts/Dockerfile` en utilisant `python:3.11-slim` comme base. L'image s'exécute en tant qu'utilisateur non-root (`appuser`) et lance Gunicorn lié au port `8080` avec 1 worker et 8 threads.

L'application Flask fournie (`app.py`) démontre tous les modèles d'intégration :

- **`GET /`** — incrémente un compteur de visiteurs PostgreSQL et suit éventuellement les visites par session via Redis si `enable_redis = true` et `REDIS_HOST` sont définis.
- **`GET /healthz`** — renvoie `{"status": "healthy"}` immédiatement sans requête de base de données. Utilisé par les sondes de démarrage et de vivacité.
- **`GET /whoami`** — renvoie la requête telle que le conteneur la voit : `remote_addr`, `X-Forwarded-For`, `X-Real-IP`, `X-Forwarded-Proto`, `Forwarded`, ainsi que les *noms* des en-têtes (jamais les valeurs) transmis par le frontal de la plateforme. Non authentifié et en lecture seule ; utile pour vérifier si une liste d'autorisation IP au niveau de l'application ou un limiteur de débit peut voir la véritable adresse du client.
- **`GET /db`** — exécute `SELECT version()` et renvoie la chaîne de version de PostgreSQL. Utile pour vérifier la connectivité de bout en bout de la base de données après le déploiement.

L'application lit les détails de connexion à partir des variables d'environnement standard (`DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_PORT`) et prend en charge à la fois les connexions par socket Unix (Auth Proxy) et les connexions TCP.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les deux sondes ciblent l'point de terminaison `/healthz`, qui est léger et n'interagit pas avec la base de données :

| Sonde | Type | Chemin / Port | Délai initial | Période | Seuil d'échec |
|---|---|---|---|---|---|
| Démarrage (Startup) | HTTP | `GET /healthz` | 10 s | 10 s | 3 |
| Vivacité (Liveness) | HTTP | `GET /healthz` | 15 s | 30 s | 3 |

**Ajustements spécifiques à la plateforme :**

- **GKE** utilise des sondes HTTP — le trafic des sondes au sein du cluster atteint directement le conteneur.
- **Cloud Run** remplace la sonde de démarrage par TCP (port 8080) car le trafic de santé de Cloud Run peut être soumis à des restrictions d'entrée (ingress) ; la sonde TCP vérifie uniquement que le port est ouvert, ce qui suffit pour autoriser le trafic au démarrage.

---

## 6. Sidecar Redis {#6-redis-sidecar}

Lorsque `enable_redis = true`, un service `redis:alpine` interne est ajouté à `additional_services`. L'application Flask utilise `Flask-Session` avec un backend Redis lorsque `ENABLE_REDIS=true` et `REDIS_HOST` ne sont pas vides. Lorsque `REDIS_HOST` est vide, un avertissement est enregistré dans les journaux et l'application utilise des sessions basées sur les cookies par défaut.

**Le comportement diffère selon les plateformes :**

- **GKE** — lorsque `redis_host` est vide, `REDIS_HOST` est automatiquement défini sur `127.0.0.1` (le sidecar Redis s'exécute dans le même réseau de pod). Pour une instance Redis externe telle que Cloud Memorystore, définissez explicitement `redis_host` sur l'adresse IP privée de l'instance.
- **Cloud Run** — il n'y a pas de solution de repli automatique. `redis_host` doit toujours être défini explicitement sur l'URL interne du service Redis Cloud Run ou sur une IP Memorystore.

Inspectez le sidecar Redis :

```bash
# GKE
kubectl get deployments -n "$NAMESPACE"
kubectl exec -n "$NAMESPACE" deploy/<service-name> -- redis-cli -h 127.0.0.1 ping

# Cloud Run
gcloud run services list --project "$PROJECT" --region "$REGION"
```

---

## 7. Stockage objet {#7-object-storage}

`Sample_Common` ne déclare aucun bucket GCS supplémentaire (`storage_buckets = []`). Tous les buckets provisionnés pour un déploiement Sample proviennent de la variable `storage_buckets` que vous configurez dans le module de plateforme (par défaut : un bucket avec `name_suffix = "data"`).
Répertoriez les buckets déployés avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Sample et destinée à l'utilisateur (variables par groupe, sorties et comment explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[Sample_GKE](Sample_GKE.md)** et **[Sample_CloudRun](Sample_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Application Sample sur Google Cloud Run](Sample_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Application Sample sur GKE Autopilot](Sample_GKE.md) — cette configuration déployée sur GKE.
