---
title: "Plausible Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Plausible — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Plausible_Common.md @ 2ea88681 sha256:208e7da9c6c8 -->

# Plausible Common — Configuration d'application partagée {#plausible-common--shared-application-configuration}

`Plausible_Common` est la **couche application partagée** pour Plausible Analytics Community Edition — la principale plateforme d'analyse web open source, sous licence AGPL-3.0, axée sur la confidentialité, sans cookies et l'alternative auto-hébergée la plus populaire à Google Analytics. Elle n'est pas déployée seule ; elle fournit la configuration spécifique à Plausible sur laquelle s'appuie [Plausible_GKE](Plausible_GKE.md). Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Il n'y a délibérément **pas de variante Plausible_CloudRun** : le magasin d'événements obligatoire de Plausible est ClickHouse (fourni par [ClickHouse_GKE](ClickHouse_GKE.md)), et ClickHouse ne peut pas tourner sur Cloud Run — Plausible suit donc le modèle « Common + GKE uniquement » (comme Supabase et Temporal).

Pour l'infrastructure qui provisionne et exécute réellement Plausible, consultez le guide de la plateforme ([Plausible_GKE](Plausible_GKE.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Plausible_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `SECRET_KEY_BASE` (64 caractères) et `TOTP_VAULT_KEY` (exactement 32 octets, en base64) et les stocke dans **Secret Manager** sous des noms ciblés par service | Injectés automatiquement ; récupérables via Secret Manager (voir ci-dessous) |
| Premier mot de passe administrateur | Génère le premier mot de passe de `admin@example.com` et le stocke dans **Secret Manager** | Sortie `admin_password_secret_id` |
| Image de conteneur | Build personnalisé léger `FROM ghcr.io/plausible/community-edition` avec un point d'entrée cloud ; compilé via Cloud Build. `"latest"` épingle la version `v3.2.1` via l'argument de build spécifique à l'application `PLAUSIBLE_VERSION` | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** — configuration des comptes/sites UNIQUEMENT ; tous les événements analytiques résident dans ClickHouse | Section Base de données du guide de la plateforme |
| Bootstrap de la base de données | Définit le job `db-init` du premier déploiement (`postgres:15-alpine` + `create-db-and-user.sh`) créant le rôle et la base de données Postgres | Sortie `initialization_jobs` |
| Câblage ClickHouse | Expose `clickhouse_url`/`clickhouse_db`/`clickhouse_user` en tant que variables d'env `PLATFORM_CLICKHOUSE_*` pour que le point d'entrée compose `CLICKHOUSE_DATABASE_URL` | Comportement de l'application dans le guide de la plateforme |
| Paramètres principaux | `HTTP_PORT = 8000`, 1 vCPU / 1 Gio de mémoire (valeur par défaut de ce module ; `Plausible_GKE` surcharge la mémoire à 512 Mio — voir ci-dessous), min 1 / max 10 réplicas, sidecar Cloud SQL Auth Proxy activé | Valeurs par défaut dans le guide de la plateforme |
| Contrôles de santé | Sondes de démarrage et de vivacité par défaut ciblant HTTP `GET /api/health` (non authentifié) | Section Observabilité du guide de la plateforme |
| Stockage d'objets | Aucun — `storage_buckets` est vide ; aucun NFS nécessaire | Sortie `storage_buckets` |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Trois secrets sont générés automatiquement et stockés dans Secret Manager sous des noms ciblés par service (`secret-<prefix>-<app>-secret-key-base`, `secret-<prefix>-<app>-totp-vault-key`, `secret-<prefix>-<app>-admin-password`). Ils ne sont jamais définis en texte clair. Les deux premiers **ne doivent jamais être modifiés après le premier déploiement** :

- **`SECRET_KEY_BASE`** — une chaîne aléatoire de 64 caractères utilisée par Phoenix (le framework web de Plausible) pour signer et chiffrer les sessions et les cookies. Sa rotation invalide toutes les sessions actives, **déconnectant instantanément tous les utilisateurs**.
- **`TOTP_VAULT_KEY`** — exactement 32 octets aléatoires, encodés en base64. Chiffre les secrets 2FA TOTP des utilisateurs au repos. Sa rotation **invalide tous les appareils 2FA enregistrés** — les utilisateurs concernés ne pourront plus effectuer la connexion à double facteur.
- **Premier mot de passe administrateur** — transmis au conteneur sous la forme `ADMIN_PASSWORD`. À chaque démarrage, après les migrations et avant le serveur, `first-admin.exs` crée l'utilisateur `admin@example.com` avec ce mot de passe, uniquement si Plausible ne possède aucun utilisateur. Si la vérification échoue, le conteneur s'arrête avec une erreur.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~plausible"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Le secret du **mot de passe ClickHouse** appartient à [ClickHouse_GKE](ClickHouse_GKE.md) : `Plausible_GKE` transmet son ID de secret (`clickhouse_password_secret`), le socle accorde le rôle de compte de service de la charge de travail Plausible `secretAccessor` sur celui-ci, et il est injecté en tant que `CLICKHOUSE_PASSWORD`. Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Plausible requiert **PostgreSQL 15** pour son magasin de configuration (comptes, sites, objectifs, paramètres). MySQL et les autres moteurs ne sont pas pris en charge. Les événements analytiques ne touchent jamais PostgreSQL — chaque affichage de page et événement personnalisé est écrit dans **ClickHouse**, qui est obligatoire et déployé séparément.

Lors du premier déploiement, un job unique (`db-init`) exécute `create-db-and-user.sh` à l'aide de `postgres:15-alpine` et effectue de manière idempotente les actions suivantes :

1. Détecte le socket Unix de Cloud SQL Auth Proxy et le mappe pour un accès `psql`,
2. Attend (jusqu'à 60 tentatives) que PostgreSQL soit joignable,
3. Crée le rôle d'application avec le mot de passe généré, ou met à jour le mot de passe si le rôle existe déjà,
4. Crée la base de données de l'application avec ce rôle comme propriétaire (ignoré si elle existe déjà),
5. Accorde tous les privilèges sur la base de données,
6. Signale au sidecar Cloud SQL Auth Proxy de s'arrêter proprement.

Le job peut être relancé en toute sécurité. Les migrations de schéma propres à Plausible — pour PostgreSQL **et** ClickHouse — s'exécutent au démarrage du conteneur (voir ci-dessous), et non dans ce job. Inspectez directement la base de données de configuration avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un wrapper léger par-dessus `ghcr.io/plausible/community-edition:<tag>` :

- **Épinglage de version.** CE ne publie **aucun tag `latest`** — uniquement des tags de version tels que `v3.2.1`. Le Dockerfile prend par conséquent un argument de build (ARG) spécifique à l'application `PLAUSIBLE_VERSION`, et délibérément **pas** le générique `APP_VERSION` : le socle injecte `APP_VERSION = application_version` dans `build_args` et l'emporte lors de cette fusion, ce qui résoudrait vers le tag inexistant `latest`. Lorsque `application_version = "latest"` (la valeur par défaut de la plateforme), `Plausible_Common` épingle `PLAUSIBLE_VERSION = v3.2.1`.

- **`plausible-entrypoint.sh`** s'exécute avant que le serveur Elixir ne démarre. C'est du **POSIX `sh` pur** — l'image CE n'embarque ni bash, ni node, ni python — l'encodage URL des identifiants utilise donc un encodeur en pourcentage purement shell (les caractères non réservés de la RFC 3986 passent sans modification). Ses responsabilités :

  1. **Compose `DATABASE_URL`** à partir des variables injectées par la plateforme `DB_*` sous la forme `postgresql://<user>:<encoded-pass>@127.0.0.1:5432/<db>`. La connexion s'établit toujours en **TCP via le sidecar Cloud SQL Auth Proxy** — les hôtes sous forme de chemin de socket (`/cloudsql/...`) sont convertis en `127.0.0.1` car les URL `postgresql://` ne peuvent pas transporter de chemins de sockets.
  2. **Compose `CLICKHOUSE_DATABASE_URL`** à partir de `PLATFORM_CLICKHOUSE_URL`, `PLATFORM_CLICKHOUSE_DB`, `PLATFORM_CLICKHOUSE_USER`, et du secret injecté `CLICKHOUSE_PASSWORD` (encodé en URL). Si `PLATFORM_CLICKHOUSE_URL` est vide, il **quitte avec le code 1** et une erreur claire : déployez d'abord ClickHouse_GKE et définissez `clickhouse_url`.
  3. **Définit par défaut `BASE_URL`** sur l'URL de service prédite par la plateforme (`GKE_SERVICE_URL`, avec un repli sur `CLOUDRUN_SERVICE_URL`) lorsqu'elle n'est pas définie — `BASE_URL` pilote l'extrait du script de suivi et les liens dans les e-mails.
  4. **Initialise puis s'exécute** via le point d'entrée propre à CE : `/entrypoint.sh db createdb` (crée la base de données des événements ClickHouse si elle est absente), `/entrypoint.sh db migrate` (migrations PostgreSQL + ClickHouse, verrouillées par advisory locks pour éviter les concurrences entre réplicas simultanés), puis `exec /entrypoint.sh run`.

Le point d'entrée étant intégré à l'image personnalisée, sa modification nécessite un rebuild + redéploiement ; le script du job `db-init` est monté au moment de l'apply et ne nécessite aucun rebuild.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Plausible_Common` établit l'environnement de base afin que l'application démarre correctement lors du premier lancement :

- **Port** — `HTTP_PORT = "8000"` ; le port du conteneur est 8000.
- **Ressources** — la valeur par défaut de ce module est `cpu_limit = "1000m"`, `memory_limit = "1Gi"`. Cependant, `Plausible_Common` n'est jamais déployé de manière autonome — `Plausible_GKE` transmet toujours `var.container_resources`, dont la valeur par défaut est `512Mi` (voir [Plausible_GKE](Plausible_GKE.md) § Group 4 Configuration Variables), de sorte que **la valeur par défaut effective déployée est de 512 Mio**, et non 1 Gio. 1 Gio est un minimum recommandé que les opérateurs devraient augmenter pour disposer d'une marge de sécurité — le runtime Elixir/BEAM ainsi que la file d'attente de jobs Oban intégrée de Plausible pouvant l'exiger —, et non ce qui est livré par défaut.
- **Mise à l'échelle** — `min_instance_count = 1`, `max_instance_count = 10`. Plausible est sans état au niveau des pods (tout l'état réside dans Cloud SQL + ClickHouse), il passe donc à l'échelle horizontalement.
- **Cloud SQL** — `enable_cloudsql_volume = true` ; le point d'entrée utilise l'écouteur TCP de l'Auth Proxy plutôt que le socket Unix.
- **Inscription** — ouverte par défaut : toute personne trouvant l'URL peut créer un compte ordinaire. Définissez `DISABLE_REGISTRATION = "true"` (ou `"invite_only"`) via `environment_variables` pour la fermer.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `GET /api/health` — l'endpoint de santé public de Plausible, qui répond **sans authentification**, de sorte que les sondes ne rencontrent jamais d'erreur 401/403 (le piège classique de la page de santé authentifiée) :

- **Sonde de démarrage (startup)** — délai initial de 30 s, période de 10 s, `failure_threshold = 30` (jusqu'à environ 5 minutes de marge pour les migrations PostgreSQL + ClickHouse du premier démarrage).
- **Sonde de vivacité (liveness)** — période de 30 s, `failure_threshold = 3`.

---

## 7. Sorties {#7-outputs}

| Sortie | Type | Description |
|---|---|---|
| `config` | `object` | Configuration complète de l'application (image, configuration de build, variables d'env, paramètres de BDD, sondes, job `db-init`) consommée par le module Socle. |
| `secret_ids` | `map(string)` | `{ SECRET_KEY_BASE = <secret_id>, TOTP_VAULT_KEY = <secret_id>, ADMIN_PASSWORD = <secret_id> }`. |
| `secret_values` | `object` | Valeurs sensibles en texte clair pour une injection directe dans un Secret Kubernetes. |
| `admin_password_secret_id` | `string` | Secret Secret Manager contenant le premier mot de passe de `admin@example.com`. |
| `storage_buckets` | `list` | Vide — Plausible ne nécessite aucun stockage de fichiers. |
| `path` | `string` | Chemin du répertoire du module, utilisé pour résoudre `scripts_dir`. |

---

Pour la configuration spécifique à Plausible et orientée utilisateur (variables par groupe, sorties et méthodes d'exploration de chaque service depuis la Console et la CLI), consultez le guide de la plateforme : **[Plausible_GKE](Plausible_GKE.md)**. Le magasin d'événements obligatoire est documenté dans **[ClickHouse_GKE](ClickHouse_GKE.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Plausible Analytics sur GKE Autopilot](Plausible_GKE.md) — cette configuration déployée sur GKE.
