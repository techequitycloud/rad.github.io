---
title: "Chatwoot Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Chatwoot — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Chatwoot_Common.md @ 2ea88681 sha256:06389b7063aa -->

# Chatwoot Common — Configuration d'application partagée {#chatwoot-common--shared-application-configuration}

`Chatwoot_Common` est la **couche application partagée** pour Chatwoot. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à Chatwoot sur laquelle s'appuient à la fois [Chatwoot_GKE](Chatwoot_GKE.md) et [Chatwoot_CloudRun](Chatwoot_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Chatwoot, consultez les guides de plateforme ([Chatwoot_GKE](Chatwoot_GKE.md), [Chatwoot_CloudRun](Chatwoot_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Chatwoot_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `SECRET_KEY_BASE` (chaîne aléatoire de 64 caractères) et la stocke dans **Secret Manager** | Injecté automatiquement à la fois dans le conteneur de l'application et dans le job d'initialisation `chatwoot-prepare` |
| Image de conteneur | Enveloppe l'image officielle `chatwoot/chatwoot` avec un script d'entrypoint personnalisé ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** comme seul moteur pris en charge (`database_type = "POSTGRES_15"`) | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit deux jobs chaînés de premier déploiement (`db-init` → `chatwoot-prepare`) qui créent la base de données, l'utilisateur, les privilèges, `pgvector`/les autres extensions, et le schéma Rails | Sortie `initialization_jobs` |
| Stockage objets | Déclare un bucket **Cloud Storage** suffixé par `storage` | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement de base Rails/Chatwoot : `RAILS_ENV`, les journaux vers stdout, le dimensionnement du pool DB, la valeur par défaut pour l'auto-inscription | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la sonde de disponibilité (readiness) par défaut (et les valeurs par défaut des sondes de démarrage/de vivacité en mode passe-plat) ciblant `/` | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini en clair et ne doit jamais changer après le premier déploiement :

- **`SECRET_KEY_BASE`** — une chaîne aléatoire de 64 caractères (`random_password`, `special = false`). Rails l'utilise pour signer et vérifier les cookies de session et pour dériver la clé qui chiffre les colonnes chiffrées par ActiveRecord. La valeur est partagée à l'identique entre le processus web Rails et le worker Sidekiq co-localisé (tous deux s'exécutent dans le même conteneur) et est également injectée dans le job d'initialisation `chatwoot-prepare` afin que la préparation du schéma utilise la même clé. La faire pivoter après le premier démarrage invalide toutes les sessions/cookies signés existants et rend définitivement illisible toute donnée chiffrée par ActiveRecord ; Sidekiq ne pourra pas non plus déchiffrer les jobs que le processus web a déjà mis en file d'attente.

Récupérez le secret après le déploiement :

```bash
# List secrets for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~secret-key-base"

# Read the secret version:
gcloud secrets versions access latest --secret=secret-<resource-prefix>-chatwoot-secret-key-base --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

Un appel complémentaire au sous-module `cleanup_orphaned_secrets` garantit que le secret `secret-key-base` est supprimé lors du démontage (teardown) plutôt que d'être laissé orphelin dans Secret Manager.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Chatwoot nécessite **PostgreSQL 15** ; le moteur est figé (`database_type = "POSTGRES_15"`) et les autres moteurs ne sont pas pris en charge — le schéma de Chatwoot et ses fonctionnalités d'IA/recherche alimentées par `pgvector` en dépendent. La configuration de la base de données s'exécute sous forme de **deux jobs chaînés** plutôt qu'un seul job d'initialisation :

1. **`db-init`** (image `postgres:15-alpine`, `execute_on_apply = true`) :
   - Résout l'hôte cible à partir de `DB_HOST` (répertoire de socket Cloud SQL sur Cloud Run, ou la boucle locale (loopback) du proxy sur GKE), avec un repli (fallback) sur `DB_IP` ou `127.0.0.1`.
   - Attend que PostgreSQL accepte les connexions.
   - Crée le rôle applicatif s'il est absent, ou met à jour son mot de passe s'il existe déjà (privilège `CREATEDB` accordé dans les deux cas).
   - Crée la base de données applicative si elle n'existe pas déjà. La base de données n'appartient **pas** au rôle de l'application — la connexion `postgres` de Cloud SQL ne peut pas s'y `SET ROLE` — de sorte que la propriété reste à `postgres` et l'accès est accordé explicitement à la place.
   - Accorde tous les privilèges sur la base de données et le schéma `public` à l'utilisateur de l'application.
   - Accorde le rôle `cloudsqlsuperuser` à l'utilisateur de l'application, afin que les propres appels `CREATE EXTENSION` de Chatwoot (émis plus tard par `db:chatwoot_prepare`) réussissent — le rôle de l'application n'est pas un véritable superutilisateur Postgres sur Cloud SQL et rencontrerait sinon `must be superuser`.
   - Pré-crée `vector`, `pg_stat_statements`, `pg_trgm` et `pgcrypto` de manière défensive (par mesure de sécurité — le `schema.rb` de Chatwoot essaie également de les créer lui-même).
   - Signale au conteneur d'accompagnement Cloud SQL Auth Proxy de s'arrêter (`POST http://127.0.0.1:9091/quitquitquit`) afin que le pod du job se termine.
2. **`chatwoot-prepare`** (`depends_on_jobs = ["db-init"]`, utilise **l'image de l'application Chatwoot buildée**, et non une image client générique, `execute_on_apply =
   true`) :
   - Mappe les variables `DB_*` du socle sur la convention `POSTGRES_*` de Chatwoot, avec une particularité spécifique à Cloud Run : si `DB_HOST` est un chemin de socket (commençant par `/`) **et** que `DB_IP` est également présent, il préfère `DB_IP` au TCP avec `PGSSLMODE=require`, car le socket Unix Cloud SQL ne se matérialise pas toujours à temps à l'intérieur d'un job Cloud Run. Il n'utilise le chemin de socket littéral que lorsque `DB_IP` n'est pas défini ; sur GKE, il utilise `127.0.0.1` du proxy d'accompagnement.
   - Définit un repli inoffensif `REDIS_URL` (`redis://localhost:6379`) si ni `REDIS_URL` ni `REDIS_HOST` ne sont présents, afin que les initialiseurs Rails qui le lisent au démarrage ne échouent pas — le job n'a pas réellement besoin de Redis.
   - Exécute `bundle exec rails db:chatwoot_prepare` (la propre tâche idempotente de création ou de migration de Chatwoot) pour construire/mettre à niveau le schéma et initialiser les valeurs par défaut.
   - Signale au conteneur d'accompagnement Cloud SQL Auth Proxy de s'arrêter de la même manière.

Il n'y a pas d'étape de migration dans le conteneur — la création/mise à niveau du schéma est entièrement gérée par ces deux jobs avant que le conteneur de l'application à longue durée de vie ne soit censé traiter du trafic. Les deux jobs peuvent être relancés en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

L'image personnalisée (`Dockerfile`) enveloppe `chatwoot/chatwoot:${APP_VERSION}` :

- Bascule vers `USER root` — correspondant à l'image amont (upstream), dont `/app` et `/app/tmp` appartiennent à root et sont en mode 755 (non inscriptibles par le groupe). L'étape `create_tmp_directories` de Rails (`mkdir /app/tmp/cache`, `/app/tmp/pids`, etc.) a besoin de root pour réussir ; un uid non-root rencontre `Permission denied` et la sonde de démarrage échoue. Root évite également le containerd `CreateContainerError: no users found` de GKE Autopilot pour un nom d'utilisateur nu non présent dans `/etc/passwd` de l'image.
- Copie `entrypoint.sh` en tant que `/usr/local/bin/cloud-entrypoint.sh` et le définit comme `ENTRYPOINT`, avec `CMD ["bundle", "exec", "rails", "s", "-b",
  "0.0.0.0", "-p", "3000"]`.

L'entrypoint (POSIX `/bin/sh` — l'image n'embarque que busybox `sh`, pas de bash) s'exécute avant le démarrage du serveur Rails et est responsable de :

- **Le mappage de `DB_*` vers `POSTGRES_*`** — lit `DB_HOST` (avec un repli sur `DB_IP` ou `127.0.0.1`), `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` et les exporte en tant que `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DATABASE`, `POSTGRES_USERNAME`, `POSTGRES_PASSWORD` — le pilote Ruby `pg` accepte un chemin de répertoire comme hôte pour une connexion par socket Unix, de sorte que le répertoire de sockets Cloud SQL Auth Proxy (Cloud Run) est transmis tel quel ; sur GKE, le proxy d'accompagnement écoute sur `127.0.0.1`.
- **La construction de `REDIS_URL`** — lorsqu'il n'est pas déjà défini et que `REDIS_HOST` est présent, le construit à partir de `REDIS_HOST`/`REDIS_PORT` (avec par défaut `6379`), en incluant le mot de passe `REDIS_AUTH` dans l'URL lorsqu'il est fourni. Requis à la fois pour la file d'attente de jobs de Sidekiq et pour le backend pub/sub d'ActionCable.
- **La correction de `FRONTEND_URL`** — lui affecte par défaut `CLOUDRUN_SERVICE_URL` ou `GKE_SERVICE_URL` lorsqu'il n'est pas déjà défini, de sorte que les liens dans les e-mails/notifications pointent vers le service réel et accessible.
- **Le lancement du worker Sidekiq aux côtés du serveur web** — `start-with-worker.sh` exécute `bundle exec sidekiq -C config/sidekiq.yml` et `CMD` du Dockerfile (le serveur web Rails) dans le même conteneur/pod (Chatwoot les exécute normalement comme des conteneurs séparés dans docker-compose). Un worker qui se termine est relancé, avec une pause qui passe de 5 à 60 secondes, et une ligne `ERROR: the background worker ended` est enregistrée dans les journaux ; le site reste accessible. Un signal d'arrêt atteint les deux processus, et le conteneur se termine lorsque le serveur web se termine.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Chatwoot_Common` établit l'environnement de base Chatwoot/Rails afin que l'application démarre correctement au premier lancement :

- **Environnement** — `RAILS_ENV = "production"`, `NODE_ENV = "production"`.
- **Contexte de déploiement** — `INSTALLATION_ENV = "docker"`, indiquant aux outils groupés de Chatwoot qu'il s'exécute dans un déploiement de conteneur.
- **Journaux (Logging)** — `RAILS_LOG_TO_STDOUT = "true"` et `LOG_LEVEL = "info"` pour que Cloud Logging / GKE capture la sortie du conteneur ; `RAILS_SERVE_STATIC_FILES =
  "true"` puisque Chatwoot sert ses propres assets compilés en production.
- **Pool de connexions DB** — `RAILS_MAX_THREADS = "5"`, dimensionné au-dessus de la concurrence typique de Cloud Run pour éviter `could not obtain a connection from the
  pool` sous charge.
- **Auto-inscription (Self-signup)** — `ENABLE_ACCOUNT_SIGNUP = "false"` par défaut : un service d'assistance (helpdesk) fraîchement déployé ne doit pas permettre la création libre de comptes administrateur/agent en libre-service. Les opérateurs modifient cela via `environment_variables` (temporairement, pour créer le premier administrateur, ou définitivement pour l'inscription publique).
- **Extensions Postgres** — `enable_postgres_extensions = true` avec `postgres_extensions = ["vector"]`, demandant que le hook d'activation d'extension propre au socle crée `pgvector` comme deuxième couche défensive aux côtés des appels explicites `CREATE EXTENSION` de `db-init.sh`.
- **Plugins MySQL** — explicitement désactivés (`enable_mysql_plugins = false`, `mysql_plugins = []`) ; Chatwoot fonctionne exclusivement avec Postgres.

Les ajustements spécifiques à la plateforme sont minimes ici puisque l'entrypoint gère la plupart des divergences au moment de l'exécution :

- **Cloud Run** — le Cloud SQL Auth Proxy présente un socket Unix (`DB_HOST` = répertoire de sockets) ; l'entrypoint le transmet directement en tant que `POSTGRES_HOST`.
- **GKE** — un proxy d'accompagnement `cloud-sql-proxy` écoute sur `127.0.0.1:5432` (`DB_HOST`/`DB_IP` se résolvent en boucle locale) ; la chaîne de repli de l'entrypoint (`DB_HOST` → `DB_IP` → `127.0.0.1`) couvre les deux cas de manière identique sans nécessiter de logique distincte au niveau de la couche Common.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

La sonde de disponibilité (readiness) du module Common `readiness_probe` est un contrôle **HTTP `GET /`** fixe avec un délai initial de 30 secondes, un délai d'attente (timeout) de 5 secondes, une période de 10 secondes et un seuil d'échec de 3 essais — la page de connexion/intégration (onboarding) renvoie 200 sans authentification, elle ne nécessite donc aucun identifiant pour réussir. `startup_probe` et `liveness_probe` sont des variables de type passe-plat (`var.startup_probe` / `var.liveness_probe`) avec des valeurs par défaut du module Common de type HTTP `GET /`, un délai initial de 60 secondes, un délai d'attente de 10 secondes, une période de 15 secondes et un seuil d'échec de 30 essais pour le démarrage (dimensionné pour absorber l'achèvement par le job `chatwoot-prepare` de la configuration du schéma avant le conteneur de l'application) ; la vivacité (liveness) utilise le même chemin avec un délai d'attente de 5 secondes, une période de 30 secondes et un seuil de 3 essais.

- **Cloud Run** les utilise directement comme sondes de démarrage/de vivacité au niveau du service.
- **GKE** utilise les mêmes valeurs par défaut pour ses sondes de démarrage/de vivacité, plus la sonde `readiness_probe` du module Common au niveau du conteneur — toutes deux ciblent `/` puisque Chatwoot n'expose aucun point de terminaison de santé non authentifié distinct.

Étant donné que la préparation du schéma (`chatwoot-prepare`) s'exécute entièrement dans un job d'initialisation avant le démarrage du conteneur de l'application, la généreuse fenêtre de démarrage doit principalement couvrir le temps de démarrage de Rails, et non les migrations dans le conteneur.

---

## 7. Stockage objets {#7-object-storage}

Un bucket **Cloud Storage** dédié (`name_suffix = "storage"`, classe `STANDARD`, `force_destroy = true`, versioning désactivé, `public_access_prevention
= "enforced"`) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Ceci est distinct du stockage des pièces jointes téléchargées de Chatwoot, qui réside par défaut sur NFS (`/opt/chatwoot/storage`) plutôt que dans ce bucket GCS. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~chatwoot"
```

---

Pour la configuration spécifique à Chatwoot et destinée à l'utilisateur (variables par groupe, sorties et comment explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Chatwoot_GKE](Chatwoot_GKE.md)** et **[Chatwoot_CloudRun](Chatwoot_CloudRun.md)**.

<!-- related-guides -->

## L'adresse du visiteur {#the-visitors-address}

Rails récupère l'adresse du visiteur à partir de l'en-tête `X-Forwarded-For`, peu importe qui a envoyé la requête. L'image embarque par conséquent un petit filtre, `visitor-address.rb`, qui s'exécute avant Rails. Il ne fait confiance à l'en-tête que dans la mesure où chaque expéditeur est un proxy connu : les équilibreurs de charge de Google, l'adresse de l'équilibreur de charge de ce site et, sur Cloud Run, l'adresse interne d'où proviennent les requêtes. Derrière l'équilibreur de charge applicatif, l'application voit alors la véritable adresse du visiteur ; derrière l'équilibreur de charge GKE simple, elle voit l'adresse d'une machine du cluster et ignore l'en-tête. Définissez `VISITOR_TRUSTED_PROXIES` (adresses et réseaux, séparés par des virgules) pour remplacer la liste, par exemple lorsque le site se trouve derrière un autre proxy.

## Guides associés {#related-guides}

- [Chatwoot sur Google Cloud Run](Chatwoot_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Chatwoot sur GKE Autopilot](Chatwoot_GKE.md) — cette configuration déployée sur GKE.
