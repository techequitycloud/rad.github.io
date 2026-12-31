---
title: "LangFlow Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module LangFlow — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/LangFlow_Common.md @ 2ea88681 sha256:d02e7ec574d8 -->

# LangFlow Common — Configuration d'application partagée {#langflow-common--shared-application-configuration}

`LangFlow_Common` est la **couche application partagée** pour LangFlow. Elle n'est
pas déployée de manière isolée ; elle fournit à la place la configuration
spécifique à LangFlow sur laquelle s'appuient à la fois [LangFlow_GKE](LangFlow_GKE.md) et
[LangFlow_CloudRun](LangFlow_CloudRun.md), afin que les deux variantes de plateforme
se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais
cette couche directement — elle ne possède aucune entrée d'interface de déploiement propre — mais comprendre ce qu'elle
fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement LangFlow, consultez les guides de plateforme
([LangFlow_GKE](LangFlow_GKE.md),
[LangFlow_CloudRun](LangFlow_CloudRun.md)) et les guides du socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par LangFlow_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `LANGFLOW_SECRET_KEY` (32 octets aléatoires, base64url) et `LANGFLOW_SUPERUSER_PASSWORD` (mot de passe de 32 caractères) et les stocke dans **Secret Manager** | Injectés automatiquement en tant que variables d'environnement secrètes du conteneur ; récupérables via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe l'image officielle `langflowai/langflow` avec un point d'entrée shell léger ; build via Cloud Build (`image_source = "custom"`, tag de base épinglé à `1.10.2` lorsque `application_version = "latest"`) | Sortie `container_image` du déploiement de plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** (`database_type = "POSTGRES_15"`) comme unique moteur pris en charge | §Database dans les guides de plateforme |
| Amorçage de la base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, le rôle et les privilèges à l'aide de `postgres:15-alpine` | Sortie `initialization_jobs` |
| Stockage objets | **Aucun** — LangFlow conserve les flux et les identifiants dans Postgres, donc `storage_buckets` est vide | Sortie `storage_buckets` (`[]`) |
| Paramètres de base | Définit l'environnement LangFlow de base : port `7860`, hôte `0.0.0.0`, `LANGFLOW_AUTO_LOGIN = "false"`, nom d'utilisateur du superutilisateur et `LANGFLOW_CONFIG_DIR` (chemin de montage de l'appelant, pour que les fichiers importés persistent) | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la sonde de démarrage/de vivacité par défaut ciblant `/health` | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais
définis en clair. Leurs identifiants Secret Manager deviennent les **noms** des
variables d'environnement secrètes du conteneur SERVICE (la variante de plateforme câble `module_secret_env_vars = secret_ids`) :

- **`LANGFLOW_SECRET_KEY`** — 32 octets aléatoires encodés en base64url. LangFlow les utilise
  pour chiffrer tous les identifiants stockés (clés d'API, secrets de connexion intégrés dans les flux).
  S'il n'est pas défini, LangFlow génère une clé éphémère par réplica ; une clé stable est donc
  épinglée ici. **La faire pivoter après le premier démarrage invalide définitivement tous les identifiants stockés** — ils ne peuvent plus être déchiffrés et doivent être saisis à nouveau dans chaque flux.
- **`LANGFLOW_SUPERUSER_PASSWORD`** — un mot de passe généré de 32 caractères (sans caractères
  spéciaux). Puisque `LANGFLOW_AUTO_LOGIN = "false"`, LangFlow provisionne son
  compte administrateur initial au premier démarrage à partir de `LANGFLOW_SUPERUSER` (le nom d'utilisateur,
  par défaut `admin`) et de ce mot de passe. C'est le mot de passe avec lequel vous vous connectez.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~secret-key OR name~-password"

# Read the admin login password:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son
nom de secret est indiqué dans les sorties du déploiement de plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et amorçage {#3-database-engine-and-bootstrap}

LangFlow requiert **PostgreSQL 15** ; le moteur est figé et MySQL ou d'autres moteurs
ne sont pas pris en charge. Lors du premier déploiement, un job unique (`db-init`) s'exécute à l'aide
de `postgres:15-alpine` (`create-db-and-user.sh`) et de manière idempotente :

1. Résout l'hôte Cloud SQL (`DB_HOST`, ou `DB_IP` en repli),
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour le mot de passe du) rôle applicatif,
4. Lui accorde `CREATEDB` et crée (ou réassigne le propriétaire de) la base de données applicative,
5. Accorde tous les privilèges sur la base de données et le schéma `public`,
6. Signale au conteneur secondaire (sidecar) Cloud SQL Auth Proxy de s'arrêter proprement
   (`POST /quitquitquit`) afin que le Job puisse se terminer correctement sur GKE.

Ce job peut être relancé en toute sécurité. LangFlow exécute lui-même ses **migrations de schéma Alembic à chaque démarrage du conteneur**, de sorte que le job `db-init` gère uniquement le rôle, la base de données et les privilèges — les tables sont créées et mises à jour par l'application. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur figurent dans les sorties du déploiement de plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée enrobe `langflowai/langflow:<version>` avec un point d'entrée shell léger
(`langflow-entrypoint.sh`) qui s'exécute avant le démarrage de `langflow run` :

- **Compose `LANGFLOW_DATABASE_URL`** — LangFlow lit un DSN d'URL SQLAlchemy unique,
  et un DSN avec autorité d'URL ne peut pas intégrer le chemin du socket Unix Cloud SQL (ses deux-points
  perturbent l'analyse de l'URL). Le point d'entrée construit donc le DSN sur **TCP** à partir des
  variables `DB_*` injectées par la plateforme, en bifurquant selon l'hôte résolu :
  - **GKE** — `DB_HOST = 127.0.0.1` (le conteneur secondaire Cloud SQL Auth Proxy, avec terminaison TLS)
    → `sslmode=disable`.
  - **Cloud Run** — `DB_HOST` est le répertoire des sockets (`/cloudsql/...`) ; le point d'entrée
    bascule sur `DB_IP` (l'IP privée de l'instance) → `sslmode=require`.
  - Le mot de passe est encodé en URL avant d'être inséré dans le DSN.
  - La composition est ignorée si l'opérateur a fourni un
    `LANGFLOW_DATABASE_URL` explicite.
- **Définit l'adresse d'écoute** — `LANGFLOW_PORT = 7860` et `LANGFLOW_HOST = 0.0.0.0`
  sont exportés (valeurs par défaut) pour que LangFlow écoute là où la plateforme l'attend.
- **Lance le serveur** — `exec "$@"` exécute le `langflow run` par défaut de l'image en
  tant que PID 1.

Le tag de l'image de base provient d'un ARG de build spécifique à l'application (`LANGFLOW_VERSION`) afin que
l'injection générique d'argument de build `APP_VERSION` du Socle ne puisse pas l'écraser par `latest` ;
lorsque `application_version = "latest"`, le build épingle `1.10.2` pour la reproductibilité.

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

`LangFlow_Common` établit l'environnement LangFlow de base afin que l'application
démarre correctement lors du premier lancement :

- **Port** — `LANGFLOW_PORT = "7860"` ; le conteneur écoute sur le port `7860`.
- **Hôte** — `LANGFLOW_HOST = "0.0.0.0"`.
- **Authentification** — `LANGFLOW_AUTO_LOGIN = "false"`, qui active l'authentification multi-utilisateur
- et fait en sorte que LangFlow provisionne le compte administrateur initial à partir
  de `LANGFLOW_SUPERUSER` + `LANGFLOW_SUPERUSER_PASSWORD`.
- **Superutilisateur** — `LANGFLOW_SUPERUSER = <langflow_username>` (par défaut `admin`).
- **URL de la base de données** — intentionnellement *non* définie ici ; le point d'entrée compose
  `LANGFLOW_DATABASE_URL` à l'exécution à partir des variables `DB_*` injectées (voir §4).

Des paramètres non secrets supplémentaires peuvent être fournis via l'entrée de plateforme
`environment_variables` et sont fusionnés par-dessus ces valeurs par défaut.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut ciblent **`/health`** — l'URL de vivacité publique et non authentifiée de LangFlow qui renvoie `200 OK` une fois que le serveur est en cours d'exécution.
Une fenêtre de démarrage généreuse (délai initial de 30 s, 30 échecs tolérés avec des nouvelles tentatives de 10 s chacune sur
Cloud Run) prend en compte les migrations Alembic qui s'exécutent au premier démarrage.

- **Sonde de démarrage (startup)** — HTTP `GET /health`, délai initial de 30 s, période de 10 s, seuil
  d'échec de 30.
- **Sonde de vivacité (liveness)** — HTTP `GET /health`, délai initial de 15 s, période de 30 s, seuil
  d'échec de 3.

---

## 7. Stockage objets {#7-object-storage}

LangFlow stocke tout l'état — flux, composants, identifiants et historique d'exécution — dans
PostgreSQL, par conséquent **aucun bucket Cloud Storage n'est déclaré** (`storage_buckets` vaut `[]`)
et NFS est désactivé par défaut. N'activez les volumes NFS ou GCS que si vous avez besoin d'un stockage de fichiers partagé pour un composant personnalisé spécifique.

---

Pour la configuration spécifique à LangFlow et destinée à l'utilisateur (variables par groupe, sorties,
et manière d'explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[LangFlow_GKE](LangFlow_GKE.md)** et **[LangFlow_CloudRun](LangFlow_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [LangFlow sur Google Cloud Run](LangFlow_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [LangFlow sur GKE Autopilot](LangFlow_GKE.md) — cette configuration déployée sur GKE.
