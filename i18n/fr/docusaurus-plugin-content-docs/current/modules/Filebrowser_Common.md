---
title: "Filebrowser Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Filebrowser — paramètres de la couche application utilisés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Filebrowser_Common.md @ 2ea88681 sha256:cc0794979bd2 -->

# Filebrowser Common — Configuration partagée de l'application {#filebrowser-common--shared-application-configuration}

`Filebrowser_Common` est la **couche application partagée** pour File Browser. Elle n'est
pas déployée seule ; à la place, elle fournit la configuration spécifique à Filebrowser
sur laquelle s'appuie [Filebrowser_GKE](Filebrowser_GKE.md). Elle servait auparavant
également une variante Cloud Run, qui a été abandonnée en septembre 2026 — voir la
remarque ci-dessous. Les utilisateurs finaux ne configurent jamais cette couche
directement — elle ne dispose d'aucune entrée d'UI de déploiement propre —, mais comprendre
ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans
la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Filebrowser, consultez
le guide de la plateforme ([Filebrowser_GKE](Filebrowser_GKE.md)) et les guides
du socle ([App_GKE](App_GKE.md), [App_Common](App_Common.md)).

> **Filebrowser est réservé à GKE depuis septembre 2026.** File Browser stocke
> ses utilisateurs, ses paramètres et ses liens de partage dans une base de données
> bbolt intégrée, qui détient un verrou exclusif pendant toute la durée de vie du
> processus. Cloud Run maintient une révision active même après le transfert du
> trafic, de sorte que la révision sortante ne libérait jamais ce verrou et que
> chaque révision ultérieure échouait au démarrage — le service pouvait être déployé
> une seule fois et jamais mis à jour. GKE n'est pas affecté : un StatefulSet arrête
> l'ancien pod avant de démarrer le nouveau.

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Filebrowser_Common | Où cela apparaît |
|---|---|---|
| Secrets | Un : `ADMIN_PASSWORD`, le premier mot de passe généré de l'utilisateur `admin`. Aucune clé de chiffrement ni aucun secret de signature | Sorties `secret_ids` / `secret_values` et `admin_password_secret_id` |
| Image de conteneur | Enrobe l'image officielle `filebrowser/filebrowser` via un Dockerfile minimal qui ajoute `start.sh` ; construite avec Cloud Build (Kaniko) et mise en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe `database_type = "NONE"` — Filebrowser utilise un fichier **SQLite intégré**, et non Cloud SQL | §Persistence dans les guides de la plateforme |
| Amorçage de la base de données | **Aucun.** Aucun job `db-init` n'est injecté ; `initialization_jobs` est vide, sauf si l'opérateur fournit des jobs personnalisés | Sortie `initialization_jobs` |
| Stockage objet | Déclare un bucket **Cloud Storage** (suffixe `storage`) qui héberge le point de montage persistant `/database` (la base de données SQLite) | Sortie `storage_buckets` |
| Paramètres principaux | Définit `FB_DATABASE = /database/filebrowser.db` et `FB_ROOT = /srv`, et épingle le conteneur sur le port 80 | Comportement de l'application dans les guides de la plateforme |
| Contrôles de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/health` | §Observability dans les guides de la plateforme |

---

## 2. Secrets — le premier mot de passe administrateur {#2-secrets--the-first-administrator-password}

File Browser conserve sa table d'utilisateurs, ses paramètres et ses liens de partage
dans sa propre base de données SQLite intégrée (`/database/filebrowser.db`). Il crée l'utilisateur
`admin` avec un mot de passe publiquement connu.

`Filebrowser_Common` génère un mot de passe, le conserve dans Secret Manager
et le transmet au conteneur sous la forme de `ADMIN_PASSWORD` (`secret_ids` et
`secret_values` ; les deux variantes les transmettent via `module_secret_env_vars = secret_ids` et
`module_explicit_secret_values = secret_values`). `scripts/start.sh` remplace
le mot de passe publiquement connu avant que File Browser n'écoute publiquement,
à chaque démarrage du conteneur. Un mot de passe choisi par le propriétaire n'est
jamais modifié. Si la vérification n'est pas claire, le conteneur s'arrête avec une
erreur. Une sauvegarde restaurée à partir d'un site plus ancien peut ramener le mot
de passe connu ; le démarrage suivant du conteneur le remplace.

Il n'y a pas de clé de chiffrement ni de secret JWT à préserver entre les
redéploiements — le seul état durable est le fichier SQLite sur le volume
`/database` (voir §5).

---

## 3. Image de conteneur et build {#3-container-image-and-build}

L'image personnalisée prend le programme de l'image des créateurs et l'installe sur
Alpine, car leur image n'a ni `curl` ni `jq` depuis la version v2.33. Elle ajoute `start.sh` comme point d'entrée, et le socle la met en miroir dans Artifact Registry :

```dockerfile
ARG FILEBROWSER_VERSION=v2.63.23
FROM filebrowser/filebrowser:${FILEBROWSER_VERSION} AS makers
# ... finds the program, which moved in v2.33

FROM alpine:3.23
RUN apk add --no-cache ca-certificates curl jq mailcap
COPY --from=makers /filebrowser-program /filebrowser
COPY start.sh /start.sh
ENTRYPOINT ["/bin/sh", "/start.sh"]
```

- **ARG de build spécifique à l'application.** Le Dockerfile lit `FILEBROWSER_VERSION`, **et non**
  le paramètre générique `APP_VERSION` injecté par le socle (ce qui forcerait `latest`). Lorsque
  `application_version = "latest"`, Common résout l'argument de build vers le tag
  épinglé `v2.63.23` ; sinon, il transmet le tag demandé tel quel. Cela permet de
  garder un déploiement `latest` reproductible au lieu de courir après un tag amont
  en mouvement.
- **Cloud Build (Kaniko).** L'image est construite via `cloudbuild.yaml` à l'aide de
  l'exécuteur Kaniko et poussée vers le dépôt Artifact Registry partagé du déploiement,
  puis utilisée par le service Cloud Run / la charge de travail GKE.
- **Point d'entrée.** `start.sh` remplace le premier mot de passe
  administrateur (§2), puis démarre le serveur Go de Filebrowser. Il ne remappe
  aucune variable.

---

## 4. Initialisation de la base de données — aucune {#4-database-initialization--none}

Filebrowser gère son propre stockage et ne nécessite **aucune initialisation de
base de données**. Aucun job `db-init` n'est injecté, et `database_type` est fixé à `NONE`.
L'entrée `initialization_jobs` n'est prise en compte que si l'opérateur fournit des jobs
personnalisés (par exemple, pour injecter des fichiers dans l'arborescence servie)
— sinon, elle reste vide.

Au premier démarrage, le binaire Filebrowser crée sa base de données SQLite à
l'emplacement `FB_DATABASE = /database/filebrowser.db` si le fichier n'existe pas encore, initialise
l'utilisateur `admin` (dont le mot de passe publiquement connu est remplacé
par `start.sh`), et commence à servir l'arborescence de fichiers dont la racine est
`FB_ROOT = /srv`.

---

## 5. Stockage objet et persistance {#5-object-storage-and-persistence}

Un seul bucket **Cloud Storage** (suffixe de nom `storage`) est déclaré ici et
provisionné par le socle, qui accorde également l'accès au compte de service de la
charge de travail. Il est monté dans le conteneur sur **`/database`**, qui est l'endroit
où réside la base de données SQLite intégrée — ainsi, les utilisateurs, les paramètres
et les liens de partage survivent aux redémarrages et à la mise à l'échelle à zéro.

- **Cloud Run** monte toujours ce bucket en tant que volume **GCS FUSE** sur `/database`
  (`enable_gcs_storage_volume = true`).
- **GKE** monte le même bucket en tant que volume GCS FUSE **sauf si** un bloc PVC de
  StatefulSet est utilisé au même chemin (`stateful_pvc_enabled = true`), auquel cas Common
  définit `enable_gcs_storage_volume = false` pour éviter un conflit de double montage — le
  PVC fournit alors `/database` à la place.

L'emplacement du bucket est laissé vide afin que le socle le résolve vers la
région de déploiement découverte automatiquement (`coalesce(bucket.location, region)`), ce qui évite
de forcer le remplacement du bucket à emplacement immuable lors d'un nouvel apply
inter-région.

Listez le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
```

---

## 6. Paramètres principaux de l'application {#6-core-application-settings}

`Filebrowser_Common` établit l'environnement de base afin que l'application démarre
correctement lors du premier démarrage :

- **`FB_DATABASE = /database/filebrowser.db`** — pointe la base de données SQLite
  intégrée vers le point de montage persistant `/database`.
- **`FB_ROOT = /srv`** — l'arborescence de fichiers que Filebrowser sert
  et gère.
- **Port de conteneur 80** — l'écouteur HTTP/1.1 par défaut de Filebrowser (correspond
  à `container_port`).
- **Première connexion** — `admin`, avec le mot de passe issu
  de la sortie `admin_password_secret`.

Des variables non secrètes supplémentaires fournies via `environment_variables` sont fusionnées
par-dessus ces valeurs par défaut.

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut ciblent **`/health`** — le
point de terminaison de santé non authentifié de Filebrowser, qui renvoie `200`
dès que le serveur écoute. Comme il n'y a pas de migration de base de données ni
d'étape de schéma au premier lancement, le serveur devient rapidement prêt ; la sonde
de démarrage utilise un délai initial de 15 secondes avec une fenêtre de 40 essais,
et la sonde de vivacité utilise un délai de 30 secondes.

---

Pour la configuration spécifique à Filebrowser et orientée utilisateur (variables par
groupe, sorties et méthode d'exploration de chaque service depuis la Console et la
CLI), consultez le guide de la plateforme : **[Filebrowser_GKE](Filebrowser_GKE.md)**.

## Guides associés {#related-guides}

- [Filebrowser sur GKE Autopilot](Filebrowser_GKE.md) — cette configuration déployée sur GKE.
