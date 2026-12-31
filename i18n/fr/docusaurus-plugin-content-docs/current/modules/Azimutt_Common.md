---
title: "Azimutt Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Azimutt — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Azimutt_Common.md @ 2ea88681 sha256:e134a5370423 -->

# Azimutt Common — Configuration d'application partagée {#azimutt-common--shared-application-configuration}

`Azimutt_Common` est la **couche d'application partagée** pour Azimutt. Elle n'est pas déployée
de manière autonome ; elle fournit plutôt la configuration spécifique à Azimutt sur laquelle
s'appuient [Azimutt_GKE](Azimutt_GKE.md) et [Azimutt_CloudRun](Azimutt_CloudRun.md),
afin que les deux variantes de plateforme se comportent de manière identique là où cela compte.
Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne dispose d'aucune
saisie d'UI de déploiement — mais comprendre ce qu'elle fournit explique les valeurs par défaut
que vous voyez dans la documentation de la plateforme.

Azimutt est un outil open source de nouvelle génération d'exploration de schémas de base de données
et de diagrammes entité-relation (ERD) conçu avec **Elixir/Phoenix**. L'image amont `ghcr.io/azimuttapp/azimutt` exécute
`sh -c "/app/bin/migrate && /app/bin/server"` — elle applique ses propres migrations Ecto
au démarrage puis sert l'endpoint Phoenix sur le port **4000**. Un seul conteneur
sert l'ensemble de l'application.

Pour l'infrastructure qui provisionne et exécute réellement Azimutt, consultez les guides
de plateforme ([Azimutt_GKE](Azimutt_GKE.md), [Azimutt_CloudRun](Azimutt_CloudRun.md)) et
les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Azimutt_Common | Où cela apparaît |
|---|---|---|
| Secret cryptographique | Génère un `SECRET_KEY_BASE` Phoenix stable de 64 octets et le stocke dans **Secret Manager** | Injecté automatiquement en tant que variable d'environnement secrète ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe l'image officielle `ghcr.io/azimuttapp/azimutt` avec un point d'entrée cloud léger ; effectue le build via Cloud Build et la met en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** (`POSTGRES_15`) comme seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job de premier déploiement (`db-init`) qui crée le rôle, la base de données et les attributions | Sortie `initialization_jobs` |
| Stockage objet | Déclare un bucket **Cloud Storage** (suffixe `storage`) et le monte par défaut sur `/app/uploads` | Sortie `storage_buckets` ; `gcs_volumes` dans la sortie `config` |
| Paramètres principaux | Définit l'environnement de base d'Azimutt : `PHX_SERVER`, `FILE_STORAGE_ADAPTER`, port fixe 4000 | Comportement de l'application dans les guides de plateforme |
| Câblage de la BD à l'exécution | Le point d'entrée cloud compose `DATABASE_URL`, `DATABASE_ENABLE_SSL` et `PHX_HOST` au démarrage du conteneur | § Application behaviour dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de disponibilité (readiness) par défaut ciblant `/` | § Observability dans les guides de plateforme |

---

## 2. Secret cryptographique dans Secret Manager {#2-cryptographic-secret-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini
en texte clair :

- **`SECRET_KEY_BASE`** — une chaîne aléatoire de 64 caractères (Phoenix requiert au moins 64
  octets d'entropie). Azimutt l'utilise pour signer et chiffrer les cookies de session. Il est
  généré une seule fois et stocké dans le secret
  `secret-<resource-prefix>-<app>-secret-key-base`, de sorte qu'il reste stable lors
  des redémarrages de conteneurs et des redéploiements. **Le faire pivoter après le premier démarrage invalide tous
  les cookies de session actifs** — tous les utilisateurs connectés sont déconnectés et doivent se reconnecter.

Récupérez le secret après le déploiement :

```bash
# List the Azimutt secret (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~secret-key-base"

# Read the secret value:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son
nom de secret est indiqué dans les sorties de déploiement de la plateforme
(`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé
et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Azimutt requiert **PostgreSQL 15** ; le moteur est figé (`database_type = POSTGRES_15`)
et MySQL ou d'autres moteurs ne sont pas pris en charge. Lors du premier déploiement, un job unique
(`db-init`) s'exécute à l'aide de `postgres:15-alpine` et effectue de manière idempotente les actions suivantes :

1. Attend que PostgreSQL soit joignable (boucle de nouvelle tentative `psql`),
2. Crée le rôle d'application avec `LOGIN CREATEDB` (ou le `ALTER` le cas échéant) en utilisant le
   mot de passe généré,
3. Crée la base de données de l'application si elle n'existe pas (possédée par `postgres`, dans la mesure
   où la connexion `postgres` de Cloud SQL ne peut pas `SET ROLE` vers les rôles applicatifs),
4. Accorde `ALL PRIVILEGES` sur la base de données, accorde `ALL ON SCHEMA public` et
   `ALTER SCHEMA public OWNER` au rôle applicatif — requis car Azimutt
   exécute ses propres migrations Ecto au démarrage sous ce rôle, et Postgres 15 n'accorde plus
   `CREATE` sur `public` par défaut,
5. Signale au sidecar Cloud SQL Auth Proxy de s'arrêter (`/quitquitquit`) afin que le pod du job GKE
   se termine.

Le job **provisionne uniquement le rôle, la base de données et les attributions** — Azimutt lui-même exécute
les migrations de schémas (`/app/bin/migrate`) à chaque démarrage du conteneur. Le job peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée cloud {#4-container-image-and-cloud-entrypoint}

L'image personnalisée est un **wrapper léger FROM `ghcr.io/azimuttapp/azimutt:<version>`**.
S'agissant d'une image amont pré-construite, `enable_image_mirroring = true` la met en miroir
dans Artifact Registry, et un Cloud Build produit l'image enrobée. Le Dockerfile
utilise un ARG de build spécifique à l'application (`AZIMUTT_VERSION`) plutôt que le
générique `APP_VERSION` — le socle injecte `APP_VERSION` dans `build_args` et écraserait
sinon le tag de base. `application_version = "latest"` est mappé au
build testé du tag **`main`** d'Azimutt, fixé par condensé (digest) (Azimutt ne publie pas de
versions numérotées).

Le `cloud-entrypoint.sh` s'exécute avant la propre commande d'Azimutt et :

- **Compose `DATABASE_URL`** à partir des variables `DB_*` injectées par le socle. Azimutt
  lit un unique `DATABASE_URL` (Ecto/postgrex) et son mot de passe est un secret d'exécution
  qui ne peut pas être interpolé dans une URL au moment du plan ; l'URL est donc construite au
  démarrage du conteneur (le mot de passe est encodé en URL en sh pur POSIX).
- **Sélectionne le chemin de connexion par `DB_HOST`.** Ecto/postgrex ne peut pas analyser le DSN de socket Unix Cloud
  SQL, c'est pourquoi Azimutt se connecte toujours en **TCP** :
  - `DB_HOST` est `127.0.0.1`/`localhost` → la boucle locale (loopback) du sidecar Cloud SQL Auth Proxy GKE, `DATABASE_ENABLE_SSL=false` (le proxy termine le TLS).
  - sinon (Cloud Run) → l'IP privée de l'instance (`DB_IP`) avec
    `DATABASE_ENABLE_SSL=true` (Cloud SQL rejette le TCP en IP privée non chiffré).
- **Dérive `PHX_HOST`** en supprimant le schéma et le chemin de l'URL de service injectée
  (`CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL`) — Phoenix a besoin d'un hôte nu.
- **Définit les valeurs par défaut pour `PORT=4000`** (sur Cloud Run, `PORT` est auto-injecté ; sur GKE, ne l'est pas),
  définit `PHX_SERVER=true`, puis **passe le relais à la propre
  commande `/app/bin/migrate && /app/bin/server`** de l'image (les migrations Ecto s'exécutent en premier).
- **Lie `/app/bin/uploads` à `/app/uploads`.** Azimutt écrit les fichiers de projet dans
  `uploads` sous son répertoire de travail, et `/app/bin/server` bascule d'abord vers `/app/bin`.
  Le lien permet aux deux chemins d'accéder au bucket monté.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Azimutt_Common` établit l'environnement de base d'Azimutt afin que l'application
démarre correctement lors du premier lancement :

- **`PHX_SERVER = "true"`** — démarre le serveur HTTP Phoenix (l'image le définit par défaut
  sur `false`).
- **`FILE_STORAGE_ADAPTER`** — utilise par défaut `"local"`. Il s'agit d'une variable
  strictement obligatoire (`fetch_env!`) dans `runtime.exs` d'Azimutt ; `"local"` écrit dans `./uploads`,
  là où le bucket de stockage est monté, et évite l'exigence `S3_BUCKET`. Le
  contenu de chaque projet "stocké dans Azimutt" y constitue un fichier ; **PostgreSQL**
  ne contient que la ligne du projet.
- **Port fixe 4000** — l'endpoint Phoenix d'Azimutt écoute sur `PORT` (4000) ; cela ne
  peut pas être remplacé via `environment_variables` (`PORT` est réservé sur Cloud Run).
- **`SECRET_KEY_BASE`** est injecté depuis Secret Manager en tant que variable d'environnement secrète.

Comportement spécifique à la plateforme géré par le point d'entrée à l'exécution : `DATABASE_URL`,
`DATABASE_ENABLE_SSL` et `PHX_HOST` sont tous composés à partir des variables `DB_*` et
d'URL de service injectées (voir § 4).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Azimutt n'expose pas d'endpoint de santé dédié ; par conséquent, les sondes par défaut ciblent le
chemin racine Phoenix `/`, qui renvoie 200 une fois que le serveur a démarré et s'est connecté à
PostgreSQL. Une fenêtre de démarrage généreuse permet d'absorber les migrations Ecto qui s'exécutent au
premier démarrage :

- La **sonde de disponibilité (readiness)** commune est HTTP `GET /` avec un délai initial de 30 secondes.
- La **sonde de démarrage (startup)** par défaut de la variante est HTTP `GET /` avec un délai initial de 60 secondes
  (Azimutt démarre lentement car les migrations s'exécutent avant la liaison de l'endpoint).

Les entrées `startup_probe` / `liveness_probe` spécifiques à chaque variante permettent de les surcharger.

---

## 7. Stockage objet {#7-object-storage}

Un bucket **Cloud Storage** dédié (suffixe de nom `storage`, `STANDARD`,
`public_access_prevention = enforced`) est déclaré ici et provisionné par le
socle, qui accorde également l'accès au compte de service de la charge de travail. Cette couche
le monte par défaut sur `/app/uploads` (le bucket est `gcs-<application_name><prefix>-storage`), sur
Cloud Run et GKE, de sorte que le contenu des projets "stockés dans Azimutt" survit à un redémarrage.
Les propres `gcs_volumes` du propriétaire y sont ajoutés. Le montage est omis uniquement si un autre
élément occupe déjà `/app/uploads` : un volume du propriétaire doté de ce `mount_path`, le
disque partagé (NFS) ou, sur GKE, un disque persistant. Les fichiers de projet résident alors sur ce montage à la place
(vérifié lors d'un plan, et non sur un site en cours d'exécution).
Testé sur de vrais sites le 25 décembre 2026 : avec l'ancien code sur Cloud Run, un projet stocké
ne pouvait pas être ouvert après un redémarrage ; avec le montage, sur Cloud Run et GKE, un nouveau
projet était toujours présent, à l'identique, après un redémarrage et après un second apply.

**Sites existants :** les fichiers de projet enregistrés avant cette mise à jour se trouvent à l'intérieur du conteneur. Ils sont perdus lorsque la mise à jour remplace le conteneur. Rien ne les copie. Téléchargez chaque projet stocké depuis Azimutt avant d'appliquer la mise à jour.

Répertoriez le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

À sa valeur par défaut `nfs_mount_path`, `enable_nfs` n'a aucun effet sur Azimutt, sur Cloud Run ou GKE — consultez
[Azimutt_GKE](Azimutt_GKE.md).

---

Pour la configuration spécifique à Azimutt et orientée utilisateur (variables par groupe, sorties, et
comment explorer chaque service depuis la console et la CLI), consultez les guides de plateforme :
**[Azimutt_GKE](Azimutt_GKE.md)** et **[Azimutt_CloudRun](Azimutt_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Azimutt sur Google Cloud Run](Azimutt_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Azimutt sur GKE Autopilot](Azimutt_GKE.md) — cette configuration déployée sur GKE.
