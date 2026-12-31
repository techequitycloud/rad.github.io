---
title: "PeerTube Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module PeerTube — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/PeerTube_Common.md @ 2ea88681 sha256:3f868f3bcbc3 -->

# PeerTube Common — Configuration d'application partagée {#peertube-common--shared-application-configuration}

`PeerTube_Common` constitue la **couche application partagée** pour PeerTube. Elle n'est pas déployée de manière isolée ; elle fournit plutôt la configuration spécifique à PeerTube sur laquelle s'appuie actuellement [PeerTube_CloudRun](PeerTube_CloudRun.md), et sur laquelle s'appuiera une future variante `PeerTube_GKE` une fois déployée et vérifiée, afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne dispose d'aucune entrée d'interface de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement PeerTube, consultez [PeerTube_CloudRun](PeerTube_CloudRun.md) et le guide du socle [App_CloudRun](App_CloudRun.md).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par PeerTube_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `PEERTUBE_SECRET` (64 caractères hexadécimaux, 32 octets aléatoires) et `PT_INITIAL_ROOT_PASSWORD` (24 caractères aléatoires), stockés dans **Secret Manager** | Injectés automatiquement ; récupérables via Secret Manager (voir ci-dessous) |
| Identifiants de stockage d'objets | Crée un compte de service dédié + une **paire de clés HMAC**, stocke les deux moitiés dans Secret Manager | `PEERTUBE_OBJECT_STORAGE_CREDENTIALS_ACCESS_KEY_ID` / `_SECRET_ACCESS_KEY` |
| Image de conteneur | Build Dockerfile personnalisé basé sur `chocobozzz/peertube`, avec un ARG de build `PEERTUBE_VERSION` dédié | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme le seul moteur pris en charge | §Base de données dans le guide de la plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, l'utilisateur, les privilèges et installe les extensions `pg_trgm`/`unaccent` | Sortie `initialization_jobs` |
| Stockage d'objets | Déclare les buckets Cloud Storage **`data`** (état local, monté via FUSE) et **`videos`** (public, compatible S3) | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement PeerTube de base : liaison réseau, identité publique, bootstrap administrateur, inscriptions, bascule de streaming en direct, TLS de base de données, stockage d'objets S3, SMTP | Comportement de l'application dans le guide de la plateforme |
| Contrôles de santé | Fournit la sonde de démarrage TCP par défaut et la sonde de vivacité HTTP ciblant `/api/v1/config` | §Observabilité dans le guide de la plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager :

- **`PEERTUBE_SECRET`** — 32 octets aléatoires, encodés en hexadécimal (conformément à la propre recommandation `openssl rand -hex 32` de PeerTube). Signe les jetons de session JWT et les codes TOTP. Sa rotation invalide toutes les sessions actives — n'effectuez une rotation que pendant une fenêtre de maintenance.
- **`PT_INITIAL_ROOT_PASSWORD`** — un mot de passe aléatoire de 24 caractères. Lu directement depuis `process.env` (et non node-config, donc sans préfixe `PEERTUBE_`) par le propre `installer.ts` de PeerTube au premier démarrage, lorsqu'aucun utilisateur n'existe encore, pour définir le mot de passe du compte administrateur auto-créé `root`. Sans ce secret, PeerTube génère et *conigne* uniquement un mot de passe aléatoire — irrécupérable si le journal de démarrage n'est pas capturé à temps. Ce secret n'affecte que la *création* du compte ; il n'a aucun effet sur le mot de passe d'un compte déjà créé.

Deux autres secrets prennent en charge le stockage d'objets :

- **`PEERTUBE_OBJECT_STORAGE_CREDENTIALS_ACCESS_KEY_ID`** / **`_SECRET_ACCESS_KEY`** — une paire de clés HMAC liée à un compte de service de stockage dédié, utilisée par le client natif compatible S3 de PeerTube (SDK AWS) avec l'endpoint d'interopérabilité S3 de GCS.

Et, lorsque `smtp_host` est défini :

- **`PEERTUBE_SMTP_PASSWORD`** — généré automatiquement sauf si `smtp_password` est fourni explicitement.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~app-secret OR name~root-password OR name~s3-access-key OR name~s3-secret-key"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

PeerTube nécessite **PostgreSQL 15** ; le moteur est fixe et MySQL ou d'autres moteurs ne sont pas pris en charge. Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant `postgres:15-alpine` et effectue de manière idempotente les actions suivantes :

1. Attend que Cloud SQL accepte les connexions,
2. Crée (ou met à jour) le rôle de l'application avec le mot de passe généré et le privilège `CREATEDB`,
3. Crée (ou réattribue la propriété de) la base de données de l'application avec ce rôle comme propriétaire,
4. Accorde les privilèges complets sur la base de données et le schéma public,
5. Installe les extensions `pg_trgm` (recherche textuelle par trigrammes) et `unaccent` (recherche insensible aux accents) en tant que superutilisateur postgres — toutes deux requises par le guide d'installation en production de PeerTube, et **non créées par PeerTube lui-même**, de sorte que le rôle d'application sans privilèges n'a jamais besoin des privilèges `CREATE
   EXTENSION`,
6. Signale au sidecar Cloud SQL Auth Proxy de s'arrêter proprement.

Le job peut être relancé en toute sécurité. **Aucun job de migration séparé n'existe** — PeerTube crée et migre son propre schéma Sequelize automatiquement à chaque démarrage du serveur. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur figurent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

L'image personnalisée est construite à partir d'un Dockerfile basé sur l'image de base officielle `chocobozzz/peertube`, avec un ARG de build `PEERTUBE_VERSION` — maintenu délibérément séparé de l'ARG de build générique `APP_VERSION` injecté par le socle (qui l'emporte en cas de collision de noms). Lorsque `application_version = "latest"`, `PEERTUBE_VERSION` se résout à la version exacte `v9.0.1` plutôt qu'à une valeur indémêlable `latest`.

Un entrypoint léger `docker-entrypoint.sh` s'exécute avant de passer la main à l'entrypoint du fournisseur :

- **Redéfinit les variables d'environnement Redis.** Le socle injecte les noms fixes `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` (aucun mécanisme d'alias par application n'existe pour Redis, contrairement à la base de données) ; l'entrypoint les redirige vers `PEERTUBE_REDIS_HOSTNAME`/`_PORT`/`_AUTH`.
- **Dérive le nom d'hôte de fédération lorsqu'il n'est pas défini.** Lorsque `PEERTUBE_WEBSERVER_HOSTNAME` est vide (valeur par défaut lorsque `host = ""`), l'entrypoint le dérive de la propre URL de service prédite de la plateforme (`CLOUDRUN_SERVICE_URL` sur Cloud Run, `GKE_SERVICE_URL` sur GKE), en supprimant le schéma et tout chemin de fin, de sorte qu'un déploiement frais se fédère correctement sans nécessiter de décision de domaine préalable au déploiement.
- **Attend PostgreSQL.** Interroge `pg_isready` par rapport à `PEERTUBE_DB_HOSTNAME`/`PEERTUBE_DB_PORT` avant de passer la main, jusqu'à 60 tentatives avec un intervalle de 3 secondes.
- **Passe la main à l'entrypoint du fournisseur** (`support/docker/production/entrypoint.sh`, intégré dans l'image de base), qui effectue la modification requise `chown` de `/data` et `/config` vers l'utilisateur `peertube`, supprime les privilèges via `gosu` et exécute `node dist/server`. PeerTube crée et migre son propre schéma et initialise le compte administrateur `root` automatiquement au premier démarrage — aucun job d'initialisation/de migration séparé n'est nécessaire au-delà du provisionnement du rôle/de la base de données/des extensions par `db-init.sh`.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`PeerTube_Common` établit l'environnement PeerTube de base afin que l'application démarre correctement et se fédère dès le premier démarrage :

- **Liaison réseau** — `PEERTUBE_LISTEN_HOSTNAME = "0.0.0.0"` (la configuration par défaut de PeerTube utilise `127.0.0.1`, ce qui refuserait tout trafic externe Cloud Run/GKE) ; `PEERTUBE_LISTEN_PORT` correspond à `container_port`.
- **Identité publique** — `PEERTUBE_WEBSERVER_HTTPS = "true"`, `PEERTUBE_WEBSERVER_PORT = "443"` (l'ingress Cloud Run/GKE termine la vraie connexion TLS publique) ; `PEERTUBE_WEBSERVER_HOSTNAME` provenant de `var.host` ou dérivé au démarrage (voir la section 4).
- **Confiance envers le proxy** — `docker-entrypoint.sh` définit `PEERTUBE_TRUST_PROXY` sur les équilibreurs de charge de Google, l'adresse de l'équilibreur de charge du site et, sur Cloud Run, l'adresse interne d'où proviennent les requêtes. Les plages privées ne sont pas approuvées : sur GKE sans l'équilibreur de charge d'application, un visiteur pourrait autrement choisir l'adresse consignée par PeerTube. Une valeur que vous définissez est conservée.
- **Inscription** — `PEERTUBE_SIGNUP_ENABLED` provenant de `enable_open_registration` (par défaut `false`).
- **Streaming en direct** — `PEERTUBE_LIVE_ENABLED` provenant de `enable_live_streaming` (par défaut `false` ; n'a aucun effet pratique sur Cloud Run quelle que soit la valeur — l'ingestion RTMP nécessite un port TCP brut que les services Cloud Run ne peuvent pas exposer).
- **TLS de base de données** — `PEERTUBE_DB_SSL` définit par défaut `"false"` ici (correct pour la boucle locale cloud-sql-proxy de GKE) ; `PeerTube_CloudRun` remplace ceci par `"true"` + rejet non autorisé `"false"` via son propre `module_env_vars`, étant donné que le mécanisme `db_host_env_var_name` de Cloud Run utilise toujours un alias pour l'IP privée brute de Cloud SQL, ce qui nécessite un chiffrement (voir [PeerTube_CloudRun](PeerTube_CloudRun.md) §3).
- **Stockage d'objets** — `PEERTUBE_OBJECT_STORAGE_ENABLED = "true"`, endpoint `https://storage.googleapis.com`, adressage de type chemin. Depuis la version 9, PeerTube conserve chaque type de fichier dans le stockage d'objets (vidéos, listes de lecture, sous-titres, originaux, exportations de données, avatars, miniatures, storyboards, torrents, téléchargements et plus encore). Chacun est pointé vers le bucket unique `videos`, dans son propre dossier ; un type sans paramètre irait vers le nom de bucket par défaut de PeerTube, et les téléchargements échoueraient — reproduisant la disposition de référence `docker-compose` de PeerTube. `upload_acl.*` est intentionnellement laissé non défini (voir la section 6).
- **SMTP** — configuré uniquement lorsque `smtp_host` n'est pas vide ; sinon, aucune variable d'environnement `PEERTUBE_SMTP_*` n'est injectée.

---

## 6. Stockage d'objets {#6-object-storage}

`PeerTube_Common` déclare deux buckets GCS, provisionnés par le socle :

- **`data`** — privé, monté via **GCS FUSE** à l'emplacement `/data`. Contient l'état local (hors stockage d'objets) de PeerTube : plugins, journaux, tmp/cache et, dans `/data/config`, les paramètres qu'un administrateur modifie sur le site Web (l'image conserve ceux-ci dans `/config`, qui sont perdus lors d'un redémarrage). Cela se trouve toujours sous `/data`, que le stockage d'objets soit activé ou non pour le contenu vidéo. L'entrypoint du fournisseur s'exécute en tant que root avant de passer à l'utilisateur `peertube` et d'effectuer un `chown` de `/data` lui-même à chaque démarrage, de sorte qu'aucune option de montage `uid`/`gid` spéciale n'est requise (contrairement aux applications dont le processus principal s'exécute en tant que non-root en permanence).
- **`videos`** — **dossiers publics** pour ce que les navigateurs récupèrent (sans listage), originaux et exportations de données privés (`public_access_prevention = "inherited"`, remplaçant le paramètre sécurisé par défaut `"enforced"` du socle), compatibles CORS pour `GET`/`PUT`/`POST`/`DELETE`/`HEAD` depuis n'importe quelle origine. Les fichiers vidéo, de liste de lecture et de sous-titres sont servis directement depuis le bucket vers les navigateurs, et non via l'application. Sans le remplacement `public_access_prevention`, le module d'application ne peut pas rendre ces dossiers publics et échoue au moment de l'apply avec une erreur `412 "public access prevention is enforced"` — confirmé en direct le 22/07/2026.

La configuration des ACL de téléchargement (`object_storage.upload_acl.public`/`private`) est intentionnellement **omise** — la documentation de PeerTube présente cela comme la solution de contournement requise pour les backends compatibles S3 sans prise en charge réelle des ACL par objet (leur exemple documenté : Backblaze B2). L'interopérabilité S3 XML de GCS sous l'accès uniforme au niveau du bucket (Uniform Bucket-Level Access) présente la même limitation, de sorte que la lecture publique est accordée au niveau du bucket au lieu de reposer sur des ACL par objet.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~peertube"
gcloud storage buckets describe gs://<videos-bucket> --format='value(iamConfiguration.publicAccessPrevention)'
```

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

- **Sonde de démarrage — TCP, et non HTTP.** Les propres migrations de base de données/Redis de PeerTube et le bootstrap administrateur du premier démarrage (`installer.ts`) peuvent prendre plus de temps que ne le permet une fenêtre de disponibilité HTTP classique ; une sonde TCP ciblant le port d'écoute évite de subordonner la révision à la pleine disponibilité de l'application.
- **Sonde de vivacité — HTTP `GET /api/v1/config`.** Un point de terminaison public et non authentifié qui répond une fois que le serveur HTTP de PeerTube dessert véritablement les requêtes.

---

Pour la configuration spécifique à PeerTube et orientée utilisateur (variables par groupe, sorties et exploration de chaque service depuis la Console et la CLI), consultez le guide de la plateforme : **[PeerTube_CloudRun](PeerTube_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [PeerTube sur Google Cloud Run](PeerTube_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [PeerTube sur GKE Autopilot](PeerTube_GKE.md) — cette configuration déployée sur GKE.
