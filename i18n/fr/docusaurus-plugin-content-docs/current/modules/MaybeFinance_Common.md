---
title: "MaybeFinance Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module MaybeFinance — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/MaybeFinance_Common.md @ 2ea88681 sha256:4e34512aeff7 -->

# MaybeFinance Common — Configuration partagée de l'application {#maybefinance-common--shared-application-configuration}

`MaybeFinance_Common` est la **couche application partagée** pour Maybe (Maybe Finance), l'application web open source de finances personnelles construite sur Ruby on Rails. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Maybe sur laquelle s'appuient à la fois [MaybeFinance_GKE](MaybeFinance_GKE.md) et [MaybeFinance_CloudRun](MaybeFinance_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais cette couche directement — elle n'a pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Maybe, consultez les guides de plateforme ([MaybeFinance_GKE](MaybeFinance_GKE.md), [MaybeFinance_CloudRun](MaybeFinance_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par MaybeFinance_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `SECRET_KEY_BASE` (chaîne aléatoire de 64 caractères) et la stocke dans **Secret Manager** | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enveloppe l'image officielle `ghcr.io/maybe-finance/maybe` avec un script d'entrypoint personnalisé ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** (`POSTGRES_15`) comme moteur configuré | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, l'utilisateur, les privilèges et pré-crée `pgcrypto` ; un second job (`maybefinance-migrate`) exécute `rails db:prepare` | Sortie `initialization_jobs` |
| Stockage objet | Déclare un compartiment de données **Cloud Storage** `storage` | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement Rails/Maybe de base : mode production, interface d'auto-hébergement, journaux, pool de threads, gestion TLS | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `/up`, ainsi qu'un bloc `readiness_probe` inerte que le socle ne consomme pas | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini en texte clair et ne doit jamais être modifié après le premier déploiement :

- **`SECRET_KEY_BASE`** — une chaîne aléatoire de 64 caractères (`random_password`, `special = false`), partagée à l'identique par le processus web Rails et le worker Sidekiq colocalisé (reprend le modèle `APP_KEY` d'InvoiceNinja). Rails l'utilise pour signer les sessions/cookies et pour dériver la clé qui chiffre les colonnes chiffrées par ActiveRecord. La faire tourner après le premier démarrage invalide toutes les sessions actives (forçant tous les utilisateurs à se reconnecter) **et** rend les données existantes chiffrées par ActiveRecord définitivement illisibles — il n'y a pas de chemin de rechiffrement.

Le secret est créé uniquement après l'activation de `google_project_service.secretmanager` et l'exécution d'un passage de `cleanup_orphaned_secrets` ; la sortie `config` du module dépend en outre d'un délai de 30 secondes (`time_sleep.wait_for_secrets`) pour garantir que la version du secret existe avant que Cloud Run/GKE ne la consomme.

Récupérez le secret après le déploiement :

```bash
# List the secret for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~secret-key-base"

# Read the secret version:
gcloud secrets versions access latest --secret=secret-<prefix>-maybefinance-secret-key-base --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

La sortie `config` fixe `database_type = "POSTGRES_15"` (Maybe requiert PostgreSQL 12+ ; les variantes de plateforme restreignent davantage cela au moment du plan à `POSTGRES_13`/`14`/`15`/`NONE`, en rejetant MySQL). `enable_postgres_extensions` est laissé `false` et `postgres_extensions` vide — délibérément, car `db-init.sh` pré-crée déjà la seule extension dont le schéma de Maybe a besoin (`pgcrypto`) via une attribution superutilisateur, de sorte que le propre crochet d'extension du socle serait redondant.

Lors du premier déploiement, deux jobs chaînés s'exécutent :

1. **`db-init`** (`postgres:15-alpine`, `execute_on_apply = true`, `max_retries = 1`, `timeout_seconds = 600`) — de manière idempotente :
   - Résout l'hôte cible : privilégie `DB_HOST`, avec repli sur `DB_IP`, puis `127.0.0.1` ; si `DB_HOST` s'avère être un répertoire de socket Cloud SQL (débutant par `/`), il se replie sur `DB_IP` via TCP à la place (`psql` sur une IP privée nécessite de toute façon SSL).
   - Définit `PGSSLMODE=disable` sur le bouclage (`127.0.0.1`/`localhost`) ou `PGSSLMODE=require` vers une véritable IP privée.
   - Attend que PostgreSQL accepte les connexions.
   - Crée (ou met à jour, via `ALTER ROLE`) le rôle d'application avec `LOGIN CREATEDB` et le mot de passe généré.
   - Crée la base de données de l'application si elle n'existe pas déjà (possédée par `postgres`, puisque l'utilisateur `postgres` de Cloud SQL ne peut pas faire un `SET ROLE` vers un rôle d'application).
   - Accorde tous les privilèges sur la base de données et le schéma `public` au rôle d'application.
   - **Accorde `cloudsqlsuperuser` au rôle d'application** — les utilisateurs d'application de Cloud SQL ne sont pas de vrais superutilisateurs, c'est donc ce qui permet à la migration de Maybe de créer des extensions Postgres plus tard sans échouer sur `must be superuser`.
   - Pré-crée `pgcrypto` (`CREATE EXTENSION IF NOT EXISTS pgcrypto`) par mesure de sécurité, de sorte qu'un futur `CREATE EXTENSION IF NOT EXISTS` lors du chargement du propre schéma de l'application soit une opération sans privilège et sans effet.
   - Signale au conteneur secondaire (sidecar) Cloud SQL Auth Proxy de s'arrêter (`/quitquitquit`) afin que le pod Job puisse se terminer.
2. **`maybefinance-migrate`** (`image = null`, réutilise l'image de l'application Maybe compilée ; `depends_on_jobs = ["db-init"]` ; `memory_limit = 2Gi`, `max_retries = 3`, `timeout_seconds = 1200`) — résout la même logique d'hôte/sslmode de base de données que l'entrypoint d'exécution, puis exécute `bundle exec rails db:prepare` (la tâche Rails idempotente de création ou de migration) depuis `/rails` (ou `/app` en repli), et signale à l'Auth Proxy de s'arrêter ensuite.

Les deux jobs peuvent être réexécutés en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

L'image personnalisée (`scripts/Dockerfile`) est un wrapper léger `FROM
ghcr.io/maybe-finance/maybe:${MAYBE_VERSION}` — le tag de base est piloté par un ARG de build **spécifique à l'application** (`MAYBE_VERSION`), et non par le générique `APP_VERSION` du socle (qui est injecté dans `build_args` et l'emporterait sinon lors de la fusion). `MaybeFinance_Common` associe `application_version == "latest"` à la version exacte `"0.6.0"` afin que les builds restent reproductibles. Le build passe à `USER root` juste le temps de copier le script d'entrypoint, puis restaure l'utilisateur non privilégié `rails` et le répertoire `WORKDIR /rails` de l'image. `enable_image_mirroring = true` est fixe, puisque `ghcr.io/maybe-finance/maybe` est une image pré-construite qui doit être mise en miroir dans Artifact Registry avant que le build du wrapper ne s'exécute.

`entrypoint.sh` (installé comme `/usr/local/bin/cloud-entrypoint.sh`, l'`ENTRYPOINT` de l'image) s'exécute avant le démarrage de `bundle exec rails server`, et est responsable de :

- **L'association de `DB_*` aux variables d'environnement de base de données Rails distinctes de Maybe** — la plateforme injecte `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_IP` ; l'entrypoint résout l'hôte effectif (`DB_HOST`, avec repli sur `DB_IP`, puis `127.0.0.1`) et exporte `POSTGRES_DB`/`POSTGRES_USER`/`POSTGRES_PASSWORD`, puisque le fichier `config/database.yml` de Maybe lit ces variables distinctes plutôt qu'une chaîne DSN de style URL.
- **La correction d'un paramètre `DB_HOST` de type socket** — le pilote `pg` de Rails ne peut pas analyser le DSN de socket Unix Cloud SQL, donc si l'hôte résolu commence par `/` (un répertoire de sockets), l'entrypoint le remplace par `DB_IP` via TCP à la place.
- **Le choix de `PGSSLMODE`** — `disable` lorsque l'hôte résolu est le bouclage (`127.0.0.1`/`localhost`, c'est-à-dire le sidecar GKE Auth Proxy), `require` sinon (une véritable IP privée, c'est-à-dire Cloud Run sans le montage de socket). Cette logique bifurque sur l'hôte résolu, jamais sur "est-ce que `DB_IP` est défini" — `DB_IP` est `127.0.0.1` sur GKE également.
- **La construction de `REDIS_URL`** — construit à partir de `REDIS_HOST`/`REDIS_PORT` (et `REDIS_AUTH` si présent) lorsque `REDIS_URL` n'est pas déjà défini.
- **La définition de `APP_DOMAIN`** — l'hôte des liens dans les e-mails (réinitialisation de mot de passe, invitation, confirmation par e-mail). Lorsqu'il n'est pas défini, il est repris à partir de l'adresse du site (`CLOUDRUN_SERVICE_URL` ou `GKE_SERVICE_URL`). Sans cela, Maybe ne peut pas construire un tel e-mail et ne l'envoie jamais. Avec un domaine personnalisé, définissez vous-même `APP_DOMAIN` dans `environment_variables`. Les liens commencent par `https` lorsque l'adresse du site le fait (`MAIL_LINK_PROTOCOL`, défini par le script de démarrage ; une valeur que vous définissez l'emporte). Avec un domaine personnalisé servi via https, définissez également `MAIL_LINK_PROTOCOL = "https"`.
- **Le lancement de Sidekiq aux côtés du serveur web** — si `REDIS_URL` n'est pas vide, `start-with-worker.sh` exécute `bundle exec sidekiq` et le serveur web Rails dans le *même* conteneur — Maybe n'est pas déployé avec un worker `additional_services` séparé. Un worker qui s'arrête est redémarré, avec une pause qui s'allonge de 5 à 60 secondes, et une ligne `ERROR: the background worker
  ended` est enregistrée ; le site reste en ligne. Un signal d'arrêt atteint les deux processus. Si `REDIS_URL` est vide, Sidekiq est entièrement ignoré au lieu de faire planter le conteneur.

La création/migration du schéma est entièrement gérée par le job d'initialisation `maybefinance-migrate` décrit ci-dessus ; l'entrypoint d'exécution n'exécute jamais de migrations en mode intégré (inline).

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`MaybeFinance_Common` établit l'environnement Rails/Maybe de base afin que l'application démarre correctement au premier lancement (fusionné avec, et pouvant être remplacé par, `var.environment_variables`) :

- **`RAILS_ENV = "production"`.**
- **`SELF_HOSTED = "true"`** — active l'interface d'auto-hébergement de Maybe et désactive les intégrations réservées au mode SaaS. Le job `maybefinance-prepare` crée le premier administrateur avant que le site ne soit public, avec un mot de passe généré dans Secret Manager, et exige un code d'invitation pour chaque compte ultérieur.
- **`RAILS_LOG_TO_STDOUT = "true"`, `LOG_LEVEL = "info"`** — pour que Cloud Logging / GKE capture les journaux de l'application.
- **`RAILS_MAX_THREADS = "5"`** — maintenu au-dessus de la concurrence Cloud Run par défaut de la plateforme pour éviter les erreurs "could not obtain a connection from the pool" sous charge.
- **`RAILS_FORCE_SSL = "false"`, `RAILS_ASSUME_SSL = "false"`** — Cloud Run et l'équilibreur de charge GKE terminent tous deux le TLS en périphérie et acheminent du HTTP en clair vers le conteneur ; forcer SSL redirigerait (en 301) la sonde de démarrage non authentifiée hors de `/` et elle ne verrait jamais un code 200.
- **`RAILS_SERVE_STATIC_FILES = "true"`** — Maybe sert ses propres assets précompilés en production (pas de CDN ou de couche de fichiers statiques séparée).

`enable_cloudsql_volume` prend par défaut la valeur **`false`** dans `MaybeFinance_Common` lui-même — le pilote `pg` de Rails ne peut pas analyser le DSN de socket Unix Cloud SQL, de sorte que la valeur par défaut de la couche Common ignore le sidecar Auth Proxy et s'attend à ce que l'application se connecte sur l'IP privée de l'instance avec `sslmode=require`. La variante `MaybeFinance_CloudRun` conserve cette valeur par défaut `false` (Cloud Run n'a de toute façon pas de proxy de bouclage) ; la variante `MaybeFinance_GKE` la remplace par `true` dans son propre `variables.tf` afin que les pods atteignent Cloud SQL via le sidecar de bouclage `cloud-sql-proxy` à la place. Les deux cas sont gérés par la même branche d'entrypoint décrite dans la §4.

`environment_variables` comporte également une conséquence `db-init`/`maybefinance-migrate` notable : aucun des jobs ne définit explicitement `RAILS_ENV`/`SELF_HOSTED`, à l'exception de `maybefinance-migrate.sh` qui leur attribue des valeurs par défaut (`RAILS_ENV=production`, `SELF_HOSTED=true`) et pointe `REDIS_URL` vers un espace réservé inoffensif (`redis://localhost:6379`) si les variables d'environnement Redis sont absentes, puisque `rails db:prepare` démarre l'application complète mais n'a pas besoin d'une connexion Redis fonctionnelle.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

`MaybeFinance_Common` expose `startup_probe` et `liveness_probe` en tant que variables (et non codées en dur), toutes deux ayant par défaut la valeur **HTTP `GET /up`** :

- **`startup_probe`** — `initial_delay_seconds = 60`, `timeout_seconds = 10`, `period_seconds = 15`, `failure_threshold = 30` (environ 8 minutes de marge après le délai initial, pour absorber un premier démarrage lent).
- **`liveness_probe`** — `initial_delay_seconds = 60`, `timeout_seconds = 5`, `period_seconds = 30`, `failure_threshold = 3`.

Les deux variantes de plateforme (Cloud Run et GKE) transmettent ces éléments à l'identique en tant qu'éléments `startup_probe`/`liveness_probe` du socle, de sorte que le comportement des sondes est identique d'une plateforme à l'autre pour Maybe. La sortie `config` inclut en outre un bloc `readiness_probe` (`enabled = true`, HTTP `/up`, `initial_delay_seconds = 30`, `timeout_seconds = 5`, `period_seconds = 10`, `failure_threshold = 3`) — mais ni `App_CloudRun` ni `App_GKE` ne lit une clé `readiness_probe` de la config map de l'application (seuls `startup_probe` et `liveness_probe` sont câblés à de vraies ressources), de sorte que ce bloc est actuellement **inerte** et n'a aucun effet sur les révisions Cloud Run déployées ou les pods GKE.

---

## 7. Stockage objet {#7-object-storage}

Un seul compartiment **Cloud Storage** (suffixe `storage`, classe `STANDARD`, `force_destroy = true`, versionnement désactivé, `public_access_prevention =
enforced`) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Il n'est pas monté dans le système de fichiers du conteneur par défaut (`gcs_volumes` est vide par défaut), il existe donc en tant que stockage provisionné mais reste inerte tant qu'il n'est pas explicitement câblé via `gcs_volumes`. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~maybefinance"
```

---

Pour la configuration spécifique à Maybe et orientée utilisateur (variables par groupe, sorties et comment explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[MaybeFinance_GKE](MaybeFinance_GKE.md)** et **[MaybeFinance_CloudRun](MaybeFinance_CloudRun.md)**.

<!-- related-guides -->

## L'adresse du visiteur {#the-visitors-address}

Rails récupère l'adresse du visiteur à partir de l'en-tête `X-Forwarded-For`, peu importe qui a envoyé la requête. L'image embarque par conséquent un petit filtre, `visitor-address.rb`, qui s'exécute avant Rails. Il ne fait confiance à l'en-tête que dans la mesure où chaque émetteur est un proxy connu : les équilibreurs de charge de Google, l'adresse de l'équilibreur de charge de ce site et, sur Cloud Run, l'adresse interne d'où proviennent les requêtes. Derrière l'équilibreur de charge d'application, l'application voit alors la véritable adresse du visiteur ; derrière l'équilibreur de charge GKE standard, elle voit l'adresse d'une machine du cluster et ignore l'en-tête. Définissez `VISITOR_TRUSTED_PROXIES` (adresses et réseaux, séparés par des virgules) pour remplacer la liste, par exemple lorsque le site se trouve derrière un autre proxy.

## Guides associés {#related-guides}

- [Maybe Finance on Google Cloud Run](MaybeFinance_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Maybe Finance on GKE Autopilot](MaybeFinance_GKE.md) — cette configuration déployée sur GKE.
