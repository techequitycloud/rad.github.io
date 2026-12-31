---
title: "AFFiNE Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module AFFiNE — paramètres de la couche application utilisés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Affine_Common.md @ 2ea88681 sha256:843b89ced843 -->

# AFFiNE Common — Configuration d'application partagée {#affine-common--shared-application-configuration}

`Affine_Common` est la **couche application partagée** d'AFFiNE. Elle n'est pas déployée seule ; elle fournit la configuration spécifique à AFFiNE sur laquelle s'appuient à la fois [Affine_GKE](Affine_GKE.md) et [Affine_CloudRun](Affine_CloudRun.md), garantissant ainsi un comportement identique entre les deux variantes de plateforme là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation des plateformes.

Pour l'infrastructure qui provisionne et exécute réellement AFFiNE, consultez les guides de plateforme ([Affine_GKE](Affine_GKE.md), [Affine_CloudRun](Affine_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Affine_Common | Où cela apparaît |
|---|---|---|
| Image conteneur | Build personnalisé léger `FROM ghcr.io/toeverything/affine:<tag>` ajoutant un point d'entrée cloud | Sortie `container_image` du déploiement de la plateforme |
| Point d'entrée cloud | Assemble `DATABASE_URL` / `REDIS_SERVER_*` à partir des variables `DB_*` / `REDIS_*` injectées par le socle et des valeurs par défaut `AFFINE_SERVER_EXTERNAL_URL` | Comportement de l'application dans les guides de plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Initialisation de la base de données | `db-init` (rôle + base de données + privilèges) suivi de `affine-migrate` (schéma + génération de la clé de signature) et `affine-prepare` (premier administrateur sur un nouveau site) | Sortie `initialization_jobs` |
| Secrets | Le mot de passe généré du premier administrateur. La clé de signature est persistée dans PostgreSQL | Sortie `admin_password_secret` du déploiement de la plateforme, à côté du secret du mot de passe de la base de données du socle |
| Stockage objet | Déclare un bucket **Cloud Storage** (suffixe `storage`) | Sortie `storage_buckets` |
| Environnement principal | `NODE_ENV=production`, `AFFINE_SERVER_HOST/PORT`, `AFFINE_CONFIG_PATH`, `AFFINE_INDEXER_ENABLED=false` | Variables d'environnement du conteneur du service en cours d'exécution |
| Contrôles de santé | Startup (`/`, délai de 60 s, 30 échecs), liveness (`/`, délai de 60 s), readiness (`/`, délai de 30 s) | §Observability dans les guides de plateforme |

---

## 2. Image conteneur et point d'entrée cloud {#2-container-image-and-cloud-entrypoint}

`Affine_Common` génère un wrapper léger au-dessus de l'image auto-hébergée amont `ghcr.io/toeverything/affine` via Cloud Build. Le tag est sélectionné par l'ARG de build spécifique à l'application `AFFINE_VERSION` — et non par le paramètre générique `APP_VERSION`, que le socle injecte et qui écraserait ce dernier —, et `application_version = "latest"` est associé à la version testée `0.27.5` (AFFiNE ne publie aucun tag `latest`). Le Dockerfile installe `/usr/local/bin/cloud-entrypoint.sh` et `/usr/local/lib/rad/affine-prepare.mjs`, et pré-crée `/root/.affine/storage` et `/root/.affine/config` ; `CMD` reste l'élément amont `node ./dist/main.js`.

Le point d'entrée exécute ces actions à chaque démarrage du conteneur :

1. **Assemblage de `DATABASE_URL`.** Construit `postgresql://user:pass@host:port/db?sslmode=…` à partir des variables `DB_*` injectées par le socle, en encodant les identifiants pour les URL. Sur Cloud Run, `DB_HOST` est un répertoire de sockets Cloud SQL dont les deux-points perturbent l'analyse des URL ; il se connecte donc à `DB_IP` (l'IP privée de l'instance) avec `sslmode=require` ; sur GKE, la boucle locale du proxy `127.0.0.1` obtient `sslmode=disable`. Une valeur prédéfinie `DATABASE_URL` a la priorité.
2. **Mappage Redis.** Mappe `REDIS_HOST` / `REDIS_PORT` / `REDIS_AUTH` sur `REDIS_SERVER_HOST` / `REDIS_SERVER_PORT` / `REDIS_SERVER_PASSWORD` d'AFFiNE.
3. **URL externe.** Définit `AFFINE_SERVER_EXTERNAL_URL` par défaut sur l'URL du service injectée par la plateforme (`CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL`) afin que les invitations et les liens de partage se résolvent correctement.
4. **Vérification des utilisateurs.** Refuse de démarrer tant que le site ne compte aucun utilisateur. Sans utilisateurs, AFFiNE permettrait au premier visiteur de sa page de configuration de devenir l'administrateur.
5. **Lancement du serveur.** `exec` le serveur AFFiNE.

Pour inspecter ce que le point d'entrée a résolu :

```bash
# Cloud Run
gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 30 | grep "cloud-entrypoint"

# GKE
kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=50 | grep "cloud-entrypoint"
```

---

## 3. Moteur de base de données et initialisation {#3-database-engine-and-bootstrap}

AFFiNE nécessite **PostgreSQL** ; le moteur est fixé à `POSTGRES_15` au sein de `Affine_Common` et les variantes de plateforme rejettent MySQL au moment du plan (plan time). Trois jobs d'initialisation s'exécutent à chaque apply (tous idempotents) :

1. **`db-init`** (`postgres:15-alpine`, délai d'expiration de 600 s) — crée le rôle et la base de données AFFiNE s'ils sont absents, accorde les privilèges sur la base de données et le schéma `public`, et accorde au mieux les privilèges `cloudsqlsuperuser` pour permettre les migrations `CREATE EXTENSION`.
2. **`affine-migrate`** (l'image de l'application AFFiNE générée, 2 Gi, délai d'expiration de 1200 s, `max_retries = 3`) — exécute `node ./scripts/self-host-predeploy` d'AFFiNE : migration de schéma idempotente **plus génération de la clé de signature**. S'exécute après `db-init` et avant le démarrage du serveur, de sorte que le conteneur d'exécution n'effectue jamais de migration intégrée (inline).
3. **`affine-prepare`** (l'image de l'application AFFiNE générée, 2 Gi, délai d'expiration de 1200 s) — s'exécute après `affine-migrate` et avant que le site ne soit public. Sur un site sans utilisateurs, il démarre AFFiNE au sein du job, crée l'administrateur avec l'e-mail issu de `admin_email` ainsi que le mot de passe généré, puis s'arrête. Sur un site qui possède déjà des utilisateurs, il ne modifie rien. Si la base de données contient des espaces de travail mais aucun utilisateur, il ne modifie rien et échoue : restaurez la base de données à partir d'une sauvegarde.

Ces trois scripts signalent au conteneur secondaire (sidecar) Cloud SQL Auth Proxy (`POST /quitquitquit`) afin que les pods des jobs GKE se terminent proprement. Pour inspecter les jobs et la base de données :

```bash
gcloud run jobs executions list --job="<service>-affine-migrate" --project "$PROJECT" --region "$REGION"
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

---

## 4. Secrets — le mot de passe de l'administrateur {#4-secrets--the-administrator-password}

`Affine_Common` génère le mot de passe du premier administrateur et le stocke dans Secret Manager sous le nom `secret-<resource-prefix>-<application-name>-admin-password`. Sa sortie `secret_ids` contient ce secret sous forme de `AFFINE_ADMIN_PASSWORD` ; les variantes de plateforme le renvoient sous la forme de la sortie `admin_password_secret`. Le propriétaire se connecte avec `admin_email` et ce mot de passe, qu'il doit modifier après sa première connexion. AFFiNE génère sa clé de signature / privée pendant `self-host-predeploy` et la persiste dans PostgreSQL ; il n'y a donc aucun secret de signature à créer, injecter ou faire pivoter. L'autre secret d'un déploiement est le **mot de passe de la base de données**, généré et géré par le socle :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~affine"
```

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

- **Adresse d'écoute** — `AFFINE_SERVER_HOST = "0.0.0.0"` et `AFFINE_SERVER_PORT = "3010"`. La variable d'environnement réservée de Cloud Run `PORT` n'est jamais définie explicitement (cela ferait échouer toute création de job Cloud Run avec une erreur HTTP 400).
- **Chemin de configuration** — `AFFINE_CONFIG_PATH = /root/.affine/config`, la valeur par défaut de l'image, afin que les chargeurs de configuration intégrés d'AFFiNE se résolvent correctement.
- **Indexeur désactivé** — `AFFINE_INDEXER_ENABLED = "false"` : l'indexeur de texte intégral nécessite un backend de recherche basé sur pgvector qui n'est pas provisionné ; le serveur démarre sur un PostgreSQL standard + Redis. Les opérateurs peuvent l'activer après avoir configuré une base de données vectorielle.
- **Redis est structurel** — La publication/abonnement (pub/sub) pour la synchronisation de documents Yjs et la file d'attente des jobs d'arrière-plan s'exécutent via Redis ; les variantes de plateforme l'imposent au moment du plan (plan time).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent le chemin racine d'AFFiNE (`/`), qui renvoie un code HTTP 200 une fois que le serveur est prêt et ne nécessite aucune authentification.

- **Sonde de démarrage (startup)** — HTTP `/`, délai initial de 60 s, période de 15 s, seuil d'échec de 30 (jusqu'à 60 + 30 × 15 = 510 s à compter du démarrage du conteneur).
- **Sonde de vivacité (liveness)** — HTTP `/`, délai initial de 60 s, période de 30 s, seuil d'échec de 3.
- **Sonde de disponibilité (readiness)** — HTTP `/`, délai initial de 30 s, période de 10 s, seuil d'échec de 3.

La migration du schéma s'effectue dans le job `affine-migrate` plutôt qu'en cours de route (inline) au démarrage, de sorte que la fenêtre de démarrage couvre principalement le chargement du bundle Node.js et l'établissement des connexions Redis/PostgreSQL.

---

## 7. Stockage objet {#7-object-storage}

Un bucket **Cloud Storage** (suffixe de nom `storage`, classe STANDARD, prévention de l'accès public activée) est déclaré ici et provisionné par le socle en tant que `gcs-<service-name>-storage`, l'accès par le compte de service de la charge de travail étant accordé automatiquement. Les fichiers (blobs) importés résident eux-mêmes sur le montage NFS à l'emplacement `/root/.affine/storage` ; le bucket sert aux sauvegardes et au stockage auxiliaire.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~affine"
```

---

Pour consulter la configuration spécifique à AFFiNE et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), reportez-vous aux guides de plateforme :
**[Affine_GKE](Affine_GKE.md)** et **[Affine_CloudRun](Affine_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [AFFiNE sur Google Cloud Run](Affine_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [AFFiNE sur GKE Autopilot](Affine_GKE.md) — cette configuration déployée sur GKE.
