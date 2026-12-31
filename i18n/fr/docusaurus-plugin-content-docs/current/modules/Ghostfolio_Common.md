---
title: "Ghostfolio Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Ghostfolio — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Ghostfolio_Common.md @ 2ea88681 sha256:c237af8cc82e -->

# Ghostfolio Common — Configuration d'application partagée {#ghostfolio-common--shared-application-configuration}

`Ghostfolio_Common` est la **couche application partagée** pour Ghostfolio. Elle n'est pas déployée seule ; à la place, elle fournit la configuration spécifique à Ghostfolio sur laquelle s'appuient à la fois [Ghostfolio_GKE](Ghostfolio_GKE.md) et [Ghostfolio_CloudRun](Ghostfolio_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface utilisateur de déploiement — mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Ghostfolio, consultez les guides de plateforme ([Ghostfolio_GKE](Ghostfolio_GKE.md), [Ghostfolio_CloudRun](Ghostfolio_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Ghostfolio_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `ACCESS_TOKEN_SALT` et `JWT_SECRET_KEY` (tous deux des chaînes aléatoires de 32 caractères) et les stocke dans **Secret Manager** | Injectés automatiquement ; récupérés via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enveloppe l'image Docker Hub officielle `ghostfolio/ghostfolio` avec un point d'entrée cloud personnalisé (reproduit la technique `Langfuse_Common`) ; effectue le build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Impose **Cloud SQL pour PostgreSQL 15** (Prisma ORM) comme le seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données, le rôle et les privilèges — AUCUN job de migration séparé, car le propre conteneur de Ghostfolio exécute les migrations Prisma à chaque démarrage | Sortie `initialization_jobs` |
| Stockage d'objets | Aucun — Ghostfolio n'a pas besoin de stockage de fichiers ou de médias en volume | Sortie `storage_buckets` (toujours `[]`) |
| Paramètres principaux | Définit `NODE_ENV=production` et le port du conteneur (3333) | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la sonde de démarrage/de vivacité par défaut ciblant `/api/v1/health` (vérifie la base de données + Redis) | § Observabilité dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais définis en texte clair et tous deux bloquent le démarrage (Ghostfolio n'a pas de valeur par défaut raisonnable pour l'un ou l'autre) :

- **`ACCESS_TOKEN_SALT`** — une chaîne aléatoire de 32 caractères. Utilisée pour hacher le « Security Token » (jeton de sécurité) avec lequel les utilisateurs se connectent. La faire pivoter après le premier démarrage invalide tous les jetons de sécurité émis précédemment — les utilisateurs concernés ne peuvent plus s'authentifier avec leur jeton existant.
- **`JWT_SECRET_KEY`** — une chaîne aléatoire de 32 caractères. Utilisée pour signer tous les JWT d'authentification émis après la connexion par jeton de sécurité. La faire pivoter invalide immédiatement toutes les sessions actives, obligeant chaque utilisateur à se reconnecter.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~access-token-salt OR name~jwt-secret-key"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Ghostfolio nécessite **PostgreSQL 15** (Prisma ORM) ; le moteur est figé et MySQL ou d'autres moteurs ne sont pas pris en charge. Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant `postgres:15-alpine` et de manière idempotente :

1. Attend que PostgreSQL soit joignable,
2. Crée (ou met à jour) le rôle applicatif avec le mot de passe généré,
3. Crée la base de données applicative si elle n'existe pas déjà,
4. Accorde tous les privilèges sur la base de données et le schéma public,
5. Signalise au Cloud SQL Auth Proxy de s'arrêter proprement (GKE).

**Contrairement à plusieurs autres modules Common, il n'y a pas de job de migration séparé.**
Le propre point d'entrée du conteneur en amont de Ghostfolio (`docker/entrypoint.sh`) exécute `prisma migrate deploy`, puis `prisma db seed`, puis démarre le serveur — le tout à chaque démarrage du conteneur, dans le même processus que l'application. Une migration échouée fait planter bruyamment le conteneur (le script en amont utilise `set -ex`) au lieu de livrer un service sain sur une base de données vide, ce qui explique pourquoi aucun job de garde/vérification supplémentaire n'est nécessaire ici (à comparer avec le modèle `twenty-verify` de Twenty).

Le job peut être relancé en toute sécurité. Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un **enveloppeur léger** `FROM ghostfolio/ghostfolio:<version>` — la même technique que `Langfuse_Common` utilise pour d'autres applications à image pré-construite.
`cloud-entrypoint.sh` s'exécute avant la propre séquence de démarrage de Ghostfolio :

- **Compose `DATABASE_URL`** à partir des variables `DB_*` injectées par le socle. La DSN de Ghostfolio est une chaîne de connexion d'autorité d'URL (`postgresql://user:pass@host:port/db?...`), de sorte que le point d'entrée n'utilise JAMAIS le chemin de socket Unix Cloud SQL (ses deux-points casseraient l'analyse de l'autorité d'URL — le même piège documenté pour Vikunja/Logto). Il se connecte toujours en TCP en utilisant `DB_IP`, en bifurquant uniquement selon que l'hôte résolu est la boucle locale (loopback) :
  - **Cloud Run** : `DB_IP` est toujours la vraie IP privée Cloud SQL → `sslmode=require`.
  - **GKE** : `DB_IP` résout vers `127.0.0.1` lorsque le sidecar cloud-sql-proxy est actif → `sslmode=disable`.
- **Associe un alias à `REDIS_AUTH` sur `REDIS_PASSWORD`** — le socle injecte toujours le secret du mot de passe Redis sous le nom codé en dur `REDIS_AUTH` (non configurable dans `App_CloudRun`/`App_GKE`), mais le propre client Redis de Ghostfolio lit `REDIS_PASSWORD` (`apps/api/src/helper/redis.helper.ts`). `REDIS_HOST` et `REDIS_PORT` ne nécessitent aucun alias.
- **Délègue à la propre CMD de l'image de base** (`/ghostfolio/entrypoint.sh`) via `exec "$@"` — cela exécute la migration Prisma, le remplissage (seed) et le démarrage du serveur, ce qui correspond au comportement exact de l'image non enveloppée. Le Dockerfile redéclare explicitement cette `CMD` — un `ENTRYPOINT` personnalisé nu sans `CMD` correspondant la supprimerait silencieusement.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Ghostfolio_Common` établit l'environnement Ghostfolio de référence :

- **`NODE_ENV = "production"`**.
- **`container_port = 3333`** — `DEFAULT_PORT` de Ghostfolio (`libs/common/src/lib/config.ts`) ; l'application écoute sur `0.0.0.0` (`DEFAULT_HOST`) par défaut, de sorte qu'aucune surcharge d'hôte n'est nécessaire.
- **Redis est requis, et non optionnel** — `enable_redis` doit être transmis inconditionnellement depuis les modules Application ; subordonner cette transmission à `redis_host != ""` supprimerait l'injection de secours Redis NFS-IP de la plateforme et laisserait `REDIS_HOST` non défini.
- **Pas de câblage `STORAGE_TYPE`/GCS** — Ghostfolio n'a pas besoin de stockage de fichiers ou de médias en volume.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `GET /api/v1/health` — le propre contrôleur de santé de Ghostfolio (`apps/api/src/app/health/health.controller.ts`) vérifie à la fois les connexions à la **base de données** et à **Redis** et renvoie `503` jusqu'à ce que les deux soient saines, servant ainsi de véritable sas de disponibilité (readiness) plutôt que de simple test de vivacité.

- **Sonde de démarrage (startup probe)** : HTTP, délai initial de 30 s, période de 10 s, seuil de 12 échecs (~2 minutes au total).
- **Sonde de vivacité (liveness probe)** : HTTP, délai initial de 30 s, période de 30 s, seuil de 3 échecs.

---

## 7. Stockage d'objets {#7-object-storage}

Aucun. Ghostfolio n'a pas besoin de stockage de fichiers ou de médias en volume — `storage_buckets` est toujours `[]`.

```bash
gcloud storage buckets list --project "$PROJECT"   # will not show a Ghostfolio-specific bucket
```

---

Pour la configuration spécifique à Ghostfolio et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Ghostfolio_GKE](Ghostfolio_GKE.md)** et **[Ghostfolio_CloudRun](Ghostfolio_CloudRun.md)**.

## Guides associés {#related-guides}

- [Ghostfolio sur Google Cloud Run](Ghostfolio_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Ghostfolio sur GKE Autopilot](Ghostfolio_GKE.md) — cette configuration déployée sur GKE.
