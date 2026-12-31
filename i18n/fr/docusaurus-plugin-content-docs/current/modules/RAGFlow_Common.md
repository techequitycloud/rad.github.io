---
title: "RAGFlow Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module RAGFlow — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/RAGFlow_Common.md @ 2ea88681 sha256:38f25b2701ef -->

# RAGFlow Common — Configuration d'application partagée {#ragflow-common--shared-application-configuration}

`RAGFlow_Common` est la **couche d'application partagée** pour RAGFlow. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à RAGFlow sur laquelle s'appuient à la fois [RAGFlow_GKE](RAGFlow_GKE.md) et [RAGFlow_CloudRun](RAGFlow_CloudRun.md), afin que les deux variantes de la plateforme se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune entrée d'interface de déploiement propre —, mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement RAGFlow, consultez les guides de plateforme ([RAGFlow_GKE](RAGFlow_GKE.md), [RAGFlow_CloudRun](RAGFlow_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par RAGFlow_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Construit une image personnalisée à partir de `infiniflow/ragflow` via Cloud Build ; `APP_VERSION` est défini à partir de `application_version` de l'appelant | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour MySQL 8.0** comme le seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement qui crée la base de données `rag_flow`, l'utilisateur `ragflow` et attribue les privilèges | Sortie `initialization_jobs` |
| Stockage d'objets | Déclare le bucket de documents **Cloud Storage** (suffixe `documents`) | Sortie `storage_buckets` |
| Paramètres de base | Injecte les variables d'environnement de connexion MySQL, Elasticsearch et Redis ; définit le port du service sur 80 | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la configuration par défaut des sondes de démarrage/vivacité/disponibilité (readiness) ciblant les points de terminaison de santé de RAGFlow | §Observability dans les guides de plateforme |
| Configuration de démarrage | Intègre le fichier `entrypoint.sh` personnalisé qui génère `service_conf.yaml` au démarrage du conteneur | Comportement au démarrage du conteneur |

---

## 2. Image de conteneur et build personnalisé {#2-container-image-and-custom-build}

Contrairement à la plupart des modules d'application qui récupèrent une image préconstruite, `RAGFlow_Common` définit `image_source = "custom"` de manière inconditionnelle. Cloud Build exécute le `Dockerfile` dans `RAGFlow_Common/scripts/` en utilisant `infiniflow/ragflow` comme image de base et transmet `APP_VERSION` en tant qu'argument de build. Le résultat est poussé vers Artifact Registry et déployé sur la plateforme cible. Pour déployer une version différente de RAGFlow, incrémentez `application_version` dans le module de plateforme — cela relance le Cloud Build.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

RAGFlow nécessite **MySQL 8.0** ; le moteur est fixe et PostgreSQL n'est pas pris en charge. Lors du premier déploiement, un job `db-init` unique se connecte à Cloud SQL via l'Auth Proxy et effectue de manière idempotente les actions suivantes :

1. crée la base de données `rag_flow` avec le collationnement `utf8mb4_unicode_ci` (si elle est absente),
2. crée l'utilisateur d'application `ragflow` avec le mot de passe généré,
3. accorde à l'utilisateur tous les privilèges sur cette base de données,
4. envoie un signal d'arrêt au sidecar Cloud SQL Auth Proxy pour que le Job se termine.

Le job peut être réexécuté sans risque. Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Paramètres principaux de l'application et variables d'environnement {#4-core-application-settings-and-environment-variables}

`RAGFlow_Common` établit l'environnement afin que l'application démarre correctement lors du premier lancement. Les variables suivantes sont toujours injectées et ne doivent pas être remplacées via `environment_variables` :

| Variable | Valeur | Objectif |
|---|---|---|
| `MYSQL_HOST` | `127.0.0.1` | Adresse du proxy d'authentification Cloud SQL (GKE : TCP via proxy ; Cloud Run : pont socat) |
| `MYSQL_PORT` | `3306` | Port standard MySQL |
| `MYSQL_DATABASE` | `db_name` (par défaut : `rag_flow`) | Nom de la base de données RAGFlow |
| `MYSQL_USER` | `db_user` (par défaut : `ragflow`) | Utilisateur de la base de données RAGFlow |
| `ELASTICSEARCH_HOSTS` | `elasticsearch_hosts` | Point de terminaison HTTP Elasticsearch |
| `ELASTICSEARCH_USERNAME` | `elasticsearch_username` | Nom d'utilisateur Elasticsearch (vide lorsque la sécurité est désactivée) |
| `REDIS_HOST` | `redis_host` | Hôte du serveur Redis (injecté uniquement lorsqu'il n'est pas vide) |
| `REDIS_PORT` | `redis_port` | Port du serveur Redis (injecté uniquement lorsqu'il n'est pas vide) |

Ajustements spécifiques à la plateforme :

- **Cloud Run** utilise un pont `socat` à l'intérieur du point d'entrée du conteneur pour mapper le socket Unix du proxy d'authentification Cloud SQL à `127.0.0.1:3306`, car le client PyMySQL de RAGFlow ne peut pas se connecter directement via un chemin de socket Unix.
- **GKE** se connecte à l'Auth Proxy via TCP ; aucun pont de socket n'est nécessaire.
- **Résolution de l'hôte Redis.** Le fichier `entrypoint.sh` intégré privilégie un `REDIS_HOST` explicite ; lorsqu'il n'est pas défini, il se replie sur `NFS_SERVER_IP` (la machine virtuelle NFS de la plateforme, qui héberge également Redis) avant de finalement utiliser `127.0.0.1` par défaut. `RAGFlow_CloudRun` et `RAGFlow_GKE` transmettent tous deux `enable_redis` de manière inconditionnelle (sans condition sur la définition de `redis_host`), de sorte que ce repli se résout de manière fiable vers une instance Redis fonctionnelle.

---

## 5. Configuration de démarrage — `service_conf.yaml` {#5-startup-configuration--service_confyaml}

RAGFlow nécessite un fichier `service_conf.yaml` à l'emplacement `/ragflow/conf/service_conf.yaml` avant de démarrer. Le fichier `entrypoint.sh` personnalisé intégré par ce module génère ce fichier à partir des variables d'environnement injectées au démarrage du conteneur. Le fichier relie la connexion MySQL, le point de terminaison Elasticsearch, la connexion Redis et les paramètres MinIO/OAuth optionnels. Le point d'entrée délègue ensuite au script de démarrage propre à l'image RAGFlow.

Cela signifie que l'image de conteneur elle-même ne contient aucun secret — tous les détails de connexion sont injectés au moment de l'exécution via Secret Manager et les variables d'environnement.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

RAGFlow charge les modèles d'incorporation (embedding) lors du premier démarrage, ce qui peut prendre de 2 à 3 minutes. Les sondes par défaut sont ajustées pour tenir compte de cela :

| Sonde | Chemin | Délai initial | Période | Seuil d'échec |
|---|---|---|---|---|
| Démarrage (Startup) | `/v1/health` | 120 s | 10 s | 60 essais |
| Vivacité (Liveness) | `/v1/system/version` | 120 s | 30 s | 3 essais |
| Disponibilité (Readiness) | `/v1/system/version` | 30 s | 10 s | 3 essais |

Cloud Run utilise `/v1/system/version` pour les sondes de démarrage et de vivacité (définies dans `RAGFlow_CloudRun`) afin de détecter quand l'application est entièrement initialisée. GKE utilise `/v1/health`. Les deux variantes laissent amplement le temps aux sondes de commencer leurs vérifications.

---

## 7. Stockage d'objets {#7-object-storage}

Un bucket de documents **Cloud Storage** dédié est déclaré ici avec le suffixe `documents` et provisionné par le socle dans la région de déploiement. Le compte de service de la charge de travail se voit accorder l'accès automatiquement. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~ragflow"
```

Les buckets supplémentaires et les montages de volume GCS Fuse sont configurés au niveau du module de plateforme via `storage_buckets` et `gcs_volumes`.

---

Pour la configuration spécifique à RAGFlow et destinée à l'utilisateur (variables par groupe, sorties et exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[RAGFlow_GKE](RAGFlow_GKE.md)** et **[RAGFlow_CloudRun](RAGFlow_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [RAGFlow sur Google Cloud Run](RAGFlow_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [RAGFlow sur GKE Autopilot](RAGFlow_GKE.md) — cette configuration déployée sur GKE.
