---
title: "Shlink Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Shlink — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Shlink_Common.md @ 2ea88681 sha256:0cd9e92c1145 -->

# Shlink Common — Configuration partagée de l'application {#shlink-common--shared-application-configuration}

`Shlink_Common` est la **couche application partagée** pour Shlink. Elle n'est pas déployée seule ; à la place, elle fournit la configuration spécifique à Shlink sur laquelle s'appuient à la fois [Shlink_CloudRun](Shlink_CloudRun.md) et la variante GKE, afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Shlink, consultez le guide de la plateforme ([Shlink_CloudRun](Shlink_CloudRun.md)) et les guides du socle ([App_CloudRun](App_CloudRun.md), [App_GKE](App_GKE.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Shlink_Common | Où cela apparaît |
|---|---|---|
| Clé API initiale | Génère une clé API aléatoire de 32 caractères, la stocke dans Secret Manager et l'injecte en tant que `INITIAL_API_KEY` pour que Shlink initialise sa première clé d'API REST au premier démarrage | Sorties `secret_ids` / `secret_values` ; §Accès au premier lancement dans le guide de la plateforme |
| Image de conteneur | Wrapper Cloud Build léger `FROM shlinkio/shlink:<application_version>` — le point d'entrée officiel est conservé tel quel | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** (`DB_DRIVER = postgres`, `DB_PORT = 5432`) | §Base de données dans le guide de la plateforme |
| Bootstrap de la base de données | Définit le job `db-init` (`postgres:15-alpine`) qui crée de manière idempotente l'utilisateur et la base de données via le socket Auth Proxy | Sortie `initialization_jobs` |
| Environnement principal | Hôte et schéma des URL courtes dérivés au démarrage ; laisse délibérément `DB_USER` / `DB_NAME` non définis pour que les valeurs du socle propres au tenant l'emportent | Comportement de l'application dans le guide de la plateforme |
| Stockage objet | Aucun — Shlink stocke tout l'état dans PostgreSQL (`storage_buckets = []`) | Sortie `storage_buckets` (vide) |
| Tests de santé | Sondes de démarrage et de vivacité sur `/rest/health` (HTTP 200 sans authentification) | §Observabilité dans le guide de la plateforme |

---

## 2. Secret de la clé API initiale {#2-initial-api-key-secret}

Shlink n'a pas de comptes d'utilisateurs administrateurs — tout est géré via son API REST avec un en-tête `X-Api-Key`. `Shlink_Common` génère une clé aléatoire de 32 caractères, la stocke sous le nom `secret-<prefix>-shlink-initial-api-key` dans Secret Manager et l'injecte dans le conteneur en tant que variable d'environnement secrète `INITIAL_API_KEY`. Shlink lit cette variable au premier démarrage et l'enregistre comme sa première clé API, de sorte que le déploiement soit immédiatement utilisable sans étape manuelle de création de clé.

Récupérez-la après le déploiement :

```bash
API_SECRET=$(gcloud secrets list --project "$PROJECT" \
  --filter="name~shlink AND name~initial-api-key" --format="value(name)" --limit=1)
API_KEY=$(gcloud secrets versions access latest --secret="$API_SECRET" --project "$PROJECT")
```

Le nom de la clé `INITIAL_API_KEY` est séparé par un tiret bas simple, il s'agit donc également d'une clé de données Kubernetes Secret valide pour le chemin SecretSync de GKE. Le secret du mot de passe de la base de données est géré par le socle, et non par cette couche, et est injecté en tant que `DB_PASSWORD` (que Shlink lit directement — aucun remappage de point d'entrée nécessaire).

---

## 3. Image de conteneur — aucun point d'entrée personnalisé {#3-container-image--no-custom-entrypoint}

L'image officielle de Shlink lit toute sa configuration (`DB_*`, `DEFAULT_DOMAIN`, `IS_HTTPS_ENABLED`, `INITIAL_API_KEY`, …) directement à partir des variables d'environnement et **exécute ses migrations de base de données automatiquement au démarrage du conteneur**, de sorte que `Shlink_Common` n'ajoute qu'un petit point d'entrée : il dérive l'hôte et le schéma des URL courtes à partir de l'adresse du site. Le Dockerfile est un wrapper `FROM shlinkio/shlink:<application_version>` léger et l'image est mise en miroir dans Artifact Registry pour éviter les limites de taux de Docker Hub.

Le tag `stable` suit la dernière version stable de Shlink ; épinglez une version spécifique en remplaçant `application_version` (par ex. `4.4.0`) pour des builds reproductibles.

```bash
# Confirm the deployed image
gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" \
  --format='value(spec.template.spec.containers[0].image)'
```

---

## 4. Moteur de base de données et bootstrap {#4-database-engine-and-bootstrap}

Shlink s'exécute sur **PostgreSQL 15** (`database_type = "POSTGRES_15"`). À chaque apply, un job unique `db-init` (image `postgres:15-alpine`) se connecte à Cloud SQL — en mappant le socket Unix Auth Proxy vers un chemin de socket PostgreSQL standard lorsqu'il est présent — et effectue de manière idempotente les opérations suivantes :

1. Crée l'utilisateur de l'application (ou réinitialise son mot de passe s'il existe).
2. Accorde le rôle de l'utilisateur à `postgres` afin que la propriété de la base de données puisse être attribuée.
3. Crée la base de données de l'application possédée par cet utilisateur (ou corrige la propriété).
4. Accorde tous les privilèges sur la base de données et le schéma `public`.
5. Envoie un signal d'arrêt `POST /quitquitquit` au sidecar Cloud SQL Proxy afin que le job se termine proprement.

**Nommage avec portée tenant :** le socle crée le véritable utilisateur/la véritable base de données sous des noms avec portée tenant et les injecte en tant que `DB_USER` / `DB_NAME` ; comme Shlink lit ces variables directement, `Shlink_Common` choisit délibérément de **ne pas** les définir — les pré-définir avec les noms de base courts `shlink` amènerait l'application à s'authentifier en tant qu'un rôle qui n'est jamais créé (`password authentication failed for user "shlink"`).

Inspectez la base de données directement :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

---

## 5. Valeurs par défaut de l'environnement principal {#5-core-environment-defaults}

- **`DB_DRIVER = postgres`, `DB_PORT = 5432`** — Configuration native par variable d'environnement de Shlink ; le socket/l'hôte provient de l'élément `DB_HOST` injecté par le socle.
- **`IS_HTTPS_ENABLED`** — `true` ou `false` après le schéma de l'adresse du site, sauf si vous le définissez.
- **`DEFAULT_DOMAIN`** — L'hôte de l'adresse du site, calculé à chaque démarrage, sauf si vous le définissez dans `environment_variables`.
- **Migrations au démarrage** — L'installation du schéma et les mises à niveau s'effectuent automatiquement à chaque démarrage du conteneur ; il n'y a pas de job de migration séparé.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Shlink expose `/rest/health` — un point de terminaison public sans authentification renvoyant un code HTTP 200 avec `application/health+json` `{"status":"pass"}` une fois l'application démarrée — de sorte que les sondes HTTP simples fonctionnent sur les deux plateformes (contrairement aux applications dont les points de terminaison de santé nécessitent une authentification et forcent la désactivation d'une sonde de vivacité).

- **Sonde de démarrage (startup)** — HTTP `/rest/health`, délai initial de 30 s, période de 10 s, seuil d'échec de 30 (jusqu'à environ 300 s pour les migrations au premier démarrage).
- **Sonde de vivacité (liveness)** — HTTP `/rest/health`, délai initial de 30 s, période de 30 s, seuil d'échec de 3.

Notez que Shlink n'a **pas de page d'accueil web** — `/` renvoie 404 par conception — ne pointez donc jamais une sonde ou un test de disponibilité vers le chemin racine.

---

## 7. Stockage objet {#7-object-storage}

Aucun. Shlink conserve tout l'état — URL courtes, visites, tags, domaines, clés API — dans PostgreSQL, de sorte que `storage_buckets` est vide et qu'aucun partage NFS ou bucket GCS n'est provisionné. La durabilité provient des sauvegardes automatisées de Cloud SQL.

---

Pour la configuration spécifique à Shlink et destinée à l'utilisateur (variables par groupe, sorties et méthodes d'exploration de chaque service depuis la Console et la CLI), consultez le guide de la plateforme :
**[Shlink_CloudRun](Shlink_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Shlink sur Google Cloud Run](Shlink_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Shlink sur GKE Autopilot](Shlink_GKE.md) — cette configuration déployée sur GKE.
