---
title: "Twenty Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Twenty — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Twenty_Common.md @ 2ea88681 sha256:8dc54e2d7188 -->

# Twenty Common — Configuration d'application partagée {#twenty-common--shared-application-configuration}

`Twenty_Common` est la **couche application partagée** pour Twenty CRM. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à Twenty sur laquelle s'appuient à la fois [Twenty_GKE](Twenty_GKE.md) et [Twenty_CloudRun](Twenty_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède pas ses propres entrées d'UI de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Twenty, consultez les guides de plateforme ([Twenty_GKE](Twenty_GKE.md), [Twenty_CloudRun](Twenty_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Twenty_Common | Où cela apparaît |
|---|---|---|
| Secret d'application | Génère `APP_SECRET` / `ENCRYPTION_KEY` et le stocke dans **Secret Manager** | Récupération via Secret Manager (voir ci-dessous) |
| Mot de passe du premier administrateur | Génère le premier mot de passe de `admin@example.com` et le stocke dans **Secret Manager** | Sortie `admin_password_secret_id` |
| Image de conteneur | Éingle `twentycrm/twenty` et l'enrobe avec un entrypoint personnalisé via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme le seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit quatre jobs de premier déploiement : `db-init` (crée la base de données et l'utilisateur), `twenty-migrate` (exécute les migrations de schéma), `twenty-verify` (provoque l'échec de l'apply si le schéma se retrouve vide) et `create-admin` (crée le premier administrateur) | Sortie `initialization_jobs` |
| Mode de job en arrière-plan | Définit `MESSAGE_QUEUE_TYPE` sur `pg-boss` (par défaut) ou `bull-mq` (quand Redis est activé) | Comportement de l'application dans les guides de plateforme |
| Stockage objet | Déclare toujours le bucket **Cloud Storage** et, par défaut, un montage de celui-ci pour les fichiers importés | Sortie `storage_buckets`, `config.gcs_volumes` |
| Paramètres principaux | Injecte les variables d'environnement de base (`SERVER_URL`, `FRONT_BASE_URL`, `STORAGE_TYPE`, `DISABLE_DB_MIGRATIONS`) | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la configuration par défaut des sondes de démarrage et de vivacité (`/healthz` avec une fenêtre généreuse au premier démarrage) | §Observability dans les guides de plateforme |

---

## 2. Secret d'application dans Secret Manager {#2-app-secret-in-secret-manager}

Le `APP_SECRET` / `ENCRYPTION_KEY` est généré automatiquement et stocké en tant que secret Secret Manager — il n'est jamais défini en texte clair. Un délai de propagation de 30 secondes garantit que la réplication de Secret Manager est terminée avant que le service ou les pods ne tentent de le lire.

Récupérez le secret après le déploiement :

```bash
# The secret name follows the deployment's resource prefix; list and read it:
gcloud secrets list --project "$PROJECT" --filter="name~app-secret"
gcloud secrets versions access latest --secret=<app-secret-name> --project "$PROJECT"
```

Le secret est mappé aux noms de variables d'environnement `APP_SECRET` et `ENCRYPTION_KEY`, ce qui garantit la compatibilité entre les versions de Twenty qui utilisent l'un ou l'autre nom pour la signature JWT. Ne faites pas pivoter ce secret manuellement à moins d'être prêt à invalider toutes les sessions utilisateur actives.

**Mot de passe du premier administrateur.** `Twenty_Common` génère également le premier mot de passe de `admin@example.com` et le transmet uniquement au job `create-admin` (§3). La sortie `admin_password_secret_id` nomme le secret ; les guides de plateforme le renvoient sous la forme `admin_password_secret`.

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Twenty requiert **PostgreSQL 15** ; le moteur est figé et MySQL n'est pas pris en charge. Lors du premier déploiement, quatre jobs uniques s'exécutent séquentiellement avant le démarrage de l'application :

1. **`db-init`** — utilise l'image `postgres:15-alpine`, se connecte à Cloud SQL via l'Auth Proxy (via `ROOT_PASSWORD` depuis Secret Manager) et de manière idempotente :
   - crée l'utilisateur de l'application avec le mot de passe généré,
   - crée la base de données de l'application possédée par cet utilisateur,
   - accorde tous les privilèges sur la base de données et le schéma,
   - installe l'extension `uuid-ossp` (requise par Twenty).

2. **`twenty-migrate`** — utilise l'image de l'application Twenty déployée avec `DISABLE_DB_MIGRATIONS=false` pour exécuter les migrations de schéma TypeORM. Il utilise l'entrypoint propre à Twenty, aucun outil externe n'est donc requis. Ce job dépend de la fin de l'exécution de `db-init` et effectue jusqu'à 3 tentatives, car l'instance Cloud SQL d'un nouveau tenant peut encore être en cours de stabilisation lorsque ce job s'exécute en concurrence.

3. **`twenty-verify`** — un job de garde qui dépend de la fin de l'exécution de `twenty-migrate`. L'échec d'un job d'initialisation ne fait PAS échouer l'apply du module à lui seul, de sorte qu'un job `twenty-migrate` en concurrence ou en échec pourrait autrement laisser un service qui a l'air sain pointé vers une base de données **vide** — chaque requête backend échoue alors avec `relation "core.keyValuePair" does not exist`, et l'UI affiche "Unable to Reach Back-end". `twenty-verify` se connecte avec l'image `postgres:15-alpine`, compte les tables du schéma `core` et **provoque l'échec de l'apply** s'il n'en trouve aucune, transformant un déploiement silencieux sur base de données vide en une erreur explicite et susceptible d'être relancée.

4. **`create-admin`** — s'exécute après `twenty-verify` dans l'image Twenty. Uniquement si Twenty n'a aucun utilisateur, il crée `admin@example.com` avec le mot de passe généré et un espace de travail nommé "Twenty", que le propriétaire peut renommer. Sinon, il ne modifie rien.

Il est possible de relancer ces quatre jobs sans risque. Le conteneur de l'application principale s'exécute avec `DISABLE_DB_MIGRATIONS=true` pour que les démarrages à froid suivants restent rapides (quelques secondes au lieu de minutes). Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Paramètres principales de l'application {#4-core-application-settings}

`Twenty_Common` établit l'environnement de base de Twenty afin que l'application démarre correctement au premier lancement :

- **Mode file d'attente de jobs** — `MESSAGE_QUEUE_TYPE` utilise par défaut `pg-boss` (basé sur PostgreSQL, aucune infrastructure supplémentaire). Lorsqu'il est défini sur `enable_redis = true`, il bascule sur `bull-mq`, ce qui nécessite une connexion Redis. Le worker d'arrière-plan s'exécute aux côtés du serveur dans le même conteneur et enregistre les tâches planifiées à chaque démarrage.
- **Mode de stockage de fichiers** — `STORAGE_TYPE` utilise par défaut `local`. Twenty écrit ensuite les fichiers importés dans `/app/packages/twenty-server/.local-storage`, où le bucket de stockage est monté par défaut (voir §6). Lorsqu'il est défini sur `enable_gcs_storage = true`, il bascule sur `s3` (API compatible GCS S3), et le nom du bucket, la région et l'endpoint sont injectés automatiquement.
- **URL Redis** — `REDIS_URL` n'est injecté que lorsque `enable_redis = true` **et** `redis_host` n'est pas vide. L'injection d'une URL de substitution lorsqu'aucun serveur Redis n'est accessible pousse ioredis à effectuer des nouvelles tentatives indéfiniment et bloque le démarrage de Twenty pendant toute la fenêtre de la sonde.
- **URL du serveur** — `SERVER_URL` et `FRONT_BASE_URL` sont injectés par défaut en tant que chaînes vides et **doivent être remplacés** via le paramètre `environment_variables` du module de plateforme. Sans URL valides, les liens de l'API sont rompus, des erreurs CORS se produisent sur toutes les requêtes et les invitations par e-mail ne peuvent pas être générées.
- **Migrations désactivées** — `DISABLE_DB_MIGRATIONS=true` et `DISABLE_CRON_JOBS_REGISTRATION=true` sont définis dans le conteneur principal afin que le job d'initialisation `twenty-migrate` soit l'unique voie pour les modifications de schéma.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes par défaut ciblent l'endpoint `/healthz` de Twenty, qui renvoie un code HTTP 200 lorsque le serveur Node.js est prêt et que la connexion à la base de données est saine :

- **Sonde de démarrage (startup)** — HTTP GET `/healthz`, délai initial de 120 secondes, période de scrutation de 15 secondes, seuil de 40 échecs. Cela laisse jusqu'à environ 10 minutes au total pour les migrations du premier démarrage (qui s'exécutent via le job d'initialisation `twenty-migrate` avant le démarrage du pod, mais permettent une certaine marge de variation). GKE et Cloud Run utilisent tous deux la même sonde HTTP car Twenty n'émet pas de redirections HTTP→HTTPS sur le chemin de santé.
- **Sonde de vivacité (liveness)** — HTTP GET `/healthz`, délai initial de 30 secondes, période de scrutation de 30 secondes, seuil de 3 échecs. Un conteneur est redémarré après 3 échecs consécutifs.

---

## 6. Stockage objet {#6-object-storage}

Un bucket **Cloud Storage** dédié, `gcs-<application_name><prefix>-storage`, est toujours déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail.

Par défaut, ce module ajoute un montage GCS Fuse de ce bucket à l'emplacement `/app/packages/twenty-server/.local-storage`. Les fichiers importés (images de profil, pièces jointes) sont alors stockés dans le bucket et survivent à un redémarrage. Testé sur de vrais sites le 25 décembre 2026 sur Cloud Run et GKE : avec l'ancien code, un fichier importé disparaissait après un redémarrage (HTTP 404) ; avec le montage, il était toujours présent, identique, après un redémarrage et après un second apply.

Les propres `gcs_volumes` d'un appelant sont ajoutés au montage par défaut. Le montage par défaut n'est omis que lorsque autre chose se trouve déjà à son emplacement : une entrée `gcs_volumes` avec le même `mount_path`, ou un chemin dans `other_mount_paths` (les modules de plateforme transmettent le chemin de montage NFS et, sur GKE, le chemin de montage du disque persistant). Les fichiers importés résident alors sur ce montage à la place. Vérifié dans un plan, pas sur un site en cours d'exécution.

Les fichiers importés sur un déploiement existant avant l'ajout de ce montage se trouvent à l'intérieur du conteneur et sont perdus lorsque la mise à jour le remplace. Rien ne les copie ; téléchargez-les au préalable.

Lorsque `enable_gcs_storage = true`, le montage par défaut n'est pas ajouté et le bucket est utilisé via l'API compatible GCS S3 :

- `STORAGE_TYPE = "s3"` est injecté automatiquement.
- `STORAGE_S3_NAME`, `STORAGE_S3_REGION` et `STORAGE_S3_ENDPOINT` sont injectés à partir du nom du bucket, de la région de déploiement et de l'endpoint compatible GCS S3 (`https://storage.googleapis.com`).
- Les clés HMAC GCS (`STORAGE_S3_ACCESS_KEY_ID` et `STORAGE_S3_SECRET_ACCESS_KEY`) ne sont **pas** générées automatiquement — vous devez les créer dans la Console (Cloud Storage → Settings (Paramètres) → Interoperability (Interopérabilité)) et les fournir via `secret_environment_variables`.

Listez le bucket provisionné :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Twenty destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Twenty_GKE](Twenty_GKE.md)** et **[Twenty_CloudRun](Twenty_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Twenty CRM sur Google Cloud Run](Twenty_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Twenty CRM sur GKE Autopilot](Twenty_GKE.md) — cette configuration déployée sur GKE.
