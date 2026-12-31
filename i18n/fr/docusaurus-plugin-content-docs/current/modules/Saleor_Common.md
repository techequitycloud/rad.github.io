---
title: "Saleor Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Saleor — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Saleor_Common.md @ 2ea88681 sha256:5c6160e01b65 -->

# Saleor Common — Configuration partagée de l'application {#saleor-common--shared-application-configuration}

`Saleor_Common` est la **couche application partagée** pour Saleor. Elle n'est pas déployée
de manière autonome ; elle fournit plutôt la configuration spécifique à Saleor sur laquelle
s'appuient à la fois [Saleor_GKE](Saleor_GKE.md) et [Saleor_CloudRun](Saleor_CloudRun.md), afin
que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne
configurent jamais directement cette couche — elle ne possède aucune entrée d'interface utilisateur de déploiement — mais
comprendre ce qu'elle fournit explique les valeurs par défaut visibles dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Saleor, consultez les guides de plateforme
([Saleor_GKE](Saleor_GKE.md), [Saleor_CloudRun](Saleor_CloudRun.md)) et les
guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Saleor_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `SECRET_KEY` (clé de signature Django), `RSA_PRIVATE_KEY` (paire de clés de signature JWT) et `DJANGO_SUPERUSER_PASSWORD`, le tout dans **Secret Manager** | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Encapsule l'image officielle `ghcr.io/saleor/saleor` avec un entrypoint personnalisé ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge, indépendamment de la propre variable `database_type` du module appelant | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit la paire de jobs du premier déploiement `db-init` → `db-migrate` (création de rôle/base de données, puis migrations Django) | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket **Cloud Storage** `media` | Sortie `storage_buckets` |
| Traitement en arrière-plan | Démarre un worker Celery colocalisé + un planificateur beat en tant que processus en arrière-plan à l'intérieur du conteneur principal | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/health/` | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Trois secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont
jamais définis en texte clair :

- **`SECRET_KEY`** — une chaîne aléatoire de 50 caractères. Clé de signature
  cryptographique de Django, utilisée pour la signature de sessions/cookies et d'autres opérations cryptographiques.
- **`RSA_PRIVATE_KEY`** — une clé privée RSA de 2048 bits (PEM), générée une seule fois via
  la ressource `tls_private_key` de Terraform. Saleor lit ceci directement comme
  `settings.RSA_PRIVATE_KEY` (confirmé dans `saleor/core/jwt_manager.py`) pour signer
  chaque jeton d'accès/de rafraîchissement JWT qu'il émet. **Ne doit jamais être pivotée à la légère** —
  sans clé stable, Saleor revient à en générer une temporaire à chaque
  redémarrage, invalidant chaque jeton émis et obligeant chaque session à
  s'réauthentifier.
- **`DJANGO_SUPERUSER_PASSWORD`** — une chaîne aléatoire de 24 caractères. Mot de passe du
  compte superutilisateur de bootstrap, garanti de manière idempotente à chaque démarrage du conteneur via
  `manage.py createsuperuser --email <SALEOR_SUPERUSER_EMAIL> --noinput` (sans effet si
  l'utilisateur existe déjà).

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~saleor-key OR name~saleor-rsa-key OR name~saleor-admin-password"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son
nom de secret est indiqué dans les sorties de déploiement de la plateforme
(`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle
de secret partagé.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Saleor nécessite **PostgreSQL 15** ; le moteur est fixé par `Saleor_Common` et MySQL
ou d'autres moteurs ne sont pas pris en charge, quelle que soit la valeur de la propre variable `database_type`
du module appelant `Saleor_CloudRun`/`Saleor_GKE`. Lors du
premier déploiement, deux jobs séquentiels s'exécutent :

1. **`db-init`** (`postgres:15-alpine`, `db-init.sh`) — se connecte via le proxy
   d'authentification Cloud SQL et crée de manière idempotente la base de données de l'application et le rôle.
2. **`db-migrate`** (image de l'application, `depends_on_jobs = ["db-init"]`,
   `migrate.sh`) — exécute `python3 manage.py migrate --noinput` sur le schéma nouvellement
   créé.

Les deux jobs sont idempotents et peuvent être relancés sans risque. Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties de déploiement de la plateforme.
Les extensions `pg_trgm`, `unaccent`, `hstore` et `citext` sont déclarées comme toujours
activées dans l'objet `config` assemblé (`enable_postgres_extensions = true`,
`postgres_extensions = ["pg_trgm", "unaccent", "hstore", "citext"]`), indépendamment
des propres variables `enable_postgres_extensions`/`postgres_extensions`
du module appelant.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

L'image personnalisée est un wrapper léger `FROM ghcr.io/saleor/saleor:${SALEOR_VERSION}`
(par défaut `3.23`), ajoutant uniquement un script d'entrypoint cloud :

- **ARG de version spécifique à l'application.** L'ARG de build `SALEOR_VERSION` du Dockerfile est
  intentionnellement distinct du `APP_VERSION` générique du Socle (que le
  Socle injecte dans `build_args` et forcerait autrement le tag invalide
  `saleor:latest`) ; `Saleor_Common` associe `application_version == "latest"` à la
  valeur par défaut épinglée `3.23`.
- **Compose `DATABASE_URL` au démarrage du conteneur.** Le mot de passe de la base de données étant un
  secret d'exécution inconnu au moment du plan et Cloud Run n'interpolant pas les références de variables d'environnement `$(VAR)`
  de la même manière que Kubernetes, l'entrypoint construit un DSN `postgres://`
  encodé en URL à partir des variables `DB_*` injectées par le Socle, en bifurquant selon que
  `DB_HOST` est un répertoire de sockets Unix (Cloud Run) ou un hôte TCP (Cloud Run `DB_IP`
  / la boucle de rebouclage du proxy d'authentification Cloud SQL de GKE).
- **Compose `CACHE_URL`/`CELERY_BROKER_URL`** à partir de `REDIS_HOST`/`REDIS_PORT` lorsque
  Redis est activé (bases de données Redis logiques séparées : `/0` pour le cache, `/1` pour le broker Celery).
- **Amorce optionnellement le superutilisateur** — idempotent, conditionné au fait que
  `SALEOR_SUPERUSER_EMAIL` et `DJANGO_SUPERUSER_PASSWORD` soient tous deux définis.
- **Démarre le worker Celery + le planificateur beat en arrière-plan** chaque fois que la
  commande du conteneur est le `uvicorn` par défaut (c'est-à-dire le serveur API principal, et non un job d'initialisation invoquant directement son propre script) — `celery -A saleor
  --app=saleor.celeryconf:app worker --loglevel=info -B &`, avec un
  piège `TERM`/`INT`
  qui arrête proprement le worker à l'arrêt.
- **Redéclare le `CMD` de l'image de base tel quel** dans le Dockerfile wrapper — Docker
  ne reporte `CMD` que lorsqu'un Dockerfile enfant laisse `ENTRYPOINT` intact,
  ainsi déclarer un nouveau `ENTRYPOINT` (le script d'entrypoint cloud) élimine silencieusement
  le `CMD` hérité à moins qu'il ne soit redéclaré exactement
  (`uvicorn saleor.asgi:application --host=0.0.0.0 --port=8000 --workers=2 ...`,
  confirmé via `docker inspect` de l'image en amont).

**Pourquoi le worker Celery est colocalisé plutôt qu'un conteneur secondaire (sidecar) ou une entrée `additional_services` :**
`additional_services` n'accepte qu'une référence `image` pré-construite, mais le
worker a besoin de la même image wrapper légère construite sur mesure dont le chemin
Artifact Registry n'est connu que *à l'intérieur* du module Socle (le référencer en retour dans
`additional_services` depuis le module appelant créerait un cycle au moment du plan). Sur GKE,
un déploiement séparé s'exécuterait également sous son propre ServiceAccount plutôt que sous celui
de l'application principale. C'est pourquoi `cpu_always_allocated` prend par défaut `true` sur les deux
plateformes — le worker a besoin d'un processeur en continu entre les requêtes, et pas seulement lors du
traitement des requêtes.

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

`Saleor_Common` établit l'environnement de référence afin que l'application démarre
correctement au premier lancement :

- **`ALLOWED_HOSTS = "*"`** — protection standard de l'en-tête d'hôte Django, assouplie
  car la plateforme se trouve déjà derrière la propre passerelle de Cloud Run/GKE.
- **`SALEOR_SUPERUSER_EMAIL`** — injecté à partir de la propre variable `admin_email`
  de `Saleor_Common` (par défaut `admin@example.com`), uniquement lorsqu'elle n'est pas vide. Ni
  `Saleor_CloudRun` ni `Saleor_GKE` n'exposent cela comme une variable visible par l'utilisateur — il s'agit
  toujours de la valeur par défaut propre au module Common, sauf si le fichier de câblage est modifié directement.
- **Port de conteneur `8000`** — port de liaison par défaut d'uvicorn, confirmé via
  `docker inspect` de l'image de base.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `/health/` — l'endpoint de santé non authentifié de Saleor,
dont il est confirmé qu'il renvoie `200` dès que le serveur ASGI accepte les connexions (à la fois lors des tests de conteneurs locaux et en direct sur les deux plateformes déployées).

- **Cloud Run** utilise des sondes HTTP ciblant `/health/` avec un délai initial de 20 secondes
  et un seuil de 20 échecs (période de 15 secondes) pour le démarrage, ainsi qu'un délai initial de 30 secondes / un seuil de 3 échecs pour la vivacité.
- **GKE** utilise le même chemin `/health/` avec un délai initial de démarrage de 90 secondes
  (laissant le temps à `db-migrate` de se terminer en premier) et un délai initial de vivacité de 60 secondes.

---

## 7. Stockage objet {#7-object-storage}

Un bucket Cloud Storage dédié (`name_suffix = "media"`) est déclaré ici et
provisionné par le socle, qui accorde également au compte de service de la charge de travail un accès en lecture/écriture. Le bucket est provisionné dans la région de déploiement avec
`public_access_prevention = "inherited"`. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

Aucun autre volume GCS ou stockage NFS n'est configuré pour Saleor au-delà de cette valeur par défaut.

---

Pour la configuration spécifique à Saleor et visible par l'utilisateur (variables par groupe, sorties,
et comment explorer chaque service depuis la console et la CLI), consultez les guides de plateforme :
**[Saleor_GKE](Saleor_GKE.md)** et **[Saleor_CloudRun](Saleor_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Saleor sur Google Cloud Run](Saleor_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Saleor sur GKE Autopilot](Saleor_GKE.md) — cette configuration déployée sur GKE.
