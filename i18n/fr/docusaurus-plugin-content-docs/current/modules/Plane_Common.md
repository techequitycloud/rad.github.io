---
title: "Plane Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Plane — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Plane_Common.md @ 2ea88681 sha256:efb29068417a -->

# Plane Common — Configuration d'application partagée {#plane-common--shared-application-configuration}

`Plane_Common` est la **couche application partagée** pour Plane. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Plane sur laquelle s'appuient [Plane_CloudRun](Plane_CloudRun.md) et la variante GKE, afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède pas ses propres entrées d'interface utilisateur de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut visibles dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Plane, consultez le guide de la plateforme ([Plane_CloudRun](Plane_CloudRun.md)) et les guides du socle ([App_CloudRun](App_CloudRun.md), [App_GKE](App_GKE.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Plane_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Dockerfile de wrapper léger `FROM makeplane/plane-aio-community:<version>` — l'image tout-en-un regroupant api + worker + beat + web/space/admin + live + migrator derrière un proxy Caddy interne sur le port 80 | Sortie `container_image` du déploiement de la plateforme |
| Entrypoint personnalisé | Compose `DATABASE_URL` / `REDIS_URL` / `AMQP_URL` à partir des valeurs discrètes `DB_*` / `REDIS_*` / `RABBITMQ_*` injectées par le socle, puis exécute le binaire `/app/start.sh` fourni avec Plane | Comportement de l'application dans les guides de la plateforme |
| Secrets | Génère automatiquement la clé Django `SECRET_KEY` (50 caractères) et `LIVE_SERVER_SECRET_KEY` (40 caractères), le mot de passe RabbitMQ et le mot de passe du premier administrateur dans Secret Manager | Sorties `secret_ids` / `secret_values`, injectées en tant que variables d'environnement secrètes ; sortie `admin_password_secret_id` |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** (PostgreSQL standard, sans extensions) | §Database dans les guides de la plateforme |
| Bootstrap de base de données | Définit le job `db-init` (`postgres:15-alpine`), qui crée de manière idempotente la base de données et l'utilisateur, ainsi que le job `migrate`, qui exécute les migrations de Plane et crée le premier administrateur | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket **Cloud Storage** `storage`, et avec `enable_file_uploads` le compte de service et la clé pour les fichiers importés | Sortie `storage_buckets` |
| Environnement principal | `WEB_URL` / `DOMAIN_NAME` / `CORS_ALLOWED_ORIGINS` à partir de l'URL de service prédite, `SITE_ADDRESS=:80`, `GUNICORN_WORKERS=2`, `DEBUG=0`, les points de terminaison Redis et RabbitMQ, les emplacements de stockage `AWS_*` | Environnement du conteneur en cours d'exécution |
| Tests de santé | Sondes de démarrage (startup) par défaut (`/health`, délai de 30 s, 30 échecs × 10 s) et de vivacité (liveness) (`/health`, délai de 30 s, période de 30 s) | §Observability dans les guides de la plateforme |

---

## 2. Image de conteneur et entrypoint personnalisé {#2-container-image-and-custom-entrypoint}

Plutôt que de relier séparément les sept services amont de Plane, `Plane_Common` utilise l'**image communautaire tout-en-un** publiée et superpose un entrypoint de plateforme via un Dockerfile de wrapper léger. L'argument de build `APPLICATION_VERSION` épingle le tag de base ; comme l'image amont ne possède pas de tag `latest`, `latest` est mappé sur `v1.5.3` au moment du build.

L'entrypoint effectue les actions suivantes à chaque démarrage du conteneur :

1. **URL de base de données.** Privilégie l'IP TCP privée injectée (`DB_IP`) et compose `DATABASE_URL` avec `sslmode=require` pour les connexions directes par IP privée (Cloud Run) ou `sslmode=disable` pour le Cloud SQL Auth Proxy en boucle locale (GKE). Exporte également les variables discrètes `POSTGRES_*` lues par certains chemins de code de Plane.
2. **URL Redis.** Résout l'emplacement `$(NFS_SERVER_IP)` à l'exécution (Cloud Run ne substitue pas les références `$(VAR)`) et compose `REDIS_URL`.
3. **URL AMQP.** Récupère l'hôte du sidecar RabbitMQ (injecté sous forme de `PLANE_MQ_HOST` sur Cloud Run ; DNS intra-cluster sur GKE), supprime tout schéma/port et compose `AMQP_URL`. Le binaire `start.sh` de Plane s'arrête si cette valeur est vide — **RabbitMQ est obligatoire**.
4. **Domaine et emplacements de stockage.** Dérive `DOMAIN_NAME` de `WEB_URL` lorsqu'il n'est pas défini et exporte des valeurs d'emplacement `AWS_*` pour que la validation de `start.sh` réussisse (les imports réels nécessitent `enable_file_uploads` — voir la section 6).
5. **Correctif de redirection God-mode.** Corrige de manière idempotente le Caddyfile fourni avec une redirection 308 de `/god-mode` vers `/god-mode/` (le nom de base du routeur de la SPA d'administration nécessite la barre oblique finale — sans cela, le panneau d'administration tourne en boucle indéfiniment).
6. **Passage de relais.** Exécute le binaire `/app/start.sh` fourni avec Plane, qui lance supervisord : migrator → api / space / admin / live + worker / beat + le proxy Caddy.

Pour confirmer ce que l'entrypoint a composé :

```bash
# Cloud Run — the composed-URL log lines
gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 100 \
  | grep -E "Composed (DATABASE|REDIS|AMQP)_URL|Starting Plane"
```

---

## 3. Secrets dans Secret Manager {#3-secrets-in-secret-manager}

Quatre secrets d'application sont générés et stockés dans Secret Manager :

| Secret | Variable d'env. | Objectif |
|---|---|---|
| `secret-<prefix>-plane-key` | `SECRET_KEY` | Clé de signature cryptographique Django (50 caractères) |
| `secret-<prefix>-plane-live-key` | `LIVE_SERVER_SECRET_KEY` | Secret partagé authentifiant le serveur de collaboration en temps réel `live` (40 caractères) |
| `secret-<prefix>-plane-rabbitmq-password` | `RABBITMQ_PASSWORD` | Mot de passe du broker RabbitMQ |
| `secret-<prefix>-plane-admin-password` | `ADMIN_PASSWORD` (uniquement dans le job `migrate`) | Premier mot de passe de l'administrateur de l'instance `admin@example.com` |

Le socle gère en outre le secret du mot de passe Cloud SQL. Pour les inspecter :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~plane"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Un `time_sleep` de 30 secondes après la création de la version du secret absorbe le décalage de réplication avant que le service ne les consomme.

---

## 4. Moteur de base de données et bootstrap {#4-database-engine-and-bootstrap}

Plane nécessite **PostgreSQL** ; le moteur est fixé à `POSTGRES_15` (aucun besoin d'extensions). À chaque apply, le job `db-init` (`postgres:15-alpine`) effectue de manière idempotente les actions suivantes :

1. Attend l'instance avec `pg_isready` (socket ou IP privée).
2. Crée l'utilisateur de l'application (ou réinitialise son mot de passe).
3. Accorde le rôle utilisateur à `postgres` afin de pouvoir attribuer la propriété.
4. Crée la base de données avec l'utilisateur de l'application comme propriétaire (ou transfère la propriété).
5. Accorde tous les privilèges sur la base de données et sur `SCHEMA public`.
6. Envoie `POST /quitquitquit` au sidecar Cloud SQL Proxy afin que le job se termine proprement.

**Le job `migrate`** s'exécute ensuite dans l'image propre de Plane (mode `migrate-only` de l'entrypoint). Il exécute les migrations de schéma jusqu'à leur terme, puis `first-admin.py`. Ce script ne crée l'administrateur `admin@example.com` avec le mot de passe généré, ne termine la configuration `/god-mode` et ne désactive la télémétrie que si Plane ne possède pas d'administrateur d'instance. L'étape `migrator` propre de l'image AIO s'exécute également à chaque démarrage du conteneur et constate alors qu'il ne reste rien à faire.

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
gcloud run jobs executions list --project "$PROJECT" --region "$REGION"
```

---

## 5. Contrat du broker de messages {#5-message-broker-contract}

Le worker Celery et le beat de Plane nécessitent un broker AMQP, et `Plane_Common` code le contrat : `RABBITMQ_USER` et `RABBITMQ_VHOST` sont `plane`, `RABBITMQ_PASSWORD` est une valeur aléatoire par déploiement stockée dans Secret Manager (`secret-<prefix>-<app>-rabbitmq-password`) que le wrapper transmet également au broker en tant que `RABBITMQ_DEFAULT_PASS`, et l'hôte est fourni par la **variante de plateforme** — un sidecar `rabbitmq:3.13-management-alpine` intra-pod sur `127.0.0.1:5672` sur Cloud Run (l'AMQP est un protocole non HTTP que la mise en réseau de service à service de Cloud Run ne peut pas acheminer). L'état du broker est éphémère ; les files d'attente durables constituent un point de renforcement documenté à faire (TODO).

---

## 6. Stockage objet {#6-object-storage}

Les fichiers importés (pièces jointes, images) vont dans le bucket `storage` (`gcs-<service-name>-storage`) via le protocole S3, ce qui nécessite une clé de stockage. **Les imports sont désactivés par défaut** et sont par conséquent refusés. Avec `enable_file_uploads = true`, le module crée un unique compte de service et une unique clé, qui peuvent utiliser ce bucket et rien d'autre.

- **La clé n'expire pas.** Elle se trouve dans Secret Manager (`…-files-access-key`, `…-files-secret-key`) et dans l'état du déploiement ; protégez les deux.
- **La remplacer :** désactivez le paramètre, mettez à jour, activez-le, mettez à jour. Aucun fichier ne peut être envoyé ou ouvert entre ces deux états.
- **Désactiver le paramètre ou supprimer le site** supprime le compte et la clé. Après la désactivation, les fichiers restent dans le bucket et s'ouvrent à nouveau lorsque le paramètre est réactivé.
- Une organisation qui interdit de telles clés (`iam.disableServiceAccountKeyCreation`) entraîne l'échec du déploiement si le paramètre est activé.
- Un stockage personnel fonctionne également : laissez le paramètre désactivé et fournissez `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_S3_BUCKET_NAME` et `AWS_S3_ENDPOINT_URL` via `environment_variables`.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~plane"
```

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les sondes par défaut ciblent `/health` via le proxy Caddy interne sur le port 80 :

- **Sonde de démarrage (startup)** — HTTP `/health`, délai initial de 30 s, période de 10 s, seuil d'échec de 30. Cela donne au conteneur AIO jusqu'à 30 + (30 × 10) = 330 secondes à compter du démarrage — une marge délibérée pour l'étape de migration au premier démarrage, qui doit se terminer avant que Caddy ne réponde.
- **Sonde de vivacité (liveness)** — HTTP `/health`, délai initial de 30 s, période de 30 s, seuil d'échec de 3.

Ne durcissez pas le seuil d'échec du démarrage : tuer le conteneur en plein milieu d'une migration entraîne une boucle de redémarrage.

---

Pour la configuration spécifique à Plane et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez le guide de la plateforme :
**[Plane_CloudRun](Plane_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Plane sur Google Cloud Run](Plane_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Plane sur GKE Autopilot](Plane_GKE.md) — cette configuration déployée sur GKE.
