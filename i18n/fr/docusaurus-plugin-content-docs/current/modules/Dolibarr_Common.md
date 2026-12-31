---
title: "Dolibarr Common — Configuration applicative partagée"
description: "Référence de configuration partagée pour le module Dolibarr — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Dolibarr_Common.md @ 2ea88681 sha256:800103f4c5c6 -->

# Dolibarr Common — Configuration applicative partagée {#dolibarr-common--shared-application-configuration}

`Dolibarr_Common` est la **couche application partagée** pour Dolibarr. Elle n'est pas déployée de manière isolée ; elle fournit plutôt la configuration spécifique à Dolibarr sur laquelle reposent à la fois [Dolibarr_GKE](Dolibarr_GKE.md) et [Dolibarr_CloudRun](Dolibarr_CloudRun.md), afin que les deux variantes de la plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Dolibarr, consultez les guides de plateforme ([Dolibarr_GKE](Dolibarr_GKE.md), [Dolibarr_CloudRun](Dolibarr_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Dolibarr_Common | Où cela apparaît |
|---|---|---|
| Identifiants administrateur | Génère le mot de passe administrateur du premier démarrage (`DOLI_ADMIN_PASSWORD`, 24 caractères) et un sel par instance (`DOLI_INSTANCE_UNIQUE_ID`, hexadécimal de 16 octets) et stocke les deux dans **Secret Manager** | Injecté en tant que variables d'environnement secrètes du conteneur SERVICE ; récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Build personnalisé et léger de l'image officielle `dolibarr/dolibarr` (php:apache) avec un point d'entrée enveloppe (wrapper entrypoint) ; construit via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** (`MYSQL_8_0`) comme moteur | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage objets | Déclare le bucket de documents **Cloud Storage** (`dolibarr-documents`) | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement Dolibarr de base : pilote de base de données, installation automatique, mode production, identifiant administrateur, URL racine | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage TCP par défaut et la sonde de vivacité HTTP ciblant `/` (la page de connexion) | § Observabilité dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais définis en texte clair :

- **`DOLI_ADMIN_PASSWORD`** — un mot de passe de 24 caractères (caractères spéciaux désactivés pour qu'il soit facile à copier/coller pour la connexion de l'opérateur), stocké sous la forme `secret-<prefix>-<app>-admin-password`. C'est le mot de passe du compte administrateur du premier démarrage dont le nom d'utilisateur est `DOLI_ADMIN_LOGIN` (par défaut `admin`). L'installateur de Dolibarr l'utilise au premier démarrage lors de la création du compte super-administrateur ; le modifier dans Secret Manager une fois le compte créé ne modifie **pas** rétroactivement le mot de passe du compte (cela doit être fait directement dans Dolibarr).
- **`DOLI_INSTANCE_UNIQUE_ID`** — une chaîne hexadécimale de 16 octets stockée sous la forme `secret-<prefix>-<app>-instance-id`, utilisée comme sel de sécurité par instance (par exemple, pour les URL de cron et la signature de jetons). Maintenez-le stable tout au long du cycle de vie du déploiement.

Les deux sont injectés directement en tant que variables d'environnement secrètes du conteneur SERVICE avec les noms exacts ci-dessus (via la sortie `secret_ids` du module) ; le fichier `docker-run.sh` de Dolibarr les lit tels quels. Le mot de passe de la base de données est généré et géré séparément par le socle ; nom du secret indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).

Récupérez les secrets après le déploiement :

```bash
# List Dolibarr secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~admin-password OR name~instance-id"

# Read the generated admin password (use with the DOLI_ADMIN_LOGIN username):
gcloud secrets versions access latest --secret=<admin-password-secret-name> --project "$PROJECT"
```

Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Dolibarr s'exécute sur **Cloud SQL for MySQL 8.0** (`MYSQL_8_0`) ; le moteur est fixé par cette couche. Lors du premier déploiement, un job unique (`db-init`) s'exécute à l'aide de `mysql:8.0-debian` et effectue de manière idempotente les actions suivantes :

1. Localise la connexion Cloud SQL — un socket Unix sous `/cloudsql` lorsque le volume/sidecar Auth Proxy est monté, sinon en TCP via l'adresse IP privée de l'instance (`DB_IP`),
2. Attend que MySQL soit joignable sur le port 3306,
3. Crée (ou réaligne) l'utilisateur de l'application avec le mot de passe généré (`CREATE USER IF NOT EXISTS … ; ALTER USER …`),
4. Crée la base de données de l'application (`CREATE DATABASE IF NOT EXISTS`),
5. Accorde tous les privilèges sur cette base de données à l'utilisateur de l'application,
6. Vérifie que l'utilisateur de l'application peut se connecter (réchauffant également le cache côté serveur `caching_sha2_password`), puis signale au sidecar Cloud SQL Auth Proxy de s'arrêter proprement.

Le job peut être relancé en toute sécurité (`execute_on_apply = true`, `max_retries = 3`). Un second job, `dolibarr-install`, installe ensuite une base de données vide ou met à niveau une base plus ancienne à l'aide des outils propres à Dolibarr, avant que le site ne soit remplacé. Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un build léger : `FROM dolibarr/dolibarr:<DOLIBARR_VERSION>` (l'image PHP/Apache officielle) plus un point d'entrée enveloppe (`dolibarr-entrypoint.sh`) qui s'exécute avant le fichier `docker-run.sh` de l'image de base.

- **Associe `DB_*` à `DOLI_DB_*`** — la plateforme injecte les variables standard `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` limitées au locataire (tenant) ; Dolibarr lit à la place `DOLI_DB_HOST`, `DOLI_DB_HOST_PORT`, `DOLI_DB_NAME`, `DOLI_DB_USER`, `DOLI_DB_PASSWORD`. Le point d'entrée associe par alias les valeurs injectées aux noms `DOLI_DB_*` au moment de l'exécution.
- **Préfère les valeurs injectées `DB_*` aux valeurs par défaut de l'image au moment du build.** L'image officielle intègre `DOLI_DB_HOST=mysql` / `DOLI_DB_NAME=dolidb`, de sorte que ces valeurs ne sont déjà pas vides à l'exécution. Le point d'entrée utilise la préséance `${DB_HOST:-${DOLI_DB_HOST}}` afin que le véritable hôte Cloud SQL de la plateforme l'emporte — sinon Dolibarr attendrait indéfiniment un hôte nommé `mysql` et la sonde de démarrage ne passerait jamais.
- **Passe le relais à l'image de base** — `exec docker-run.sh "$@"` écrit le fichier de configuration de Dolibarr et démarre Apache (`apache2-foreground`) sur le port 80. La base de données n'est pas modifiée ici.

Le tag de base est contrôlé par un ARG de build **spécifique à l'application** `DOLIBARR_VERSION` (et non le paramètre générique `APP_VERSION` que le socle injecte et écraserait autrement) ; `application_version = "latest"` est associé à un tag épinglé et valide connu (`24.0.4`) au moment du build.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Dolibarr_Common` établit l'environnement de base afin que l'application s'installe et démarre correctement au premier lancement :

- **`DOLI_DB_TYPE = "mysqli"`** — le pilote MySQL utilisé par Dolibarr.
- **`PHP_INI_MEMORY_LIMIT`, `PHP_INI_UPLOAD_MAX_FILESIZE`, `PHP_INI_POST_MAX_SIZE`** — provenant de `php_memory_limit`, `upload_max_filesize` et `post_max_size`.
- **`DOLI_INIT_DEMO = "0"`** — ne pas charger de données de démonstration.
- **`DOLI_PROD = "1"`** — mode production (erreurs verbeuses désactivées).
- **`DOLI_ADMIN_LOGIN`** — nom d'utilisateur super-administrateur du premier démarrage (par défaut `admin`) ; le mot de passe correspondant est le secret généré `DOLI_ADMIN_PASSWORD`.
- **`DOLI_URL_ROOT`** — l'URL publique du service, utilisée pour construire les liens absolus et la redirection de connexion. Sur Cloud Run, la variante transmet l'URL `run.app` prédite ; sur GKE, elle n'est pas définie tant que l'adresse du LoadBalancer externe n'est pas connue (définissez-la ensuite via `environment_variables`).

Les valeurs par défaut du conteneur définies ici : `container_port = 80`, `database_type = MYSQL_8_0`, `cloudsql_volume_mount_path = /cloudsql`, ainsi que les limites de ressources et les nombres d'instances transmis par la variante.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Dolibarr sert sa page de connexion sur `/` (HTTP 200, sans authentification) — il n'y a pas d'endpoint `/health` dédié, donc `/` sert également de chemin de santé.

- **Sonde de démarrage (startup probe)** — **TCP** sur le port du conteneur (80) toutes les 3 secondes pendant un maximum de 5 minutes, sans délai initial : un délai s'ajouterait à chaque démarrage, ainsi qu'après une période d'inactivité sur Cloud Run.
- **Sonde de vivacité (liveness probe)** — **HTTP** `GET /` avec un délai initial de 300 secondes, redémarrant le conteneur uniquement si la page de connexion cesse de répondre.

---

## 7. Stockage objets et persistance des fichiers {#7-object-storage-and-file-persistence}

- Un bucket **Cloud Storage** dédié est déclaré ici avec le suffixe de nom `dolibarr-documents` et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail.
- Les documents importés, les PDF générés et les données d'exécution de Dolibarr résident sous `/var/www/documents` ; les variantes de la plateforme prennent en charge ce chemin avec **NFS (Cloud Filestore)** afin que les données survivent aux redémarrages des conteneurs et soient partagées entre les instances.

Lister le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~dolibarr-documents"
```

---

Pour la configuration spécifique à Dolibarr et orientée utilisateur (variables par groupe, sorties, et comment explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Dolibarr_GKE](Dolibarr_GKE.md)** et **[Dolibarr_CloudRun](Dolibarr_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Dolibarr sur Google Cloud Run](Dolibarr_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Dolibarr sur GKE Autopilot](Dolibarr_GKE.md) — cette configuration déployée sur GKE.
