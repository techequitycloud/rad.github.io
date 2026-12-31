---
title: "Audiobookshelf Common — Configuration applicative partagée"
description: "Référence de la configuration partagée du module Audiobookshelf — paramètres de la couche applicative utilisés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Audiobookshelf_Common.md @ 3ab7d334 sha256:8fb3033418f6 -->

# Audiobookshelf Common — Configuration applicative partagée {#audiobookshelf-common--shared-application-configuration}

`Audiobookshelf_Common` est la **couche applicative partagée** d'Audiobookshelf. Elle
n'est pas déployée seule ; elle fournit la configuration propre à Audiobookshelf sur
laquelle s'appuient à la fois [Audiobookshelf_GKE](Audiobookshelf_GKE.md) et
[Audiobookshelf_CloudRun](Audiobookshelf_CloudRun.md), afin que les deux variantes de
plateforme se comportent de manière identique là où cela compte. Les utilisateurs
finaux ne configurent jamais cette couche directement — elle n'a aucune entrée propre
dans l'interface de déploiement — mais comprendre ce qu'elle fournit explique les
valeurs par défaut que vous voyez dans la documentation des plateformes.

Pour l'infrastructure qui provisionne et exécute réellement Audiobookshelf, consultez
les guides des plateformes ([Audiobookshelf_GKE](Audiobookshelf_GKE.md),
[Audiobookshelf_CloudRun](Audiobookshelf_CloudRun.md)) et les guides du socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Audiobookshelf_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Enveloppe l'image officielle `ghcr.io/advplyr/audiobookshelf` avec un léger `Dockerfile` et la build/met en miroir dans **Artifact Registry** via Cloud Build (Kaniko) | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Aucun** — Audiobookshelf intègre sa propre base de données **SQLite** sous `CONFIG_PATH` ; pas de Cloud SQL, pas de job d'initialisation, pas de job de migrations | `database_type = "NONE"` dans la configuration |
| Stockage persistant | Déclare un unique bucket de données **Cloud Storage** et le monte sur `/data` (couvrant à la fois `CONFIG_PATH` et `METADATA_PATH`) | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement de base : `CONFIG_PATH`, `METADATA_PATH`, port du conteneur `80` (pas de variable d'environnement `PORT` — c'est un nom réservé de Cloud Run) | Comportement de l'application dans les guides de la plateforme |
| Contrôles de santé | Fournit la sonde de vivacité/démarrage par défaut ciblant `/healthcheck` | §Observabilité dans les guides de la plateforme |
| Secrets | Le mot de passe généré du premier administrateur (`admin`), créé avant que le site ne soit accessible | Sortie `admin_password_secret` |

---

## 2. One secret: the first administrator's password {#2-one-secret-the-first-administrators-password}

Il n'y a pas de clés cryptographiques, pas de secret JWT et pas de mot de passe de base de données à générer.
Le seul secret est le mot de passe du premier administrateur :

- Sur un nouveau site, le point d'entrée du conteneur démarre Audiobookshelf sur localhost uniquement, crée
  l'utilisateur **root** `admin` avec le mot de passe généré, puis ouvre le site.
- Le secret n'est lu que tant que le site n'a pas d'administrateur. Un site existant conserve ses
  comptes, et un mot de passe modifié dans l'interface web n'est pas réécrit dans Secret Manager.
- Les jetons API sont générés ensuite dans l'interface web (Settings → Users), et non injectés au
  moment du déploiement.

`Audiobookshelf_Common` transmet le mot de passe sous forme de `RAD_ADMIN_PASSWORD` via ses
sorties `secret_ids` et `secret_values`, que les deux wrappers de variantes connectent au socle
(`module_secret_env_vars` / `explicit_secret_values`). Consultez [App_Common](App_Common.md) pour le
modèle de secret partagé.

---

## 3. Pas de base de données, pas de job d'initialisation {#3-no-database-no-init-job}

Audiobookshelf stocke **tout** l'état de son application dans une base de données
**SQLite** autogérée qu'il crée et migre lui-même au premier démarrage. Par
conséquent :

- `database_type = "NONE"`, `db_name = ""`, `db_user = ""` et
  `enable_cloudsql_volume = false` — aucune instance Cloud SQL, aucun Auth Proxy ni
  aucun utilisateur de base de données n'est provisionné.
- **Aucun job `db-init` n'est injecté.** Audiobookshelf crée lui-même son schéma au
  premier lancement ; `initialization_jobs` vaut donc par défaut une liste vide. Des
  jobs personnalisés peuvent toujours être fournis (pour des chargements de données
  ou des migrations ponctuels), mais aucun n'est requis.
- **Pas de Redis.** Audiobookshelf est une application à rédacteur unique ;
  `enable_redis` est forcé à `false` dans les deux wrappers de variante.

Comme le fichier SQLite réside sous le montage persistant `/data` (voir ci-dessous),
la base de données survit aux redémarrages de révisions/de pods et aux mises à niveau
de version de l'application.

---

## 4. Stockage persistant — un unique montage `/data` {#4-persistent-storage--a-single-data-mount}

Audiobookshelf conserve sa base de données de configuration SQLite sous `CONFIG_PATH`
et ses pochettes / métadonnées en cache sous `METADATA_PATH`. Les deux sont redirigés
sous **un seul** montage persistant, afin qu'un unique volume couvre configuration et
métadonnées :

- `CONFIG_PATH = /data/config` — la base de données SQLite et la configuration de
  l'application.
- `METADATA_PATH = /data/metadata` — les pochettes et les métadonnées en cache.

`Audiobookshelf_Common` déclare un bucket de données Cloud Storage (`name_suffix =
"storage"`) et, lorsque `enable_gcs_storage_volume = true`, le monte sur `/data`. Les
deux variantes réalisent ce montage différemment :

- **Cloud Run** monte le bucket comme un volume **GCS FUSE** sur `/data` (nécessite
  l'environnement d'exécution gen2).
- **GKE** monte un **Persistent Volume Claim bloc** sur `/data` via un StatefulSet.
  gcsfuse **corrompt** SQLite et l'index des fichiers multimédias ; un véritable PVC
  bloc est donc requis ; dans ce cas, le wrapper définit
  `enable_gcs_storage_volume = false` pour éviter un double montage sur le même
  chemin.

Une bibliothèque multimédia supplémentaire (livres audio / podcasts) peut être
rattachée via `gcs_volumes` (par exemple un bucket en lecture seule monté sur
`/audiobooks`), qui est concaténée au volume de stockage.

Listez le bucket de données après le déploiement :

```bash
gcloud storage buckets list --project "$PROJECT"
gcloud storage ls gs://<data-bucket>/          # bucket name is in the platform Outputs
```

---

## 5. Container image and version pinning {#5-container-image-and-version-pinning}

L'image est un **wrapper léger** (thin wrapper) construit `FROM ghcr.io/advplyr/audiobookshelf` afin que
le socle puisse la mettre en miroir dans Artifact Registry :

- Le build s'exécute via **Cloud Build avec Kaniko** et respecte l'ARG de
  build spécifique à l'application **`AUDIOBOOKSHELF_VERSION`** — et délibérément *pas* l'ARG
  générique `APP_VERSION` injecté par le socle (qui le
  forcerait à `latest`). Lorsque `application_version = "latest"`, l'ARG
  résout vers la valeur par défaut épinglée `2.39.0` ; sinon,
  il utilise le tag demandé.
- `enable_image_mirroring = true` par défaut, de sorte que l'image soit tirée une seule
  fois dans l'Artifact Registry du tenant et servie depuis cet emplacement.

Inspectez l'image construite et le registre à partir des sorties de déploiement de la plateforme
(`container_image`, `container_registry`) ou de la commande suivante :

```bash
gcloud artifacts docker images list \
  <region>-docker.pkg.dev/$PROJECT/<repo>/audiobookshelf --project "$PROJECT"
```

---

## 6. Paramètres principaux de l'application {#6-core-application-settings}

`Audiobookshelf_Common` établit l'environnement de référence afin que l'application
démarre correctement dès le premier lancement :

- **Port** — le conteneur écoute sur le port `80` via `container_port` (le port HTTP
  par défaut d'Audiobookshelf). Il n'y a **pas de variable d'environnement `PORT`** —
  Audiobookshelf écoute sur le `$PORT` que Cloud Run injecte automatiquement à partir
  de `container_port`, et une variable d'environnement `PORT` fournie par
  l'utilisateur est un nom réservé que la plateforme refuse ; le module n'en définit
  donc délibérément aucune.
- **Chemin de configuration** — `CONFIG_PATH = "/data/config"`.
- **Chemin des métadonnées** — `METADATA_PATH = "/data/metadata"`.

`CONFIG_PATH`/`METADATA_PATH` peuvent être surchargés via `environment_variables`
lorsque la même clé est fournie, mais les modifier après le premier démarrage rendrait
orphelines la base de données SQLite existante et les métadonnées en cache.

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut ciblent **`/healthcheck`**, l'endpoint non authentifié d'Audiobookshelf qui renvoie `200` une fois que le serveur est prêt. Le chemin de la sonde étant public, elle réussit dès que le serveur HTTP se lie et ne nécessite pas d'authentification.

- **Sonde de démarrage (startup)** — HTTP `/healthcheck`, délai initial de 15 secondes, période de 10 secondes, 55 échecs autorisés (soit environ 565 secondes de grâce au premier démarrage).
- **Sonde de vivacité** — HTTP `/healthcheck`, délai initial de 30 secondes, période de 30 secondes, 3 échecs autorisés.

---

Pour la configuration spécifique à Audiobookshelf et destinée aux utilisateurs (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de la plateforme : **[Audiobookshelf_GKE](Audiobookshelf_GKE.md)** et **[Audiobookshelf_CloudRun](Audiobookshelf_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Audiobookshelf sur Google Cloud Run](Audiobookshelf_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Audiobookshelf sur GKE Autopilot](Audiobookshelf_GKE.md) — cette configuration déployée sur GKE.
