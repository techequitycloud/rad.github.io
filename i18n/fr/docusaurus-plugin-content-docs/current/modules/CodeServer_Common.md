---
title: "CodeServer Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module CodeServer — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/CodeServer_Common.md @ 2ea88681 sha256:eff3d156d986 -->

# CodeServer Common — Configuration d'application partagée {#codeserver-common--shared-application-configuration}

`CodeServer_Common` est la **couche application partagée** pour code-server. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à code-server sur laquelle s'appuient à la fois [CodeServer_GKE](CodeServer_GKE.md) et [CodeServer_CloudRun](CodeServer_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

code-server exécute un IDE VS Code complet dans le navigateur, adossé à un espace de travail persistant. Il s'agit d'un conteneur unique et autonome : **pas de base de données, pas de Redis, pas de file d'attente de messages** — tout l'état réside dans le répertoire de l'espace de travail `/home/coder`, que cette couche protège avec un stockage d'objets durable.

Pour l'infrastructure qui provisionne et exécute réellement code-server, consultez les guides de plateforme ([CodeServer_GKE](CodeServer_GKE.md), [CodeServer_CloudRun](CodeServer_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par CodeServer_Common | Où cela apparaît |
|---|---|---|
| Mot de passe de l'éditeur | Génère un mot de passe aléatoire de 24 caractères, le stocke dans **Secret Manager** et l'injecte en tant que variable d'environnement `PASSWORD` pour que la page de connexion de code-server l'exige | Injecté automatiquement lorsque `enable_password = true` ; récupéré via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe l'image officielle `codercom/code-server` avec un `Dockerfile` léger et la build/met en miroir dans **Artifact Registry** via Cloud Build (Kaniko) | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **`database_type = NONE`** — code-server n'a pas de base de données SQL ni de job d'initialisation | §Comportement de l'application dans les guides de plateforme |
| Espace de travail persistant | Déclare le bucket d'espace de travail **Cloud Storage** monté sur `/home/coder` (le serveur de fichiers partagé sur Cloud Run et un PVC bloc sur GKE prennent sa place par défaut) | Sortie `storage_buckets` |
| Paramètres principaux | Définit `BIND_ADDR = 0.0.0.0:8080` pour que le front-end de la plateforme puisse router vers l'éditeur ; valeurs par défaut de mise à l'échelle à instance unique | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage / vivacité par défaut ciblant le point de terminaison non authentifié `/healthz` | §Observabilité dans les guides de plateforme |

---

## 2. Mot de passe de l'éditeur dans Secret Manager {#2-editor-password-in-secret-manager}

Lorsque `enable_password = true` (valeur par défaut), un secret unique est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini en texte clair :

- **`PASSWORD`** — une chaîne alphanumérique aléatoire de 24 caractères (`special = false`). Injectée dans le conteneur en tant que variable d'environnement `PASSWORD`, que code-server lit pour protéger sa page de connexion. Toute personne accédant à l'URL de l'éditeur doit saisir ce mot de passe. Le secret est nommé `secret-<wrapper_prefix>-<application_name>-password`.

Le mot de passe reste stable lors des nouveaux apply (pris en charge par une ressource `random_password` dans l'état), de sorte que les redéploiements ne bloquent pas les utilisateurs existants. Récupérez-le après le déploiement :

```bash
# List the password secret for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~codeserver AND name~password"

# Read the current editor password:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

L'ID du secret apparaît également comme sortie de plateforme `codeserver_password_secret_id` (GKE) / sortie Common `password_secret_id`. Définir `enable_password = false` ignore complètement la création du secret et sert l'éditeur **sans authentification** — ce qui n'est approprié que pour un déploiement avec entrée (ingress) privée `internal` accessible uniquement depuis l'intérieur du VPC. Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Image de conteneur et build {#3-container-image-and-build}

code-server est fourni sous forme d'image officielle `codercom/code-server`. Cette couche l'enrobe avec un `Dockerfile` minimal (une seule ligne `FROM codercom/code-server:${CODESERVER_VERSION}` `ARG`) afin que le socle puisse le builder et le mettre en miroir dans Artifact Registry via Cloud Build en utilisant Kaniko :

- **`image_source = "custom"`** avec `container_build_config.enabled = true`.
- Le Dockerfile lit un **argument de build `CODESERVER_VERSION` spécifique à l'application**, *et non* le paramètre générique `APP_VERSION` que le socle injecte (qu'il forcerait à `latest`). Lorsque `application_version = "latest"`, le build épingle `CODESERVER_VERSION = 4.151.0` (une version dont le bon fonctionnement est avéré) ; sinon, il utilise le tag de version demandé.
- `enable_image_mirroring = true` met par défaut en miroir l'image dans Artifact Registry pour éviter les limites de taux de Docker Hub.

Inspectez la référence de l'image buildée :

```bash
gcloud artifacts docker images list \
  <region>-docker.pkg.dev/$PROJECT/<repo>/codeserver --project "$PROJECT"
```

---

## 4. Pas de base de données, pas de Redis, pas de job d'init {#4-no-database-no-redis-no-init-job}

code-server est un éditeur autonome. Cette couche définit **`database_type = NONE`**, ne déclare **aucun job d'initialisation** (seuls les jobs personnalisés fournis par l'utilisateur sont honorés), et les deux variantes de plateforme **désactivent explicitement Redis** (`enable_redis = false`) car le socle l'établit par défaut à `true`. Il n'y a pas de schéma à créer, pas de migration à exécuter et pas de cache à provisionner — la seule ressource avec état est le volume de l'espace de travail (§5).

---

## 5. Stockage persistant de l'espace de travail {#5-persistent-workspace-storage}

code-server conserve l'espace de travail de l'utilisateur, les paramètres de l'éditeur, les extensions installées et sa configuration générée sous **`/home/coder`**. Ce répertoire est la source unique d'état persistant, c'est pourquoi cette couche déclare un bucket **Cloud Storage** (`name_suffix =
"storage"`) que le socle provisionne. Il ne contient l'espace de travail que lorsque ni le serveur de fichiers ni un disque bloc ne le font :

- **Cloud Run** monte le serveur de fichiers partagé (NFS) sur `/home/coder` par défaut. Avec `enable_nfs = false`, le wrapper définit `enable_gcs_storage_volume = true` et monte le bucket à cet endroit en tant que volume **GCS FUSE**.
- **GKE** monte un **PVC bloc StatefulSet** sur `/home/coder` par défaut. Avec `stateful_pvc_enabled = false`, il monte le bucket à la place.
- Sur le bucket, l'installation d'une extension échoue, car GCS FUSE ne peut pas renommer un répertoire. Conservez les valeurs par défaut.

L'emplacement du bucket est laissé vide pour que le socle le résolve sur la région de déploiement (`coalesce(bucket.location, region)`) ; l'épingler risquerait de forcer le remplacement du bucket à emplacement immuable lors d'un nouvel apply inter-régions. Listez le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~codeserver"
```

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent **`/healthz`** — le point de terminaison de santé **non authentifié** de code-server, qui renvoie `200` dès que le serveur HTTP est à l'écoute. C'est important car l'autre chemin de santé de code-server, `/health`, renvoie `401` lorsqu'un `PASSWORD` est défini, ce qui ferait échouer une sonde non authentifiée et provoquerait des redémarrages intempestifs.

- **Cloud Run** utilise des sondes HTTP ciblant `/healthz` (démarrage : délai initial de 15 s, fenêtre de 10 essais ; vivacité : délai de 30 s).
- **GKE** applique la même structure de démarrage/vivacité ; notez que la sonde `default` de la variante GKE cible `/health` — remplacez-la par `/healthz` si un mot de passe est activé pour que les sondes restent non authentifiées.

---

Pour la configuration spécifique à code-server et orientée utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[CodeServer_GKE](CodeServer_GKE.md)** et **[CodeServer_CloudRun](CodeServer_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [code-server sur Google Cloud Run](CodeServer_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [code-server sur GKE Autopilot](CodeServer_GKE.md) — cette configuration déployée sur GKE.
