---
title: "Tandoor Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Tandoor — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Tandoor_Common.md @ 2ea88681 sha256:47e7338aa88b -->

# Tandoor Common — Configuration d'application partagée {#tandoor-common--shared-application-configuration}

`Tandoor_Common` est la **couche application partagée** pour Tandoor. Elle n'est pas déployée de manière autonome ; elle fournit plutôt la configuration spécifique à Tandoor sur laquelle s'appuient à la fois [Tandoor_GKE](Tandoor_GKE.md) et [Tandoor_CloudRun](Tandoor_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune entrée d'interface utilisateur de déploiement qui lui soit propre — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut visibles dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Tandoor, consultez les guides de plateforme ([Tandoor_GKE](Tandoor_GKE.md), [Tandoor_CloudRun](Tandoor_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Tandoor_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère une `SECRET_KEY` Django (50 caractères) et le mot de passe initial du superutilisateur (20 caractères) et stocke les deux dans **Secret Manager** | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Déploie directement l'image officielle `vabene1111/recipes` — aucun build personnalisé, aucun wrapper de point d'entrée | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job `db-init` du premier déploiement qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Bootstrap du superutilisateur | Définit le job `create-superuser` (dépend de `db-init`) qui applique les migrations et crée le compte superutilisateur Django initial | Sortie `initialization_jobs` |
| Stockage objet | Déclare le compartiment **Cloud Storage** `data` (pour les images de recettes) | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement Tandoor de base : `DB_ENGINE`, `ALLOWED_HOSTS`, `PGSSLMODE`, nom d'utilisateur/e-mail du superutilisateur | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage par défaut (`/accounts/login/`) / sonde de vivacité (TCP) | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager :

- **`SECRET_KEY`** — une chaîne aléatoire de 50 caractères. Utilisée par Django pour signer les sessions, les jetons CSRF et les liens de réinitialisation de mot de passe. La faire pivoter après le premier démarrage invalide toutes les sessions actives ainsi que tous les jetons signés en cours de route. Tandoor ne possède pas de valeur par défaut en amont définissable par variable d'environnement, ce module en génère donc une (rerenant le propre modèle de `Django_Common`).
- **`DJANGO_SUPERUSER_PASSWORD`** — une chaîne aléatoire de 20 caractères. Utilisée uniquement par le job d'initialisation `create-superuser` pour initialiser le compte administrateur initial. Contrairement à Mealie (qui intègre un `changeme@example.com`/`MyPassword` fixe et non documenté sans mécanisme de contournement), Tandoor obtient un véritable identifiant unique à chaque déploiement.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~secret-key OR name~superuser-password"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Tandoor requiert **PostgreSQL 15** ; le moteur est figé et aucun autre moteur n'est pris en charge. Le propre `boot.sh` de Tandoor interroge `pg_isready` avant de continuer — pas de connexion paresseuse — la base de données doit donc être accessible au démarrage du conteneur.

Deux jobs d'initialisation s'exécutent lors du premier déploiement, selon l'ordre des dépendances :

1. **`db-init`** (`postgres:15-alpine`) de manière idempotente :
   - Détecte le socket Unix du proxy d'authentification Cloud SQL et le mappe pour l'accès de `psql`,
   - Attend que PostgreSQL soit accessible,
   - Crée (ou met à jour) le rôle applicatif avec le mot de passe généré,
   - Crée (ou reconfigure) la base de données applicative possédée par ce rôle,
   - Accorde tous les privilèges,
   - Signale au proxy d'authentification Cloud SQL de s'arrêter proprement.
2. **`create-superuser`** (dépend de `db-init`, utilise l'image Tandoor principale) de manière idempotente :
   - Réexporte les éléments standard de la plateforme `DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER`/`DB_PASSWORD` vers les noms `POSTGRES_*` que les paramètres Django de Tandoor lisent réellement (l'alias `db_*_env_var_name` ne s'applique qu'au conteneur de service principal, pas aux jobs d'initialisation),
   - Applique les migrations Django (`manage.py migrate --noinput`) par mesure de sécurité — le job d'initialisation pouvant s'exécuter avant le premier démarrage du conteneur principal,
   - Vérifie si le nom d'utilisateur du superutilisateur configuré existe déjà,
   - Si ce n'est pas le cas, exécute `python manage.py createsuperuser --noinput`, qui lit `DJANGO_SUPERUSER_USERNAME` / `DJANGO_SUPERUSER_EMAIL` / `DJANGO_SUPERUSER_PASSWORD` depuis l'environnement.

Les deux jobs peuvent être réexécutés en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur {#4-container-image}

`Tandoor_Common` déploie directement `vabene1111/recipes` — `image_source =
"prebuilt"`, aucune étape Cloud Build, aucun wrapper de point d'entrée. Tandoor est un véritable conteneur tout-en-un : nginx s'exécute *à l'intérieur* de celui-ci et fait office de proxy vers gunicorn via un socket Unix (confirmé par le propre `boot.sh` de l'image), de sorte qu'aucun sidecar nginx ou entrée `additional_services` n'est nécessaire — c'est plus simple que certaines applications multi-processus de ce catalogue. Tandoor publie un véritable tag `latest`, de sorte que `application_version` passe directement comme tag d'image.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Tandoor_Common` établit l'environnement de base de Tandoor afin que l'application démarre correctement lors du premier lancement :

- **`DB_ENGINE = "django.db.backends.postgresql"`** — sélectionne le véritable backend Postgres.
- **`ALLOWED_HOSTS = "*"`** — requis car le nom d'hôte assigné par Cloud Run / GKE n'est connu qu'après le déploiement ; correspond au modèle établi pour les images pré-construites de la famille Django dans ce catalogue (Netbox, Paperless, Saleor).
- **`PGSSLMODE`** — défini via la variable `db_ssl_mode` : `"require"` sur Cloud Run (l'alias `db_host_env_var_name` se résout vers l'IP privée brute de Cloud SQL, qui rejette le TCP non chiffré), `"prefer"` sur GKE (la boucle locale du sidecar du proxy d'authentification Cloud SQL est déjà en texte clair).
- **`DJANGO_SUPERUSER_USERNAME` / `DJANGO_SUPERUSER_EMAIL`** — paramètres simples et non sensibles consommés par le job `create-superuser` (`admin` / `admin@example.com` par défaut).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `/accounts/login/` (démarrage) et un test d'écoute sur port TCP (vivacité) :

- **Démarrage** — HTTP `/accounts/login/`, vue de connexion publique non authentifiée de Django. Elle ne renvoie le code 200 qu'une fois que l'application s'est connectée à Postgres et a appliqué les migrations, ce qui en fait un véritable signal de disponibilité (readiness). Tandoor ne possède pas de point de terminaison de santé/informations dédié, celui-ci s'y substitue donc.
- **Vivacité** — TCP (écoute de port uniquement). Un problème transitoire de base de données ne doit pas faire basculer une instance qui a déjà passé la sonde de démarrage en revérifiant une page proche de l'authentification.

---

## 7. Stockage objet {#7-object-storage}

Un compartiment **Cloud Storage** `data` dédié (pour les images de recettes) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Il **est** monté automatiquement : `Tandoor_Common` déclare une entrée `gcs_volumes` montant `gcs-<app><prefix>-data` sur `/opt/recipes/mediafiles` (le `MEDIA_ROOT` de Tandoor) avec `implicit-dirs,uid=0,gid=0,file-mode=0644,dir-mode=0755` — sans cela, les images de recettes importées résideraient sur le disque éphémère du conteneur et seraient perdues à chaque redémarrage. Un paramètre `gcs_volumes` fourni par l'opérateur l'emporte toujours (le socle le privilégie). `STATIC_ROOT` se régénère à chaque démarrage et ne nécessite aucune persistance.

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Tandoor et destinée à l'utilisateur (variables par groupe, sorties et méthodes d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Tandoor_GKE](Tandoor_GKE.md)** et **[Tandoor_CloudRun](Tandoor_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Tandoor sur Google Cloud Run](Tandoor_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Tandoor sur GKE Autopilot](Tandoor_GKE.md) — cette configuration déployée sur GKE.
