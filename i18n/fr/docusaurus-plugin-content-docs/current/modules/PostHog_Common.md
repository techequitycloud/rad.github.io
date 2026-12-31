---
title: "PostHog Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module PostHog — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/PostHog_Common.md @ 2ea88681 sha256:caf08f66ef0a -->

# PostHog Common — Configuration d'application partagée {#posthog-common--shared-application-configuration}

`PostHog_Common` est la **couche application partagée** pour PostHog. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à PostHog sur laquelle s'appuie [PostHog_GKE](PostHog_GKE.md). Contrairement à la plupart des paires d'applications de ce catalogue, il n'y a délibérément **aucune variante `PostHog_CloudRun`** — le pipeline d'événements de PostHog impose l'utilisation de Kafka (ingestion) et de ClickHouse (le magasin d'événements analytiques), tous deux des services stateful et de longue durée incompatibles avec le modèle sans serveur (serverless) et de mise à l'échelle à zéro de Cloud Run — de sorte que `PostHog_GKE` est le seul consommateur de cette couche. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède pas ses propres entrées d'UI de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement PostHog, consultez le guide de la plateforme ([PostHog_GKE](PostHog_GKE.md)) et le guide du socle ([App_GKE](App_GKE.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par PostHog_Common | Où cela se manifeste |
|---|---|---|
| Image de conteneur | Build personnalisé léger `FROM posthog/posthog` ajoutant un point d'entrée cloud ainsi qu'une substitution `docker-boot.sh` ; compilation via Cloud Build avec l'argument de build `POSTHOG_VERSION` spécifique à l'application | Sortie `container_image` du déploiement de la plateforme |
| Résolution de version | `latest` désigne la version testée avec ce module, et non la plus récente de Docker Hub : les migrations de base de données de PostHog ne fonctionnent qu'avec un ClickHouse de la même génération. | Tag d'image sur le conteneur déployé |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** (`POSTGRES_15`) — héberge uniquement les métadonnées de l'application Django (utilisateurs, équipes, feature flags, tableaux de bord) ; aucune donnée analytique | §Database dans le guide de la plateforme |
| Bootstrap de la base de données | Définit le job `db-init` du premier déploiement qui crée la base de données, l'utilisateur et les privilèges. Aucune extension — tout le stockage analytique se fait dans ClickHouse | Sortie `initialization_jobs` |
| Stockage objet | Déclare un unique bucket Cloud Storage, accédé via le **client natif compatible S3** de PostHog pointant vers l'API d'interopérabilité S3 de GCS — un compte de service dédié + une paire de clés HMAC, et NON un montage GCS FUSE | Sortie `storage_buckets`, sortie `storage_sa_email` |
| Secrets | Génère `SECRET_KEY` (clé de signature Django), `ENCRYPTION_SALT_KEYS` (la propre clé du site pour les identifiants qu'il stocke) et une paire de clés d'accès/secrètes HMAC d'interopérabilité S3 ; génère le premier mot de passe de `admin@example.com` (sortie `admin_password_secret_id`) ; transmet un secret externe `CLICKHOUSE_PASSWORD` ou en génère un lorsque `generate_clickhouse_password = true` (défini par `PostHog_GKE` pour son ClickHouse intégré) | Secret Manager, via la sortie `secret_ids` |
| Paramètres principaux | `CLICKHOUSE_DATABASE`/`USER`/`SECURE`/`VERIFY`, `OBJECT_STORAGE_*`, `IS_BEHIND_PROXY`, `DISABLE_SECURE_SSL_REDIRECT` | Comportement de l'application dans le guide de la plateforme |
| Contrôles de santé | Fournit les sondes de démarrage/de vivacité par défaut ciblant `/_readyz` et `/_livez` | §Observability dans le guide de la plateforme |
| Explicitement NON fourni ici | Résolution des points de terminaison ClickHouse/Kafka et le broker Redpanda / ClickHouse `additional_services` groupé — ceux-ci nécessitent des noms DNS de service locaux à GKE connus uniquement au niveau de la variante `PostHog_GKE` | Voir le câblage propre à `PostHog_GKE` |

---

## 2. Image de conteneur et point d'entrée {#2-container-image-and-entrypoint}

L'image personnalisée encapsule `posthog/posthog:<version>` avec **deux** scripts, superposés à l'image amont sans modifier son propre `ENTRYPOINT` — l'étape finale en amont est construite sur la base de serveur d'application `nginx/unit` (`unit:*-python3.13`), dont le point d'entrée hérité peut effectuer des tâches de bootstrap au-delà de « exec le CMD », de sorte que seul `CMD` est remplacé :

- **`cloud-entrypoint.sh`** — L'hybride Django/Node de PostHog lit des chaînes de connexion DSN complètes (`DATABASE_URL`, `REDIS_URL`), et non des variables hôte/port/utilisateur distinctes (confirmé par `posthog/settings/data_stores.py`). Par conséquent, le point d'entrée les compose à partir des primitives `DB_*`/`REDIS_*` injectées par le socle au démarrage du conteneur, plutôt que de s'en remettre aux références `$(VAR)` de Kubernetes (qui ne se résolvent que face aux entrées d'environnement définies *plus tôt* dans la liste rendue par ordre alphabétique — un piège d'ordre déjà documenté pour Immich et GoToSocial dans ce catalogue). Il échoue également rapidement (fail-fast) avec une erreur claire si `REDIS_HOST`, `CLICKHOUSE_HOST` ou `KAFKA_HOSTS` est vide — ces trois éléments sont obligatoires pour que PostHog fonctionne.
- **`docker-boot.sh`** — Un remplacement du propre `./bin/docker` de l'amont, exécutant la séquence identique `migrate` → `(celery worker+beat, backgrounded)` → `gunicorn/docker-server`, **moins** la ligne `./bin/posthog-node`. Voir la section 6.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

PostHog requiert **PostgreSQL** uniquement pour ses propres métadonnées d'application Django — `PostHog_Common` épingle `POSTGRES_15`. **Chaque événement analytique, enregistrement de personne et index d'enregistrement de session réside dans ClickHouse, et non dans Postgres.** Lors du premier déploiement, un job ponctuel (`db-init`, `postgres:15-alpine`, délai d'attente de 600 s) exécute `scripts/db-init.sh`, ce qui permet de manière idempotente de :

1. Détecter le socket Unix Cloud SQL Auth Proxy (avec repli sur `DB_IP`/`DB_HOST` via TCP),
2. Attendre que PostgreSQL soit joignable,
3. Créer (ou mettre à jour) l'utilisateur de l'application avec le mot de passe généré,
4. Créer (ou reconfigurer) la base de données de l'application avec cet utilisateur comme propriétaire,
5. Accorder tous les privilèges sur la base de données et le schéma `public`.

Aucune extension PostgreSQL n'est installée — contrairement à de nombreuses applications de ce catalogue, PostHog n'en a pas besoin. Le job peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

---

## 4. Stockage objet — Interopérabilité S3, pas GCS FUSE {#4-object-storage--s3-interop-not-gcs-fuse}

PostHog ne dispose d'**aucune bibliothèque de médias sur le système de fichiers** : les enregistrements de rediffusion de sessions (session-replay) et les exportations de données transitent par le client natif compatible S3 de PostHog, pointé vers l'API XML d'interopérabilité S3 de GCS via un compte de service dédié et une paire de clés HMAC (le même modèle déjà éprouvé dans ce catalogue par `GoToSocial_Common`). Par conséquent, cette couche ne déclare aucun volume GCS FUSE.

```bash
gcloud storage buckets list --project "$PROJECT"
```

L'adresse e-mail du compte de service de stockage est exposée en tant que sortie `storage_sa_email` ; `PostHog_GKE` lui octroie directement `roles/storage.objectAdmin` sur le bucket créé par le socle (en associant le compte de service de cette couche au bucket créé par le socle), plutôt que de dépendre de l'ensemble du module d'application — PostHog peut démarrer sans que le stockage objet ne soit joignable (les téléversements échouent simplement jusqu'à ce que l'attribution prenne effet).

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

Valeurs d'environnement par défaut injectées dans `config.environment_variables` (les valeurs `environment_variables` fournies par l'appelant sont fusionnées par-dessus) :

| Variable | Valeur | Notes |
|---|---|---|
| `CLICKHOUSE_DATABASE` / `CLICKHOUSE_USER` | `posthog` / `default` | Base de données et nom d'utilisateur ClickHouse |
| `CLICKHOUSE_SECURE` / `CLICKHOUSE_VERIFY` | `"false"` | Trafic intra-VPC / intra-cluster — pas de TLS |
| `OBJECT_STORAGE_ENABLED` / `_ENDPOINT` / `_BUCKET` / `_REGION` / `_FORCE_PATH_STYLE` | Configuration d'interopérabilité S3 | Voir la section 4 |
| `IS_BEHIND_PROXY` | `"true"` | Le LoadBalancer/Gateway de GKE effectue la terminaison en externe |
| `DISABLE_SECURE_SSL_REDIRECT` | `"true"` | Empêche une boucle de redirection HTTPS derrière le proxy interne |

Valeurs de dimensionnement par défaut : `cpu_limit = "4000m"`, `memory_limit = "8Gi"` — toutes deux augmentées par rapport aux valeurs par défaut génériques après vérification en direct de la séquence d'importation/migration au premier démarrage, particulièrement lourde pour PostHog.

**Non défini ici :** `CLICKHOUSE_HOST`/`PORT`, `KAFKA_HOSTS` et `SITE_URL` dépendent de noms de ressources connus uniquement au niveau de la variante `PostHog_GKE` (un point de terminaison externe, ou le nom DNS de service du repli intégré au module) et y sont injectés via `module_env_vars`. Le broker Redpanda groupé et le repli ClickHouse optionnel intégré au module sont également câblés directement dans `PostHog_GKE` de sorte que leur structure de liste `additional_services` (y compris les noms de service) soit connue au moment de l'apply Terraform.

---

## 6. Le serveur de plugins Node.js manquant — une lacune amont connue {#6-the-missing-nodejs-plugin-server--a-known-upstream-gap}

Vérifié en direct (22-07-2026, à la fois sur `:latest` et sur un build plus ancien de 6 jours) : l'image actuelle `posthog/posthog` ne livre plus du tout `/code/nodejs`. Le propre script de démarrage `bin/posthog-node` de PostHog essaie toujours inconditionnellement de faire un `cd` dans ce répertoire et de l'exécuter, enveloppé dans une « boucle de résilience » infinie qui réessaie toutes les 2 secondes indéfiniment sans jamais s'arrêter. Comme cela s'exécute en arrière-plan à l'intérieur de `bin/docker-worker` (lui-même lancé en arrière-plan depuis `bin/docker`), le conteneur externe ne plante jamais — mais la boucle serrée de plantage-nouvel essai maintient le processeur à ~100 % indéfiniment, privant de ressources le processus qui doit répondre à temps à la sonde de démarrage `/_readyz`. De l'extérieur, cela ressemble exactement à « démarre correctement mais ne devient jamais Ready », sans aucune erreur évidente dans les logs visibles.

`docker-boot.sh` (section 2) contourne ce problème en exécutant tout le reste de manière identique et en omettant la ligne `./bin/posthog-node`. Il s'agit manifestement d'une lacune amont authentique — une grande partie de la logique d'ingestion/traitement a visiblement migré vers des applications Python `products.*` dans la même image, de sorte que le composant Node est peut-être simplement devenu vestigial à présent — plutôt que quelque chose de réparable en épinglant un tag plus ancien. **Les opérateurs doivent le savoir :** l'ingestion principale d'événements et l'analytique fonctionnent correctement sous cette substitution ; les fonctionnalités dépendant de plugins qui reposaient spécifiquement sur le serveur de plugins Node pourraient ne pas fonctionner, jusqu'à ce que l'amont le rétablisse ou achève la migration s'en éloignant.

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut ciblent les propres points de terminaison de santé de PostHog (vérifiés à la source par rapport à `posthog/health.py`) :

- **`GET /_readyz`** — vérifications des dépendances approfondies (état de la migration Postgres, ClickHouse, Kafka, broker Celery, cache). `failure_threshold = 145` avec une période de 10 secondes (~25 minutes) est délibérément grand — vérifié en direct sur une base de données Cloud SQL fraîche, l'étape `migrate` Django intégrée de PostHog exécute son historique de migration multi-application complet et très volumineux, et a dépassé un budget précédent plus restreint.
- **`GET /_livez`** — la vérification de vivacité légère ; ne vérifie pas les dépendances en aval.

Toutes deux ne sont pas authentifiées — les sondes s'exécutent sans authentification, de sorte qu'un point de terminaison protégé par authentification renverrait 401/403 et bloquerait le déploiement.

---

## 8. Sorties {#8-outputs}

| Sortie | Type | Description |
|---|---|---|
| `config` | `object` | Configuration complète de l'application (image + configuration de build, port, contrat de base de données, variables d'environnement, job `db-init`, sondes). |
| `secret_ids` | `map(string)` | `SECRET_KEY`, `ENCRYPTION_SALT_KEYS` (sauf si le propriétaire le définit), `OBJECT_STORAGE_ACCESS_KEY_ID`, `OBJECT_STORAGE_SECRET_ACCESS_KEY` et `CLICKHOUSE_PASSWORD` (lorsqu'un secret externe est défini ou qu'un secret est généré). |
| `secret_values` | `map(string)` | `{}` (sensible). |
| `admin_password_secret_id` | `string` | Secret de Secret Manager contenant le premier mot de passe de `admin@example.com`. |
| `storage_buckets` | `list(object)` | Un bucket unique (`name_suffix = "storage"`). |
| `resolved_version` | `string` | Tag d'image réellement déployé — égal à `application_version` inchangé. |
| `path` | `string` | Chemin absolu vers le répertoire de ce module. |
| `resource_prefix` | `string` | Préfixe de nommage des ressources (transmis depuis l'entrée). |
| `service_name` | `string` | `<application_name><resource_prefix>`. |
| `storage_sa_email` | `string` | E-mail du compte de service HMAC du stockage objet — `PostHog_GKE` lui octroie `roles/storage.objectAdmin`. |

---

Pour la configuration spécifique à PostHog et orientée utilisateur (variables par groupe, sorties et explication de la manière d'explorer chaque service depuis la Console et la CLI), consultez le guide de la plateforme :
**[PostHog_GKE](PostHog_GKE.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [PostHog sur GKE Autopilot](PostHog_GKE.md) — cette configuration déployée sur GKE.
