---
title: "Synapse Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Synapse — paramètres au niveau de l'application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Synapse_Common.md @ 2ea88681 sha256:0ba5cadf4334 -->

# Synapse Common — Configuration d'application partagée {#synapse-common--shared-application-configuration}

`Synapse_Common` est la **couche applicative partagée** de Synapse, le homeserver
[Matrix](https://matrix.org/) de référence. Elle n'est pas déployée de manière isolée ; elle
fournit à la place la configuration spécifique à Synapse sur laquelle s'appuient
à la fois [Synapse_GKE](Synapse_GKE.md) et [Synapse_CloudRun](Synapse_CloudRun.md),
afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne
configurent jamais directement cette couche — elle n'a pas d'entrées d'UI de déploiement propres — mais
comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Synapse, consultez les guides de plateforme
([Synapse_GKE](Synapse_GKE.md), [Synapse_CloudRun](Synapse_CloudRun.md)) et
les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Synapse_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère un `registration_shared_secret` stable (injecté sous forme de `REGISTRATION_SHARED_SECRET` via la sortie `secret_ids`) et un mot de passe superutilisateur, tous deux stockés dans **Secret Manager** | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe l'image officielle `matrixdotorg/synapse` avec un script de démarrage qui génère `homeserver.yaml` + une clé de signature persistante et connecte le PostgreSQL de la plateforme ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme le seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement : `db-init` (crée la base de données avec le **collationnement obligatoire `C`** et le rôle applicatif) | Sortie `initialization_jobs` |
| Stockage objet | Déclare le compartiment de données **Cloud Storage** | Sortie `storage_buckets` |
| Paramètres de base | Définit l'environnement Synapse de référence : `server_name`, port d'écoute HTTP (`8008`), répertoire de données, rapports de statistiques, inscription | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de démarrage/vivacité/disponibilité (readiness) par défaut ciblant `/health` | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques et clé de signature {#2-cryptographic-secrets-and-the-signing-key}

Deux secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais
définis en clair :

- **`registration_shared_secret`** — une chaîne aléatoire stable injectée comme
  variable d'environnement secrète `REGISTRATION_SHARED_SECRET` (la seule clé de la
  sortie `secret_ids` que transmettent à la fois `Synapse_CloudRun` et `Synapse_GKE`) et écrite dans un
  extrait `conf.d` au démarrage. Elle autorise la création d'administrateurs/utilisateurs hors bande avec
  l'outil `register_new_matrix_user` (l'inscription libre en libre-service est **désactivée** par
  défaut). La faire pivoter après le premier démarrage invalide tout script d'inscription qui
  code en dur l'ancienne valeur.
- **Mot de passe superutilisateur** — stocké dans Secret Manager (`secret-<prefix>-synapse-superuser-password`). Sur un
  site sans aucun compte, le script de démarrage crée l'administrateur `admin` avec celui-ci, avant que
  le site ne soit joignable, sur les deux plateformes.

**La clé de signature n'est pas un secret Secret Manager — c'est un fichier** sur le disque
partagé (`/data/<server_name>.signing.key`).

**Le script de démarrage écrit `homeserver.yaml` et la clé de signature une seule fois**, sur le disque partagé `/data`.
Il ne génère jamais de nouvelle clé pour un site possédant des comptes : si la clé est manquante ou si un site connu a une
base de données vide, Synapse ne démarre pas, rien n'est modifié et les logs indiquent quoi restaurer. Pour
poursuivre intentionnellement avec une nouvelle clé, définissez `SYNAPSE_NEW_SIGNING_KEY = "true"` dans `environment_variables`.

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret se trouve dans les
sorties de déploiement de la plateforme (`database_password_secret`).

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~synapse"
# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Synapse nécessite **PostgreSQL 15** ; le moteur est figé et MySQL ou d'autres moteurs ne sont
pas pris en charge. Synapse impose en outre l'exigence stricte que sa base de données soit créée
avec **`LC_COLLATE='C'` et `LC_CTYPE='C'`** — elle refuse de démarrer avec tout autre
collationnement (`Database has incorrect values for … collation`). Le socle générique
`db-create` ne configure pas cela, c'est pourquoi `Synapse_Common` intègre un job dédié `db-init` qui
exécute `postgres:15-alpine` et de manière idempotente :

1. Attend que PostgreSQL soit joignable via le proxy d'authentification Cloud SQL,
2. Crée (ou met à jour le mot de passe du) rôle applicatif,
3. Crée la base de données applicative avec `ENCODING 'UTF8' LC_COLLATE='C' LC_CTYPE='C'
   TEMPLATE template0`, détenue par le rôle applicatif — recréant une base de données vide
   avec un mauvais collationnement si le socle en a créé une en premier (pas de perte de données sur une
   BD vide),
4. Accorde tous les privilèges sur la base de données au rôle applicatif,
5. Signale au proxy d'authentification Cloud SQL de s'arrêter proprement afin que le job se termine.

**Il n'y a pas de job de migration.** Contrairement aux applications de style Django, Synapse crée et met à niveau son
propre schéma automatiquement à chaque démarrage — `db-init` prépare uniquement
la base de données et le rôle en collationnement C. Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
# Verify the collation:
#   SELECT datname, datcollate, datctype FROM pg_database WHERE datname = '<db-name>';
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée ajoute un script de démarrage (`synapse_start.py`) à `matrixdotorg/synapse:<version>`. Synapse est
configuré par un fichier YAML et une clé de signature — et **non** par des variables d'environnement. À chaque démarrage, le script :

- **Compte les comptes dans la base de données.** L'absence de réponse ne signifie pas "aucun compte" : dans ce cas, rien n'est modifié et
  Synapse ne démarre pas.
- **Vérifie les fichiers de `/data` par rapport à la base de données** et écrit la configuration et la clé de signature
  sur un nouveau site.
- **Écrit `conf.d/00-cloud.yaml`** : PostgreSQL (socket Unix sur Cloud Run, Auth Proxy sur GKE), le
  port d'écoute `0.0.0.0:8008`, `public_baseurl`, et les journaux vers les logs du conteneur. Vos propres fichiers dans
  `/data/conf.d` portant un nom ultérieur l'emportent.
- **Crée l'administrateur** sur un site sans aucun compte, sur un port que seul le conteneur peut atteindre.
- **Démarre Synapse** de sorte qu'il utilise l'adresse du visiteur enregistrée par Google dans `X-Forwarded-For`, et non
  une entrée écrite par le visiteur (`RAD_PROXY_HOPS`, définie par le module).

L'image est construite avec un ARG de build spécifique à l'application `SYNAPSE_VERSION` (utilisant par défaut une
version épinglée `v1.167.1` lorsque `application_version = "latest"`) afin que le `APP_VERSION` générique
injecté par le socle ne puisse pas forcer un tag d'image de base `latest` invalide.

---

## 5. Paramètres d'application de base {#5-core-application-settings}

`Synapse_Common` établit l'environnement Synapse de référence afin que le homeserver démarre
correctement au premier lancement :

- **`SYNAPSE_SERVER_NAME`** — le `server_name` Matrix, le domaine intégré dans chaque ID
  utilisateur (`@user:server_name`) et dans la fédération. Par défaut, un espace réservé
  (`matrix.local`). Définissez l'entrée `server_name`
  sur votre domaine **avant** le premier déploiement ; un site avec des comptes conserve son nom.
- **`SYNAPSE_PORT = "8008"`** — le port d'écoute HTTP. C'est une simple variable d'environnement (Synapse
  écoute sur un port défini dans le fichier de configuration, et non sur `$PORT`), il n'y a donc pas de conflit
  avec le port réservé de Cloud Run.
- **`SYNAPSE_DATA_DIR = "/data"`** — l'emplacement où résident `homeserver.yaml`, les surcharges `conf.d` et
  la clé de signature. Doit se trouver sur un stockage persistant (voir §2).
- **`SYNAPSE_REPORT_STATS = "no"`** — désactive les statistiques d'utilisation anonymes.
- **Inscription** — l'inscription libre en libre-service est désactivée par défaut ; le script de
  démarrage crée le premier administrateur.

Redis est intentionnellement **non** utilisé — Synapse s'exécute comme un processus principal unique, aucun
`REDIS_URL` n'est donc injecté.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage, de vivacité et de disponibilité (readiness) par défaut ciblent **`/health`** — un
point de terminaison non authentifié qui renvoie un simple `200 OK` dès que Synapse est à l'écoute.
Étant donné que Synapse exécute ses propres migrations de schéma au démarrage, le premier lancement peut prendre un peu
plus de temps qu'un redémarrage en régime permanent, de sorte que la sonde de démarrage dispose d'une marge généreuse.

- **Cloud Run / GKE** utilisent des sondes HTTP ciblant `/health` sur le port `8008`. Le chemin de la sonde
  doit rester sur ce point de terminaison public et non authentifié — le pointer vers un chemin d'API Matrix
  authentifié renverrait 401/403 et la révision/le pod ne deviendraient jamais Ready
  alors même que le homeserver a démarré correctement.
- La sonde de version de l'API client Matrix **`GET /_matrix/client/versions`** (qui renvoie
  les versions de spécification prises en charge au format JSON) constitue un bon test de disponibilité post-déploiement vérifiant que
  l'API client complète — et pas seulement l'écouteur de santé — répond.

Les valeurs par défaut des variables `startup_probe`/`liveness_probe` de `Synapse_Common` ciblent
`/health` (la sonde de disponibilité, codée en dur dans `Synapse_Common`, le fait toujours). Les deux,
`Synapse_CloudRun` et `Synapse_GKE`, remplacent actuellement le chemin de la sonde de démarrage et de vivacité
par un simple `/` dans leur propre `variables.tf` — vérifiez le chemin de sonde réel de la révision
déployée (`gcloud run revisions describe` / `kubectl get pod -o yaml`)
avant de supposer que `/health` est ce qui est en service.

---

## 7. Stockage objet {#7-object-storage}

Un compartiment de données **Cloud Storage** dédié est déclaré ici et provisionné par le
socle, qui accorde également l'accès au compte de service de la charge de travail. Le dépôt de médias de Synapse (fichiers téléchargés, avatars, miniatures) est stocké sur le répertoire de données
persistant ; le compartiment est disponible pour les sauvegardes et le stockage auxiliaire. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Synapse et orientée utilisateur (variables par groupe, sorties et
la manière d'explorer chaque service depuis la console et la CLI), consultez les guides de plateforme :
**[Synapse_GKE](Synapse_GKE.md)** et **[Synapse_CloudRun](Synapse_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Synapse sur Google Cloud Run](Synapse_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Synapse sur GKE Autopilot](Synapse_GKE.md) — cette configuration déployée sur GKE.
