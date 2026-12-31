---
title: "EvolutionAPI Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module EvolutionAPI — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/EvolutionAPI_Common.md @ 2ea88681 sha256:4b426eba9350 -->

# EvolutionAPI Common — Configuration partagée de l'application {#evolutionapi-common--shared-application-configuration}

`EvolutionAPI_Common` est la **couche application partagée** pour Evolution API. Elle n'est
pas déployée de manière isolée ; elle fournit plutôt la configuration spécifique à Evolution API
sur laquelle s'appuient à la fois [EvolutionAPI_GKE](EvolutionAPI_GKE.md) et
[EvolutionAPI_CloudRun](EvolutionAPI_CloudRun.md), afin que les deux variantes de plateforme
se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais cette couche
directement — elle ne possède aucune entrée d'UI de déploiement propre — mais comprendre ce qu'elle
fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Evolution API est une passerelle WhatsApp Business API Node.js (construite sur la bibliothèque
Baileys) qui expose une API REST et une interface utilisateur de gestion (manager UI) pour provisionner des
instances WhatsApp, envoyer/recevoir des messages et connecter des webhooks à d'autres systèmes.

Pour l'infrastructure qui provisionne et exécute réellement Evolution API, consultez les guides de
plateforme ([EvolutionAPI_GKE](EvolutionAPI_GKE.md),
[EvolutionAPI_CloudRun](EvolutionAPI_CloudRun.md)) et les guides de socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par EvolutionAPI_Common | Où cela apparaît |
|---|---|---|
| Secret cryptographique | Génère le paramètre global `AUTHENTICATION_API_KEY` (32 caractères) et le stocke dans **Secret Manager** | Injecté automatiquement en tant que variable d'environnement secrète ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enveloppe `evoapicloud/evolution-api` avec un point d'entrée cloud personnalisé ; compile via Cloud Build et met en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Impose **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge (Evolution API utilise Prisma) | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges ; les migrations Prisma s'exécutent au démarrage du conteneur | Sortie `initialization_jobs` |
| Cache | Active le backend de cache **Redis** (`CACHE_REDIS_URI`), assemblé par le point d'entrée à partir du paramètre `REDIS_HOST` injecté | §Redis dans les guides de plateforme |
| Stockage d'objets | Déclare un compartiment de données **Cloud Storage** | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement de base d'Evolution API : type/port de serveur, indicateurs d'enregistrement en base de données, préfixe de cache, mode d'authentification par clé API | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de démarrage, de vivacité (liveness) et de disponibilité (readiness) par défaut ciblant le chemin racine `/` | §Observability dans les guides de plateforme |

---

## 2. Secret cryptographique dans Secret Manager {#2-cryptographic-secret-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini
en clair et ne doit jamais être modifié après le premier déploiement :

- **`AUTHENTICATION_API_KEY`** — une chaîne aléatoire de 32 caractères stockée en tant que
  `secret-<resource-prefix>-<app>-api-key`. Il s'agit de la **clé API d'administration globale**
  d'Evolution API. Chaque appel d'administration et chaque appel de gestion d'instance s'authentifient avec
  celle-ci. Elle doit être **stable d'un redémarrage à l'autre et identique pour chaque réplica et job
  d'initialisation** — si elle est pivotée, les instances WhatsApp déjà provisionnées
  deviennent inaccessibles et toute intégration conservant encore l'ancienne clé commence à renvoyer `401`.
  Le module Common la génère donc une seule fois et l'injecte en tant que variable d'environnement secrète,
  plutôt que d'en créer une nouvelle par révision.

Récupérez la clé après le déploiement :

```bash
# List the API-key secret for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~api-key"

# Read the current value (this is the key your API clients send as `apikey`):
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son
nom de secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Evolution API nécessite **PostgreSQL 15** ; le moteur est figé et MySQL ou d'autres
moteurs ne sont pas pris en charge. Lors du premier déploiement, un job unique (`db-init`) s'exécute
en utilisant `postgres:15-alpine` et réalise de manière idempotente les actions suivantes :

1. Résout l'hôte Cloud SQL — le répertoire de socket Unix Auth Proxy sur Cloud Run,
   ou l'hôte TCP proxy sur GKE (avec repli sur l'IP privée `DB_IP` si non défini),
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour) le rôle applicatif `evolution` avec `LOGIN CREATEDB` et
   le mot de passe généré,
4. Crée la base de données `evolution` si elle n'existe pas déjà,
5. Accorde tous les privilèges sur la base de données et le schéma `public` à l'utilisateur de l'application et
   le définit comme **propriétaire du schéma `public`** (Postgres 15 l'exige pour que Prisma
   puisse créer/modifier des objets sans `permission denied for schema public`),
6. Signale au sidecar Cloud SQL Auth Proxy de s'arrêter (`/quitquitquit`) afin que le pod du Job
   se termine.

Le job crée uniquement la base de données et le rôle — **le schéma et les tables sont créés par
les migrations Prisma qui s'exécutent au démarrage du conteneur** (`deploy_database.sh` →
`prisma migrate deploy`), et non par ce job. Il est possible de réexécuter le job sans risque. Inspectez la
base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données (`evolution`) et de l'utilisateur (`evolution`) figurent dans les sorties
de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un conteneur léger construit `FROM evoapicloud/evolution-api:<version>`.
L'espace de noms Docker Hub en amont `atendai/evolution-api` est désormais restreint (les
extractions anonymes renvoient `401`), le build utilise donc l'espace de noms
publiquement extractible `evoapicloud`, qui comporte les mêmes tags de version
(`v2.1.1`, `v2.2.3`, `latest`, etc.). Un argument de build dédié
(`EVOLUTIONAPI_VERSION`) épingle le tag de base — et **non** le tag générique
`APP_VERSION`, que le socle injecte et qui écraserait autrement la valeur définie
par `application_version`. Lorsque `application_version = "latest"`, l'argument de build
correspond à un tag `v2.1.1` épinglé.

Un point d'entrée shell léger (`cloud-entrypoint.sh`) s'exécute avant le démarrage du serveur Node.js :

- **Assemble `DATABASE_CONNECTION_URI`** (une URL Prisma/`postgres://`) à partir des
  variables `DB_*` injectées par le socle, en se ramifiant selon l'hôte résolu :
  - **Cloud Run** — `DB_HOST` est un *répertoire* de sockets Cloud SQL, le socket est
    donc transmis comme paramètre de requête `?host=` (`sslmode=disable` ; l'Auth Proxy
    termine le TLS). Les deux-points du socket casseraient l'autorité de l'URL, ils ne vont donc jamais
    dans l'emplacement `host:port`.
  - **GKE** — le sidecar cloud-sql-proxy écoute sur `127.0.0.1`, c'est donc du TCP standard
    avec `sslmode=disable`.
  - **IP privée directe** — `sslmode=require` (Cloud SQL rejette le TCP en IP privée non chiffré).
    Le mot de passe de la base de données est encodé pour URL avant d'être inséré dans l'URL.
- **Assemble `CACHE_REDIS_URI`** à partir des paramètres `REDIS_HOST`/`REDIS_PORT`
  injectés (index de base de données Redis `6`), éventuellement avec `REDIS_AUTH`.
- **Définit par défaut `SERVER_URL`** sur l'URL de service publique (`CLOUDRUN_SERVICE_URL` /
  `GKE_SERVICE_URL`) — Evolution API l'intègre dans les URL de codes QR et de rappels de webhooks.
- **Attend le socket Cloud SQL Auth Proxy** (jusqu'à environ 120 s) avant de passer la main,
  car la migration au démarrage de Prisma échoue brutalement si la base de données n'est pas encore joignable — ce qui
  laisserait le port 8080 libre et bloquerait la sonde de démarrage sans aucun log d'application.
- **Exécute la commande de démarrage propre de l'image** — lance le script de migration Prisma sous forme
  de sous-processus (de sorte qu'un échec transitoire de migration ne puisse pas tuer le shell parent) puis
  `npm run start:prod`.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`EvolutionAPI_Common` établit l'environnement de base d'Evolution API afin que
l'application démarre correctement lors du premier lancement :

- **Serveur** — `SERVER_TYPE = "http"`, `SERVER_PORT = "8080"`.
- **Base de données (Prisma)** — `DATABASE_ENABLED = "true"`,
  `DATABASE_PROVIDER = "postgresql"`, `DATABASE_CONNECTION_CLIENT_NAME = "evolution"`,
  et les indicateurs `DATABASE_SAVE_DATA_*` (instances, nouveaux messages, mises à jour de messages,
  contacts, chats) sont tous à `"true"` pour que l'historique des messages et l'état des instances persistent dans
  PostgreSQL. L'URI de connexion elle-même est construite par le point d'entrée.
- **Cache (Redis)** — `CACHE_REDIS_ENABLED = "true"`,
  `CACHE_REDIS_PREFIX_KEY = "evolution"`, `CACHE_REDIS_SAVE_INSTANCES = "true"`,
  `CACHE_LOCAL_ENABLED = "false"`. Le paramètre `CACHE_REDIS_URI` est construit par le point d'entrée.
- **Authentification** — `AUTHENTICATION_TYPE = "apikey"` ; la clé est injectée depuis Secret Manager
  en tant que `AUTHENTICATION_API_KEY`.
- **Journaux** — `LOG_LEVEL = "ERROR"`, `LOG_COLOR = "false"`.

Aucune extension PostgreSQL ni aucun plugin MySQL ne sont requis — les migrations Prisma
d'Evolution API utilisent uniquement le schéma standard `public`.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut de démarrage, de vivacité (liveness) et de disponibilité (readiness) ciblent le chemin racine **`/`** —
Evolution API y sert une réponse de statut/accueil non authentifiée une fois que le serveur
est opérationnel, ce qui en fait un bon signal de vivacité non authentifié (l'interface de gestion `/manager` et tous
les points de terminaison `/instance/*` nécessitent la clé API). Une fenêtre de démarrage généreuse permet de
prendre en compte les migrations Prisma qui s'exécutent au premier démarrage.

- **Démarrage (Startup)** — HTTP `/` avec un délai initial de 60 secondes et une fenêtre de 30 essais
  (période de 15 s) — suffisant pour les migrations Prisma du premier démarrage sur une instance Cloud SQL
  neuve.
- **Vivacité (Liveness)** — HTTP `/` avec un délai initial de 60 secondes et une période de 30 secondes.
- **Disponibilité (Readiness)** — HTTP `/` avec un délai initial de 30 secondes et une période de 10 secondes.

---

## 7. Stockage d'objets {#7-object-storage}

Un compartiment de données **Cloud Storage** dédié (`name_suffix = "storage"`, classe STANDARD,
prévention de l'accès public activée) est déclaré ici et provisionné par le socle,
qui accorde également l'accès au compte de service de la charge de travail. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Evolution API et orientée utilisateur (variables par groupe,
sorties et instructions pour explorer chaque service depuis la Console et la CLI), consultez les guides de
plateforme : **[EvolutionAPI_GKE](EvolutionAPI_GKE.md)** et
**[EvolutionAPI_CloudRun](EvolutionAPI_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [EvolutionAPI sur Google Cloud Run](EvolutionAPI_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [EvolutionAPI sur GKE Autopilot](EvolutionAPI_GKE.md) — cette configuration déployée sur GKE.
