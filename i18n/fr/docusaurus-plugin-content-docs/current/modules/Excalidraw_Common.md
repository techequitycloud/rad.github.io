---
title: "Excalidraw Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Excalidraw — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Excalidraw_Common.md @ 2ea88681 sha256:0dd9bb2753ec -->

# Excalidraw Common — Configuration partagée de l'application {#excalidraw-common--shared-application-configuration}

`Excalidraw_Common` est la **couche application partagée** pour Excalidraw. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à Excalidraw sur laquelle s'appuient à la fois [Excalidraw_GKE](Excalidraw_GKE.md) et [Excalidraw_CloudRun](Excalidraw_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface de déploiement qui lui soit propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Excalidraw est un tableau blanc virtuel open source (MIT) permettant de dessiner des diagrammes au style esquissé à la main. La distribution auto-hébergée est une **application monopage (SPA) statique servie par nginx** — il n'y a pas de backend, pas de base de données, pas de comptes utilisateurs et pas de persistance côté serveur. Les dessins résident dans le propre navigateur du visiteur (stockage local) et sont exportés/importés sous forme de fichiers `.excalidraw`. Cela rend le module inhabituellement léger : aucun secret, pas de Cloud SQL, pas de stockage d'objets et pas de cache. Plusieurs fonctionnalités facultatives — la collaboration en direct, « Export to link », les fonctionnalités de diagramme par IA et le navigateur de bibliothèque de formes — appellent les services hébergés d'Excalidraw lorsqu'un utilisateur les invoque ; ces URL sont compilées dans le bundle amont et ne peuvent pas être redirigées par ce module.

Pour l'infrastructure qui provisionne et exécute réellement Excalidraw, consultez les guides de plateforme ([Excalidraw_GKE](Excalidraw_GKE.md), [Excalidraw_CloudRun](Excalidraw_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Excalidraw_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | **Build personnalisé** léger `FROM excalidraw/excalidraw:<version>` ; le build se contente de mettre en miroir la SPA statique dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Port du conteneur | Fixe le **port 80** — l'écouteur nginx à l'intérieur de l'image | §Networking dans les guides de plateforme |
| Moteur de base de données | **Aucun** (`database_type = "NONE"`). Excalidraw n'a pas de backend et ne stocke aucune donnée côté serveur | Aucune instance Cloud SQL n'est créée |
| Secrets | **Aucun** — `secret_ids` et `secret_values` sont des tables vides | Rien n'est écrit dans Secret Manager |
| Stockage d'objets | **Aucun** — `storage_buckets` et `gcs_volumes` sont vides | Aucun bucket GCS n'est provisionné |
| Cache / file d'attente | **Aucun** — pas de Redis, pas de file d'attente de messages | — |
| Amorçage de la base de données | **Aucun** — il n'y a pas de jobs d'initialisation (`initialization_jobs = []`) | La sortie `initialization_jobs` est vide |
| Épinglage de version | Définit un ARG de build `EXCALIDRAW_VERSION` spécifique à l'application afin que le paramètre `APP_VERSION` injecté par le socle ne puisse pas écraser le tag. `application_version = "latest"` correspond au build testé de `latest`, figé par son empreinte (`pinned_excalidraw_version`) | `container_build_config.build_args` |
| Contrôles de santé | Fournit des sondes de démarrage / de vivacité / de disponibilité (readiness) par défaut ciblant le chemin racine `/` | §Observability dans les guides de plateforme |

---

## 2. Image de conteneur {#2-container-image}

L'image est un **build personnalisé léger** plutôt qu'une simple référence pré-construite. Le `Dockerfile` se résume à deux lignes substantielles :

```dockerfile
ARG EXCALIDRAW_VERSION=latest@sha256:f7ee194addd607bf831d2af0f0a34463dd4225e426cf35199ef0b12a803398e9
FROM excalidraw/excalidraw:${EXCALIDRAW_VERSION}
EXPOSE 80
```

- **Image de base :** `excalidraw/excalidraw` — l'image nginx SPA statique officielle publiée sur Docker Hub. Il n'y a pas de serveur d'application : nginx sert le bundle frontal compilé sur le port 80.
- **Pourquoi un build personnalisé :** le build existe pour **mettre en miroir** l'image amont dans l'Artifact Registry du projet (`enable_image_mirroring = true` par défaut) afin que le déploiement ne dépende pas de la disponibilité de Docker Hub ou des quotas de téléchargement, et pour que les politiques Binary Authorization / CMEK s'appliquent à une image locale au projet.
- **Piège lié à l'épinglage de version (pourquoi `EXCALIDRAW_VERSION`, et non `APP_VERSION`) :** le socle injecte `APP_VERSION = application_version` dans `build_args` et **l'emporte** lors de toute fusion, de sorte qu'un paramètre `APP_VERSION` au niveau de Common serait écrasé silencieusement par `latest`. Le tag de base d'Excalidraw est donc dérivé d'un ARG de build `EXCALIDRAW_VERSION` **spécifique à l'application** que le socle ne touche pas. Excalidraw ne publie aucune version numérotée de son image ; par conséquent, `main.tf` définit `pinned_excalidraw_version` sur le build testé de `latest`, figé par son empreinte. `application_version = "latest"` (la valeur par défaut) correspond à ce build et ne suit pas le tag glissant `excalidraw/excalidraw:latest` de Docker Hub. L'image construite conserve le tag `latest`.

Inspectez les arguments de build résolus sans effectuer de déploiement :

```bash
# From within Excalidraw_CloudRun or Excalidraw_GKE:
tofu console
> module.excalidraw_app.config.container_build_config.build_args
```

---

## 3. Base de données, secrets et stockage d'objets — intentionnellement vides {#3-database-secrets-and-object-storage--intentionally-empty}

Comme le frontal Excalidraw auto-hébergé s'exécute entièrement côté client, cette couche ne déclare **aucun** des éléments primitifs avec état qu'utilisent les autres modules d'application :

- **`database_type = "NONE"`** — pas d'instance Cloud SQL, pas de job `db-init`, pas de schéma.
- **`secret_ids = {}` / `secret_values = {}`** — rien n'est écrit dans Secret Manager. Il n'y a pas de clés de chiffrement, de secrets JWT ou de mots de passe de base de données à protéger, et par conséquent aucun à faire pivoter.
- **`storage_buckets = []` / `gcs_volumes = []`** — aucun bucket GCS n'est provisionné et aucun volume GCS Fuse n'est monté.
- **`initialization_jobs = []`** — il n'y a pas d'étape d'amorçage au premier apply ; le service est prêt dès que nginx démarre.

Vous pouvez confirmer les sorties vides depuis le module de plateforme :

```bash
tofu console
> module.excalidraw_app.secret_ids       # {}
> module.excalidraw_app.storage_buckets   # []
```

Par conséquent, les commandes CLI que vous utiliseriez normalement pour inspecter une base de données, lister des secrets ou parcourir un bucket pour cette application ne renverront rien — c'est le comportement attendu et non une erreur de configuration.

---

## 4. Configuration d'exécution et variables vestigiales {#4-runtime-configuration-and-vestigial-variables}

Excalidraw ne nécessite **aucune configuration d'exécution par déploiement** — la même image fonctionne correctement partout. La couche Common transmet une simple table `environment_variables` (vide par défaut) pour des surcharges facultatives, mais le frontal statique n'en lit aucune au moment de l'exécution.

> **Remarque — Entrées Matrix/Element vestigiales.** Ce module a été échafaudé à partir du modèle Element, de sorte que les deux variantes de plateforme déclarent encore les entrées `homeserver_url` et `homeserver_name` et les injectent en tant que variables d'environnement `HOMESERVER_URL` / `HOMESERVER_NAME`. La SPA statique `excalidraw/excalidraw` **ne lit pas ces valeurs** — il s'agit de vestiges inertes qui peuvent être laissés à leurs valeurs par défaut. De même, certaines *descriptions* de variables dans le module font toujours référence au « client web Matrix principal » ; l'artefact déployé est l'image du tableau blanc Excalidraw, comme le confirme la ligne `Dockerfile` `FROM`.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les trois sondes (démarrage, vivacité et disponibilité) sont des requêtes HTTP GET sur le **chemin racine `/`**, que nginx sert avec un `200` dès le démarrage du conteneur. Comme il n'y a pas de backend à initialiser ni de migrations à exécuter, le service devient sain presque immédiatement — la généreuse fenêtre de démarrage des autres modules d'application est inutile ici.

- **Sonde de démarrage (startup) :** HTTP `/`, délai initial de 10 secondes, fenêtre de 6 essais.
- **Sonde de vivacité (liveness) :** HTTP `/`, délai initial de 15 secondes, vérification toutes les 30 secondes.
- **Sonde de disponibilité (readiness) :** HTTP `/`, délai initial de 10 secondes, vérification toutes les 10 secondes.

Les entrées `Excalidraw_CloudRun` / `Excalidraw_GKE` propres à chaque variante permettent de modifier ces valeurs, mais la valeur par défaut du chemin racine est correcte pour la SPA statique et ne devrait que rarement être modifiée.

---

Pour la configuration spécifique à Excalidraw et orientée utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Excalidraw_GKE](Excalidraw_GKE.md)** et **[Excalidraw_CloudRun](Excalidraw_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Excalidraw sur Google Cloud Run](Excalidraw_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Excalidraw sur GKE Autopilot](Excalidraw_GKE.md) — cette configuration déployée sur GKE.
