---
title: "ToolJet Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module ToolJet — paramètres au niveau de l'application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/ToolJet_Common.md @ 2ea88681 sha256:e8856b65783e -->

# ToolJet Common — Configuration partagée de l'application {#tooljet-common--shared-application-configuration}

`ToolJet_Common` est la **couche d'application partagée** pour ToolJet. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à ToolJet sur laquelle [ToolJet_GKE](ToolJet_GKE.md) et [ToolJet_CloudRun](ToolJet_CloudRun.md) s'appuient, afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche (elle ne possède aucune entrée d'interface utilisateur de déploiement), mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement ToolJet, consultez les guides de plateforme ([ToolJet_GKE](ToolJet_GKE.md), [ToolJet_CloudRun](ToolJet_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par ToolJet_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `SECRET_KEY_BASE`, `LOCKBOX_MASTER_KEY` (64 caractères hexadécimaux) et `PGRST_JWT_SECRET` et les stocke dans **Secret Manager** | Injectés automatiquement ; récupérables via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe l'image officielle `tooljet/tooljet-ce` avec un `cloud-entrypoint.sh` personnalisé ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | § Database dans les guides de plateforme |
| Deux bases de données | Définit le job `db-init` du premier déploiement qui crée la base de données de métadonnées **ainsi que** la seconde « ToolJet Database », accorde le rôle partagé `CREATEROLE` et réinitialise le schéma `postgrest` | Sortie `initialization_jobs` |
| Stockage objets | Ne déclare **aucun** bucket de données — ToolJet stocke les applications, les sources de données et les imports dans PostgreSQL | Sortie `storage_buckets` (`[]`) |
| Paramètres de base | Définit l'environnement ToolJet de base : `SERVE_CLIENT`, port 80, `TOOLJET_DB`, état des inscriptions, télémétrie | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Déclare un chemin de sonde de démarrage/vivacité par défaut de `/api/health`, mais `ToolJet_CloudRun` et `ToolJet_GKE` transmettent toujours explicitement leurs propres variables `startup_probe`/`liveness_probe` (par défaut `path = "/"`) dans cet appel de module, de sorte que cette valeur par défaut au niveau de Common n'est jamais utilisée en pratique | § Observabilité dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Trois secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais définis en clair et **ne doivent jamais être modifiés après le premier déploiement**. Ils sont générés avec `random_bytes` (dont la sortie `.hex` est de l'hexadécimal valide — un `random_password` émettrait des caractères alphanumériques non hexadécimaux et `LOCKBOX_MASTER_KEY` échouerait à la validation `\h{64}` de ToolJet) :

- **`SECRET_KEY_BASE`** — 64 octets aléatoires restitués sous forme de 128 caractères hexadécimaux. Signe les sessions utilisateur et les cookies. Sa rotation après le premier démarrage invalide toutes les sessions actives, obligeant chaque utilisateur à se reconnecter.
- **`LOCKBOX_MASTER_KEY`** — 32 octets aléatoires restitués sous forme d'exactement 64 caractères hexadécimaux (ToolJet exige cette longueur). Lockbox de ToolJet chiffre **tous les identifiants de source de données stockés** et les autres secrets au repos avec cette clé. Sa rotation rend tout identifiant de source de données stocké indéchiffrable — chaque connexion doit être saisie à nouveau.
- **`PGRST_JWT_SECRET`** — 32 octets aléatoires restitués sous forme de 64 caractères hexadécimaux. Signe les JWT PostgREST internes utilisés par la fonctionnalité ToolJet Database. Sa rotation perturbe la couche de requête de ToolJet Database jusqu'au redémarrage de chaque instance.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" \
  --filter="name~secret-key-base OR name~lockbox-master-key OR name~pgrst-jwt-secret"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et amorçage {#3-database-engine-and-bootstrap}

ToolJet nécessite **PostgreSQL 15** ; le moteur est figé et MySQL ou d'autres moteurs ne sont pas pris en charge. ToolJet utilise **deux bases de données sur la même instance Cloud SQL** :

1. la **base de données de métadonnées** — applications, configurations de sources de données, utilisateurs, espaces de travail, sessions ; et
2. la **ToolJet Database** — la base de données low-code intégrée, exposée aux requêtes des applications via **PostgREST**, que chaque wrapper déploie aux côtés de l'application (un sidecar sur Cloud Run, un Deployment `additional_services` sur GKE). Les wrappers la nomment `<service_name>_tjdb` (les tirets sont remplacés par des underscores), de sorte que les déploiements partageant une instance Cloud SQL ne la partagent jamais ; `tooljet_db` est uniquement la valeur par défaut autonome de ce module.

Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant `postgres:15-alpine` et de manière idempotente :

1. Détecte le socket Unix Cloud SQL Auth Proxy (ou bascule sur l'IP privée) et attend que PostgreSQL soit joignable,
2. Crée (ou met à jour) le rôle d'application partagé **avec l'attribut `CREATEROLE`** — la création d'espace de travail par ToolJet exécute `CREATE ROLE` pour un accès PostgREST par espace de travail et échoue avec l'erreur *permission denied to create role* sans cela (`CREATEROLE` est un attribut de rôle et non un privilège accordable — l'appartenance à `cloudsqlsuperuser` ne le confère pas),
3. Crée **les deux** bases de données si elles sont absentes et accorde tous les privilèges sur chaque base de données et son schéma `public`,
4. Accorde `cloudsqlsuperuser` au rôle de l'application afin que ToolJet puisse gérer l'extension `pgcrypto`, et pré-crée `pgcrypto` sur les deux bases de données par mesure de précaution,
5. **Vérifie le schéma `postgrest`** sur les deux bases de données. La phase de `reconfigurePostgrest` au démarrage de ToolJet exécute `GRANT`/`CREATE FUNCTION` en tant qu'utilisateur de l'application, ce qui échoue `permission denied for schema postgrest` si un élément de ce schéma appartient à `postgres`. Lorsque tout appartient à l'utilisateur de l'application, il est conservé, car ToolJet ne le remplit qu'au démarrage ; sinon, il est supprimé et recréé, propriété de l'application. Les tables utilisateur se trouvent dans `public` et ne sont pas touchées,
6. Signale au Cloud SQL Auth Proxy de s'arrêter proprement.

Le job peut être relancé en toute sécurité. Inspectez directement les bases de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un wrapper léger `FROM tooljet/tooljet-ce:<version>` — l'ARG du Dockerfile est **`TOOLJET_VERSION`** (et non le générique `APP_VERSION`, que le socle injecte et qui écraserait cette valeur). Son `cloud-entrypoint.sh` s'exécute avant le démarrage du serveur NestJS :

- **Mappe `DB_*` vers les variables discrètes `PG_*` / `TOOLJET_DB_*` de ToolJet** — la plateforme injecte les variables standard `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` ; le point d'entrée les traduit en `PG_HOST`/`PG_PORT`/`PG_USER`/`PG_PASS`/`PG_DB` (base de données de métadonnées) et les variables `TOOLJET_DB_*` correspondantes (seconde base de données). node-pg accepte un **répertoire** de sockets Cloud SQL comme hôte, de sorte que le socket fonctionne tel quel.
- **Compose `PGRST_DB_URI` en toute sécurité** — le DSN de PostgREST est une URL `user:pass@HOST`, qui ne peut pas contenir de répertoire de sockets (ses deux-points corrompent l'analyse de l'URL). Le point d'entrée se bifurque selon la forme de l'hôte : répertoire de sockets → format libpq `?host=`, `127.0.0.1` (proxy GKE) → bouclage simple (loopback), IP privée → `sslmode=require`. Le mot de passe est encodé en URL.
- **Transmet Redis** — lit directement `REDIS_HOST` / `REDIS_PORT` / `REDIS_AUTH` injectés par le socle dans la configuration BullMQ de ToolJet.
- **Définit les valeurs par défaut de `TOOLJET_HOST` et `PORT`** — `TOOLJET_HOST` (qui pilote les liens générés et les URI de redirection OAuth) prend par défaut l'URL du service calculée ; `PORT` prend par défaut `80` afin que les pods GKE lient le port attendu par le Service et les sondes (Cloud Run injecte lui-même `PORT`).
- **Exécute les migrations, puis lance le serveur** — `npm run db:migrate:prod` (TypeORM `migration:run` pour les deux sources de données) s'exécute **avant** d'exécuter la commande de démarrage standard de ToolJet via `exec`. La commande `start:prod` de ToolJet est littéralement `node dist/src/main` et n'effectue **pas** de migration ; sans cette étape, la base de données de métadonnées reste vide et chaque action s'appuyant sur la base de données échoue avec l'erreur `relation "user_sessions" does not exist`. L'étape est idempotente (TypeORM enregistre les migrations appliquées).

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

`ToolJet_Common` établit l'environnement ToolJet de base afin que l'application démarre correctement lors du premier lancement :

- **Mode de service** — `SERVE_CLIENT = "true"` : le client React compilé est servi par le même processus NestJS, il n'y a donc pas de service nginx ou client séparé. Le conteneur unique écoute sur le **port 80**.
- **Nom de la ToolJet Database** — `TOOLJET_DB = var.tooljet_db_name` nomme la seconde base de données que le job `db-init` crée et que PostgREST dessert. Les deux wrappers transmettent une valeur `<service_name>_tjdb` propre à l'application ; la valeur par défaut `tooljet_db` n'est jamais utilisée par eux.
- **Environnement** — `NODE_ENV = "production"`.
- **Inscription (Sign-up)** — `DISABLE_SIGNUPS = "true"` par défaut. Une installation fraîche n'est pas ouverte à l'enregistrement en libre-service ; les opérateurs modifient ce paramètre après avoir créé le premier administrateur.
- **Vérification des mises à jour** — `CHECK_FOR_UPDATES = "false"`.

Ajustements spécifiques à la plateforme gérés par le point d'entrée :

- **Cloud Run** reçoit automatiquement `PORT` (= `container_port` = 80) ; la valeur par défaut du point d'entrée `PORT` n'a aucun effet ici.
- **GKE** ne reçoit **pas** d'injection `PORT`, c'est donc la valeur par défaut du point d'entrée `80` qui force le pod à lier le port du Service et de la sonde au lieu de la valeur par défaut intégrée de ToolJet (3000).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

`ToolJet_Common` déclare ses propres valeurs par défaut pour les variables `startup_probe`/`liveness_probe` ciblant **`/api/health`** — l'endpoint de santé ToolJet public et non authentifié (la surface `/api/*` nécessite par ailleurs une authentification). En pratique, cette valeur par défaut au niveau de Common n'est jamais utilisée : `ToolJet_CloudRun` et `ToolJet_GKE` transmettent toujours explicitement leurs propres variables `startup_probe`/`liveness_probe` dans l'appel du module `ToolJet_Common`, et ces variables au niveau de la plateforme définissent par défaut le chemin de la sonde `path` à **`/`** à la place. La sonde de démarrage utilise un **budget généreux (30 × 15 s)** pour absorber les migrations TypeORM qui s'exécutent au premier démarrage avant que le serveur ne commence à écouter.

- **Cloud Run** — Sonde de démarrage HTTP sur `/` par défaut, délai initial de 60 s, période de 15 s, 30 échecs ; vivacité sur `/` par défaut, période de 30 s. Remplacez `startup_probe`/`liveness_probe` `path` par `/api/health` si vous préférez.
- **GKE** — Les mêmes sondes par défaut `/`, avec la sonde de démarrage de l'infrastructure App_GKE qui absorbe le temps de planification et le démarrage du sidecar Auth-Proxy.

---

## 7. Stockage objets {#7-object-storage}

`ToolJet_Common` ne déclare **aucun** bucket de données Cloud Storage (`storage_buckets = []`).
ToolJet stocke les définitions d'applications, les configurations de sources de données et les fichiers importés dans PostgreSQL, de sorte que le conteneur est sans état. Des buckets supplémentaires ou des volumes GCS Fuse peuvent toujours être déclarés par plateforme via `storage_buckets` / `gcs_volumes` si nécessaire.

---

Pour la configuration spécifique à ToolJet et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[ToolJet_GKE](ToolJet_GKE.md)** et **[ToolJet_CloudRun](ToolJet_CloudRun.md)**.

## Guides associés {#related-guides}

- [ToolJet sur Google Cloud Run](ToolJet_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [ToolJet sur GKE Autopilot](ToolJet_GKE.md) — cette configuration déployée sur GKE.
