---
title: "Outline Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Outline — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Outline_Common.md @ 2ea88681 sha256:c3aa454463da -->

# Outline Common — Configuration partagée de l'application {#outline-common--shared-application-configuration}

`Outline_Common` est la **couche application partagée** d'Outline. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Outline sur laquelle s'appuient à la fois [Outline_GKE](Outline_GKE.md) et [Outline_CloudRun](Outline_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Outline, consultez les guides de plateforme ([Outline_GKE](Outline_GKE.md), [Outline_CloudRun](Outline_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Outline_Common | Où cela apparaît |
|---|---|---|
| Image conteneur | Build personnalisé issu de `outlinewiki/outline` qui ajoute `bash`, `postgresql-client`, yarn 4 épinglé par Corepack, et l'entrypoint de la plateforme | Sortie `container_image` du déploiement de la plateforme |
| Entrypoint personnalisé | Assemble `DATABASE_URL`, `REDIS_URL` et `URL` à partir des variables injectées par la plateforme, attend PostgreSQL, exécute les migrations Sequelize, puis lance le serveur | Comportement de l'application dans les guides de plateforme |
| Secrets de l'application | Crée `SECRET_KEY` et `UTILS_SECRET` (64 caractères hexadécimaux chacun) dans **Secret Manager** | Sorties `secret_ids` / `secret_values`, injectées dans le conteneur |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** avec l'extension `pg_trgm` activée | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job `db-init` (`postgres:15-alpine`) qui crée la base de données et l'utilisateur de manière idempotente | Sortie `initialization_jobs` |
| Stockage objets | Déclare un bucket **Cloud Storage** (suffixe `storage`) | Sortie `storage_buckets` |
| Environnement de base | `FILE_STORAGE=local` sur le chemin NFS, `FORCE_HTTPS=false`, `PGSSLMODE=disable` et des espaces réservés d'authentification `OIDC_*` vides | Environnement du conteneur en cours d'exécution |
| Tests de santé | Transmet les valeurs par défaut des variantes pour les sondes de démarrage et de vivacité HTTP `/` | §Observability dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Outline nécessite deux secrets aléatoires, générés exactement de la manière recommandée en amont (`openssl rand -hex 32` — 32 octets, 64 caractères hexadécimaux) :

- `secret-<prefix>-<app>-secret-key` → **`SECRET_KEY`** — chiffre les cookies et les données sensibles au repos.
- `secret-<prefix>-<app>-utils-secret` → **`UTILS_SECRET`** — authentification des API internes / utilitaires.

Les deux sont créés ici et exposés via la sortie `secret_ids`, que les variantes de plateforme fusionnent dans le `module_secret_env_vars` du socle afin que les valeurs soient injectées en tant que variables d'environnement adossées à des secrets (références de secrets Cloud Run ; un Secret Kubernetes matérialisé sur GKE via `secret_values`). Le mot de passe de la base de données est un troisième secret, créé par le socle lui-même.

```bash
gcloud secrets list --project "$PROJECT" --filter="name~outline"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Ces valeurs sont effectivement immuables — régénérer `SECRET_KEY` invalide les sessions existantes et les données chiffrées.

---

## 3. Image conteneur et entrypoint personnalisé {#3-container-image-and-custom-entrypoint}

`Outline_Common` construit une image personnalisée à partir de l'image officielle `outlinewiki/outline` de Docker Hub via Cloud Build (`image_source = "custom"`). Le Dockerfile installe `bash` et `postgresql-client` (nécessaires à l'entrypoint), intègre **yarn 4** activé par Corepack dans un répertoire `COREPACK_HOME` accessible à tous (le yarn 1.x global de l'image de base refuse de s'exécuter dans le projet yarn 4 d'Outline), pré-crée le répertoire de téléversement persistant `/var/lib/outline/data`, et installe `/scripts/entrypoint.sh` avant de repasser à l'utilisateur non privilégié `nodejs`.

L'entrypoint effectue ces actions à chaque démarrage du conteneur :

1. **Assemblage `DATABASE_URL`.** Construit la chaîne de connexion Sequelize à partir de `DB_USER`, `DB_PASSWORD` (encodé en URL), `DB_HOST`, `DB_NAME` et `DB_PORT` injectés par la plateforme. Lorsque `DB_HOST` commence par `/`, il utilise le format de socket node-pg (`?host=/cloudsql/…&sslmode=disable` — le socket du proxy d'authentification Cloud SQL sur Cloud Run) ; `127.0.0.1` (le sidecar proxy GKE) et les formats directs en IP privée sont également pris en charge. Un paramètre `DATABASE_URL` explicite est prioritaire mais ne devrait jamais être nécessaire.
2. **Assemblage `REDIS_URL`.** Utilise le `REDIS_URL` injecté par le socle lorsqu'il est présent ; sinon, en construit un à partir de `REDIS_HOST`/`REDIS_PORT`, en se repliant sur l'IP du serveur NFS (la plateforme hébergeant Redis au même endroit).
3. **`URL` (adresse publique).** Privilégie un `URL` fourni explicitement ; sinon, exporte l'URL de service injectée par la plateforme (`CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL`).
4. **Attente de la base de données.** Interroge `pg_isready` (jusqu'à 60 × 3 s) avant de continuer.
5. **Migrations.** Exécute `sequelize db:migrate --env=production-ssl-disabled` en invoquant directement le binaire sequelize-cli (la vérification préalable de l'espace de travail yarn échoue dans l'image épurée pour la production). Étant donné que sequelize-cli ne respecte pas l'astuce d'URL `?host=<socket>` de node-pg, la migration reçoit des variables `DATABASE_*` distinctes avec `DATABASE_HOST` défini sur le répertoire des sockets.
6. **Lancement.** `exec node build/server/index.js`.

Pour voir ce que l'entrypoint a résolu :

```bash
# Cloud Run
gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 30 \
  | grep -E "Assembled DATABASE_URL|Set URL|Database is ready|migrations"

# GKE
kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=50 | grep -E "URL|Database|migrat"
```

---

## 4. Moteur de base de données et bootstrap {#4-database-engine-and-bootstrap}

Outline nécessite **PostgreSQL** ; le moteur est fixé à `POSTGRES_15` dans `Outline_Common` (avec `pg_trgm` activé pour la recherche) et ne peut pas être remplacé par MySQL. À chaque apply, un job unique `db-init` (`postgres:15-alpine`, `execute_on_apply = true`) se connecte à Cloud SQL et effectue de manière idempotente les opérations suivantes :

1. Associe le socket du proxy d'authentification Cloud SQL lorsqu'il est présent (Cloud Run) et sélectionne le `PGSSLMODE` correct par topologie de connexion (désactivé sur le socket/boucle locale, requis sur TCP direct).
2. Crée l'utilisateur de l'application (ou réinitialise son mot de passe s'il existe).
3. Attribue le rôle de l'utilisateur à `postgres` afin que la propriété puisse être assignée.
4. Crée la base de données possédée par l'utilisateur de l'application (ou transfère la propriété), accorde tous les privilèges ainsi que `ALL ON SCHEMA public`.
5. Envoie `POST /quitquitquit` au sidecar du proxy Cloud SQL afin que le job se termine proprement sur GKE.

Inspecter directement la base de données :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

---

## 5. Valeurs par défaut de l'environnement de base {#5-core-environment-defaults}

`Outline_Common` établit l'environnement de référence afin que l'application démarre correctement lors du premier lancement :

- **`FILE_STORAGE = local`**, `FILE_STORAGE_LOCAL_ROOT_DIR = /var/lib/outline/data` (limite de téléversement de 25 Mio) — le répertoire est adossé au volume NFS partagé afin que les téléversements persistent et soient partagés entre les instances.
- **`FORCE_HTTPS = false`** — la redirection HTTPS par défaut d'Outline enverrait les tests de santé HTTP en clair vers un port sans écouteur et mettrait le conteneur dans une boucle de plantage (crash-loop) ; le TLS est arrêté en amont (interface frontale Cloud Run, ou un équilibreur de charge/certificat fourni par l'opérateur sur GKE).
- **`PGSSLMODE = disable`** — le proxy d'authentification Cloud SQL termine lui-même le TLS.
- **Espaces réservés `OIDC_*`** — `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_AUTH_URI`, `OIDC_TOKEN_URI`, `OIDC_USERINFO_URI` sont fournis **intentionnellement vides** (`OIDC_DISPLAY_NAME`/`OIDC_SCOPES` sont pré-remplis). Outline a besoin d'un fournisseur d'identité fonctionnel pour pouvoir se connecter ; avec ces champs vides, la page de connexion affiche **zéro fournisseur**. La configuration d'un IdP est une étape obligatoire pour l'opérateur après le déploiement — consultez le guide OIDC dans [Outline_CloudRun](Outline_CloudRun.md) §3, y compris l'élément piège concernant la suppression puis la liaison en tant que secret pour les identifiants client.

Les surcharges de l'opérateur fournies via le paramètre `environment_variables` des variantes fusionnent par-dessus ces valeurs par défaut.

---

## 6. Stockage objets {#6-object-storage}

Un bucket **Cloud Storage** dédié (suffixe de nom `storage`, classe `STANDARD`, régional) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~outline"
```

Combiné au volume Filestore (NFS) partagé, cela offre à Outline un stockage durable pour les téléversements qui reste cohérent sur toutes les instances.

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les deux variantes configurent par défaut leurs sondes sur le chemin racine d'Outline (`/`), qui ne répond qu'une fois les migrations terminées et Redis connecté :

- **Sonde de démarrage (startup probe)** — HTTP `/`, délai initial de 60 s, période de 10 s, seuil d'échec de 6 (jusqu'à environ 2 minutes à partir du démarrage du conteneur).
- **Sonde de vivacité (liveness probe)** — HTTP `/`, délai initial de 60 s, période de 30 s, seuil d'échec de 3.

Ne réduisez pas le délai de démarrage : lors du premier lancement, l'entrypoint attend PostgreSQL et exécute toutes les migrations Sequelize en attente avant que le serveur n'écoute sur son port. Notez que les sondes prouvent uniquement que le *service* est sain — la connexion nécessite toujours le fournisseur OIDC configuré par l'opérateur.

---

Pour la configuration spécifique à Outline et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme :
**[Outline_GKE](Outline_GKE.md)** et **[Outline_CloudRun](Outline_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Outline sur Google Cloud Run](Outline_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Outline sur GKE Autopilot](Outline_GKE.md) — cette configuration déployée sur GKE.
