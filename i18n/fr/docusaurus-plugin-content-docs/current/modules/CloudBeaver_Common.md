---
title: "CloudBeaver Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module CloudBeaver — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/CloudBeaver_Common.md @ 2ea88681 sha256:592985312fcf -->

# CloudBeaver Common — Configuration d'application partagée {#cloudbeaver-common--shared-application-configuration}

`CloudBeaver_Common` est la **couche application partagée** pour CloudBeaver. Elle n'est pas déployée de manière isolée ; elle fournit plutôt la configuration spécifique à CloudBeaver sur laquelle s'appuient à la fois [CloudBeaver_GKE](CloudBeaver_GKE.md) et [CloudBeaver_CloudRun](CloudBeaver_CloudRun.md), afin que les deux variantes de la plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface utilisateur de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

CloudBeaver est un gestionnaire de bases de données web accessible par navigateur issu du projet DBeaver : une console d'administration permettant de se connecter et d'interroger PostgreSQL, MySQL, SQL Server, Oracle, SQLite et bien d'autres moteurs via une unique interface web. Il est autonome — il stocke son propre état (une base de données de métadonnées intégrée, les connexions enregistrées, les utilisateurs et la configuration) dans un répertoire de travail et ne requiert **aucune base de données d'application externe** propre.

Pour l'infrastructure qui provisionne et exécute réellement CloudBeaver, consultez les guides de plateforme ([CloudBeaver_GKE](CloudBeaver_GKE.md), [CloudBeaver_CloudRun](CloudBeaver_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par CloudBeaver_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Encapsule l'image officielle `dbeaver/cloudbeaver` via un Dockerfile léger afin que le socle puisse la compiler/la mettre en miroir dans **Artifact Registry** | Sortie `container_image` du déploiement de la plateforme |
| Port du conteneur | Fixe le port de l'interface web sur **8978** | §Compute dans les guides de plateforme |
| Moteur de base de données | Définit `database_type = "NONE"` — CloudBeaver ne provisionne **aucun Cloud SQL** ; il conserve son propre état dans le volume de l'espace de travail | §Application behaviour dans les guides de plateforme |
| Stockage persistant | Déclare un bucket **Cloud Storage** (suffixe `storage`) et un volume d'espace de travail monté sur `/opt/cloudbeaver/workspace` | Sortie `storage_buckets` ; §Persistence dans les guides de plateforme |
| Secrets | `CB_ADMIN_PASSWORD`, le mot de passe généré du premier administrateur (`cbadmin`) | §Secrets dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `/` (HTTP 200 une fois l'interface prête) | §Observability dans les guides de plateforme |
| Valeurs de mise à l'échelle par défaut | `min_instance_count = 1`, `max_instance_count = 1` — un service JVM à écriture unique | §Scaling dans les guides de plateforme |

---

## 2. Image de conteneur et build {#2-container-image-and-build}

CloudBeaver est fourni sous forme d'image amont préconstruite, `dbeaver/cloudbeaver`. Cette couche l'encapsule dans un **Dockerfile léger** (`scripts/Dockerfile`) afin que le socle puisse la compiler avec Cloud Build (Kaniko) et mettre le résultat en miroir dans le dépôt Artifact Registry du déploiement :

```dockerfile
ARG CLOUDBEAVER_VERSION=26.3.1
FROM dbeaver/cloudbeaver:${CLOUDBEAVER_VERSION}
```

- **`image_source = "custom"`** avec `container_build_config.enabled = true` — l'image est compilée (mise en miroir) plutôt que récupérée directement.
- **`CLOUDBEAVER_VERSION` est un ARG de build spécifique à l'application.** Le socle injecte le paramètre générique `APP_VERSION` (et l'forcerait à `latest`) ; le Dockerfile lit délibérément son **propre** ARG `CLOUDBEAVER_VERSION` à la place afin qu'une version `application_version` épinglée se propage correctement. `latest` est mappé sur la version testée `26.3.1`, de sorte qu'un site ne change pas de version de lui-même.
- Aucun point d'entrée personnalisé n'est greffé — le démarrage propre de l'image amont est utilisé sans modification. Lors du premier démarrage avec un espace de travail vide, CloudBeaver crée lui-même l'administrateur à partir de `CB_SERVER_NAME`, `CB_ADMIN_NAME` et `CB_ADMIN_PASSWORD`.

Inspectez l'image déployée :

```bash
gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" \
  --format='value(spec.template.spec.containers[0].image)'   # Cloud Run
```

---

## 3. Pas de base de données d'application {#3-no-application-database}

Contrairement aux applications s'appuyant sur une base de données, `CloudBeaver_Common` définit **`database_type = "NONE"`**. La plateforme ne provisionne **aucune instance Cloud SQL, aucune base de données d'application et aucun job d'initialisation de base de données** pour CloudBeaver. Tout l'état propre de CloudBeaver — sa base de données de métadonnées H2 intégrée, les définitions de connexion, les utilisateurs qu'il gère et sa configuration — réside entièrement dans le répertoire de l'espace de travail (`/opt/cloudbeaver/workspace`), qui s'appuie sur le volume persistant décrit ci-dessous.

Les bases de données qu'administre CloudBeaver sont entièrement distinctes : un opérateur les ajoute dans l'interface CloudBeaver après le déploiement (par exemple, en pointant vers le Cloud SQL partagé du déploiement via le VPC). Ces connexions ne sont pas provisionnées par ce module.

En l'absence de base de données d'application, `initialization_jobs` prend une valeur vide par défaut et aucun job d'amorçage n'est injecté. Les variables `initialization_jobs` fournies par l'opérateur continuent d'être transmises telles quelles si elles sont renseignées.

---

## 4. Stockage persistant — l'espace de travail {#4-persistent-storage--the-workspace}

CloudBeaver fait persister **l'intégralité** de son état sous un répertoire de travail fixe, `/opt/cloudbeaver/workspace`. Ce chemin est intégré dans l'image amont et n'est pas configurable par variable d'environnement ; il doit donc constituer la cible de montage du volume persistant. Cette couche déclare un unique bucket **Cloud Storage** à cette fin :

```hcl
storage_buckets = [{ name_suffix = "storage", storage_class = "STANDARD", ... }]
```

La manière dont l'espace de travail est réellement monté diffère selon la plateforme :

- **Cloud Run** — le bucket est monté en tant que volume **GCS FUSE** nommé `storage` sur `/opt/cloudbeaver/workspace` (`enable_gcs_storage_volume` prend par défaut la valeur `true` dans cette couche).
- **GKE** — lorsqu'un **PVC de type bloc** StatefulSet est activé (`stateful_pvc_enabled = true`, la configuration recommandée), le PVC est monté sur le même chemin et la couche définit automatiquement `enable_gcs_storage_volume = false` pour éviter un double montage sur `/opt/cloudbeaver/workspace`. Un PVC de type bloc — et non GCS FUSE — est le stockage sous-jacent approprié pour la base de données H2 intégrée de CloudBeaver.

Lister le bucket après le déploiement :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

## 5. Le mot de passe de l'administrateur {#5-the-administrators-password}

`CloudBeaver_Common` génère un mot de passe avec `App_Common/modules/admin_password`, le stocke dans Secret Manager et le transmet en tant que `CB_ADMIN_PASSWORD` via `secret_ids` et `secret_values`. Conjugué à `CB_ADMIN_NAME` (`cbadmin`) et `CB_SERVER_NAME`, il permet à CloudBeaver de s'initialiser lors du premier démarrage, avant quiconque ne puisse ouvrir le site. Les deux noms peuvent être modifiés via `environment_variables` avant le premier déploiement.

> **Note de sécurité.** Sans ces deux valeurs, le premier visiteur deviendrait l'administrateur. Elles ne prennent effet que dans un espace de travail vide ; un site déjà configuré les ignore.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut sont des contrôles HTTP ciblant le chemin racine `/` — CloudBeaver y sert son interface web et renvoie **HTTP 200** une fois que la JVM a complètement démarré et que l'espace de travail est prêt. L'endpoint étant public et non authentifié (la page de connexion/configuration), il constitue une cible de sonde valide à la fois pour le frontal Cloud Run et le kubelet GKE.

- **Cloud Run** — sonde de démarrage HTTP `/`, délai initial de 15 s, fenêtre de 10 échecs ; sonde de vivacité HTTP `/`, délai initial de 30 s.
- **GKE** — les mêmes valeurs par défaut de sonde HTTP `/`, ajustées pour le temps de démarrage de la JVM.

CloudBeaver repose sur la JVM et subit des démarrages à froid lents, ce qui explique pourquoi les deux variantes définissent par défaut `min_instance_count = 1`.

---

## 7. Modèle de mise à l'échelle {#7-scaling-model}

L'espace de travail de CloudBeaver est un stockage à **écriture unique** (une base de données H2 intégrée plus une configuration basée sur des fichiers). L'exécution de plusieurs instances simultanées sur le même espace de travail corrompt cet état. Par conséquent, les deux variantes utilisent par défaut une seule instance :

- **`min_instance_count = 1`** — maintenir une instance chaude pour éviter les démarrages à froid lents de la JVM.
- **`max_instance_count = 1`** — ne jamais exécuter un deuxième rédacteur sur l'espace de travail.

Il n'y a ni Redis ni file d'attente : `enable_redis` est forcé à `false` dans les deux variantes.

---

Pour la configuration spécifique à CloudBeaver et destinée à l'utilisateur (variables par groupe, sorties et modalités d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[CloudBeaver_GKE](CloudBeaver_GKE.md)** et **[CloudBeaver_CloudRun](CloudBeaver_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [CloudBeaver sur Google Cloud Run](CloudBeaver_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [CloudBeaver sur GKE Autopilot](CloudBeaver_GKE.md) — cette configuration déployée sur GKE.
