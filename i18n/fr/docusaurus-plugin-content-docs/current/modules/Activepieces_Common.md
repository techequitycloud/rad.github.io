---
title: "Activepieces Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Activepieces — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Activepieces_Common.md @ 2ea88681 sha256:295c4747691d -->

# Activepieces Common — Configuration d'application partagée {#activepieces-common--shared-application-configuration}

`Activepieces_Common` est la **couche application partagée** pour Activepieces. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Activepieces sur laquelle s'appuient à la fois [Activepieces_GKE](Activepieces_GKE.md) et [Activepieces_CloudRun](Activepieces_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas d'entrées d'interface de déploiement qui lui soient propres —, mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Activepieces, consultez les guides de plateforme ([Activepieces_GKE](Activepieces_GKE.md), [Activepieces_CloudRun](Activepieces_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Activepieces_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `AP_ENCRYPTION_KEY` (hexadécimal de 32 caractères) et `AP_JWT_SECRET` (alphanumérique de 32 caractères) et les stocke dans **Secret Manager** | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe l'image officielle `activepieces/activepieces` avec un script d'entrypoint personnalisé ; effectue le build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, l'utilisateur, les privilèges et installe `pgvector` | Sortie `initialization_jobs` |
| Stockage objets | Déclare le bucket de données **Cloud Storage** | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement Activepieces de base : mode file d'attente, port, télémétrie, mode d'exécution, premier administrateur | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage/de vivacité par défaut ciblant `/api/v1/flags` | § Observabilité dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais définis en texte clair et ne doivent jamais être modifiés après le premier déploiement :

- **`AP_ENCRYPTION_KEY`** — une chaîne hexadécimale de 32 caractères dérivée de 16 octets aléatoires. Utilisée par Activepieces pour chiffrer tous les identifiants de connexion stockés et les secrets des étapes de flux. La faire pivoter après le premier démarrage corrompt définitivement tous les identifiants stockés ; ils ne peuvent plus être déchiffrés et doivent être saisis à nouveau pour chaque intégration.
- **`AP_JWT_SECRET`** — une chaîne alphanumérique aléatoire de 32 caractères. Utilisée pour signer tous les jetons de session utilisateur. La faire pivoter invalide immédiatement toutes les sessions actives, obligeant chaque utilisateur à se déconnecter et à s'authentifier à nouveau.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~encryption-key OR name~jwt-secret"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Activepieces nécessite **PostgreSQL 15** ; le moteur est fixe et MySQL ou d'autres moteurs ne sont pas pris en charge. Lors du premier déploiement, un job ponctuel (`db-init`) s'exécute en utilisant `postgres:15-alpine` et effectue de manière idempotente les actions suivantes :

1. Détecte le socket Unix Cloud SQL Auth Proxy et l'associe pour l'accès `psql`,
2. Attend que PostgreSQL soit accessible,
3. Crée (ou met à jour) l'utilisateur de l'application avec le mot de passe généré,
4. Crée (ou reconfigure) la base de données de l'application avec cet utilisateur comme propriétaire,
5. Accorde tous les privilèges sur la base de données et le schéma public,
6. Installe l'extension `pgvector` (`CREATE EXTENSION IF NOT EXISTS vector`) en tant que superutilisateur — requis pour les pièces de flux propulsées par l'IA qui utilisent la recherche par similarité vectorielle,
7. Indique au Cloud SQL Auth Proxy de s'arrêter proprement.

Le job peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

L'image personnalisée enrobe `activepieces/activepieces:<version>` avec un entrypoint de script shell léger (`entrypoint.sh`) qui s'exécute avant le démarrage du serveur Node.js :

- **Associe `DB_*` à `AP_POSTGRES_*`** — la plateforme injecte les variables standard `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` ; l'entrypoint les traduit au moment de l'exécution en variables natives d'Activepieces `AP_POSTGRES_HOST`, `AP_POSTGRES_DATABASE`, `AP_POSTGRES_USERNAME`, `AP_POSTGRES_PASSWORD`.
- **Construit `AP_REDIS_URL`** — lorsque Redis est activé, construit l'URL de connexion Redis à partir de `QUEUE_BULL_REDIS_HOST`, `QUEUE_BULL_REDIS_PORT` et éventuellement `QUEUE_BULL_REDIS_PASSWORD`.
- **Met à jour `AP_FRONTEND_URL` / `AP_WEBHOOK_URL_PREFIX`** — sur Cloud Run, remplace les deux par l'URL `CLOUDRUN_SERVICE_URL` réelle injectée au moment de l'exécution, corrigeant toute URL prédite obsolète du plan et garantissant que les webhooks et les redirections OAuth utilisent toujours l'adresse réelle du service.
- **Localise et lance le serveur** — recherche `main.js` sous le chemin d'installation d'Activepieces et le lance en tant que PID 1 avec `exec bun <entry>` lorsque `bun` est présent (Activepieces 0.35+), sinon `exec node <entry>`.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Activepieces_Common` établit l'environnement Activepieces de base afin que l'application démarre correctement lors du premier lancement :

- **Mode file d'attente (Queue mode)** — `AP_QUEUE_MODE = "MEMORY"` par défaut ; bascule sur `"REDIS"` lorsque Redis est activé via les paramètres de déploiement de la plateforme.
- **Port** — `AP_PORT = "8080"` ; `AP_POSTGRES_PORT = "5432"`.
- **Environnement** — `AP_ENVIRONMENT = "prod"` (Activepieces n'accepte que `prod`, `dev` ou `test`).
- **Télémétrie** — `AP_TELEMETRY_ENABLED = "false"` (désactivée par défaut ; aucune donnée envoyée au cloud Activepieces).
- **Mode d'exécution** — `AP_EXECUTION_MODE = "UNSANDBOXED"` avec `AP_SANDBOX_TYPE = "NO_SANDBOX"`, requis car Cloud Run et GKE ne prennent pas en charge le bac à sable de conteneur privilégié que requiert le mode bac à sable d'Activepieces.
- **Premier administrateur** — le script de démarrage crée `admin_email` avec un mot de passe généré sur un site ne comportant aucun compte, avant que le serveur web ne démarre. Les comptes ultérieurs nécessitent une invitation ; `AP_SIGN_UP_ENABLED` ne fait rien dans les versions actuelles.
- **Worker** — le script de démarrage exécute la propre commande de démarrage de l'image, qui lance le serveur web et le worker qui exécute les flux.

Ajustements spécifiques à la plateforme traités ici :

- **Cloud Run** définit en outre `AP_FRONTEND_URL` et `AP_WEBHOOK_URL_PREFIX` à partir de l'URL de service prédite au moment du plan ; l'entrypoint les corrige au moment de l'exécution à partir de `CLOUDRUN_SERVICE_URL`.
- **GKE** définit ces URLs sur l'URL du service de cluster interne (`http://<name>.<namespace>.svc.cluster.local`) ; elles doivent être mises à jour vers l'URL du LoadBalancer externe ou du domaine personnalisé via `environment_variables` une fois que l'IP externe est connue.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `/api/v1/flags` — l'endpoint de l'API des indicateurs Activepieces qui ne répond qu'une fois que le serveur est entièrement initialisé et connecté à PostgreSQL. Une fenêtre de démarrage généreuse permet d'accueillir les migrations de base de données qui s'exécutent au premier démarrage.

- **Cloud Run** utilise des sondes HTTP ciblant `/api/v1/flags` avec un délai initial de 120 secondes et une fenêtre de 10 réessais (soit au total environ 420 secondes après le délai) — ce qui suffit pour les migrations du premier démarrage sur des instances Cloud SQL typiques.
- **GKE** utilise également des sondes HTTP ciblant `/` par défaut avec un délai initial de 60 secondes ; pensez à configurer `path = "/api/v1/flags"` pour une signalisation de santé plus précise.

---

## 7. Stockage objets {#7-object-storage}

Un bucket de données **Cloud Storage** dédié est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Activepieces destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Activepieces_GKE](Activepieces_GKE.md)** et **[Activepieces_CloudRun](Activepieces_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Activepieces sur Google Cloud Run](Activepieces_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Activepieces sur GKE Autopilot](Activepieces_GKE.md) — cette configuration déployée sur GKE.
