---
title: "Castopod Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Castopod — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Castopod_Common.md @ 3ab7d334 sha256:ce4f53c339ff -->

# Castopod Common — Configuration d'application partagée {#castopod-common--shared-application-configuration}

`Castopod_Common` est la **couche application partagée** pour Castopod. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Castopod sur laquelle reposent [Castopod_GKE](Castopod_GKE.md) et [Castopod_CloudRun](Castopod_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Castopod, consultez les guides de plateforme ([Castopod_GKE](Castopod_GKE.md), [Castopod_CloudRun](Castopod_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Castopod_Common | Où cela apparaît |
|---|---|---|
| Secret cryptographique | Génère `CP_ANALYTICS_SALT` (32 caractères) et le stocke dans **Secret Manager** | Injecté automatiquement en tant que variable d'environnement secrète de conteneur ; récupérable via Secret Manager (voir ci-dessous) |
| Premier administrateur | Génère le mot de passe du premier administrateur (`admin_email`), le stocke dans **Secret Manager** et crée le compte avant qu'un nouveau site ne soit accessible | Sortie `admin_password_secret` |
| Image de conteneur | Build personnalisé léger **FROM `castopod/castopod`** qui greffe un point d'entrée (entrypoint) de wrapper de plateforme ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** (`database_type = "MYSQL_8_0"`) comme moteur | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket **Cloud Storage** `media` pour les médias de podcast | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement de base de Castopod : gestionnaire de cache, port/préfixe de base de données, URL de base | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la sonde de démarrage TCP par défaut et la sonde de vivacité HTTP `/` | §Observability dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais définis en texte clair :

- **`CP_ANALYTICS_SALT`** — une chaîne aléatoire de 32 caractères utilisée pour anonymiser les analyses de podcasts intégrées de Castopod (les adresses IP et identifiants des auditeurs sont hachés avec ce sel). Il doit rester constant entre les redémarrages et les réplicas pour que les identifiants hachés correspondent au fil du temps — c'est pourquoi il est généré une seule fois et stocké dans Secret Manager plutôt que créé à la volée. Le faire pivoter ne corrompt pas les lignes existantes, mais rompt la continuité de la déduplication des analyses pour les auditeurs enregistrés précédemment. **Ne le modifiez jamais après le premier déploiement.**
- **Le mot de passe du premier administrateur** — consultable uniquement tant que le site n'a pas d'administrateur. Un mot de passe modifié ultérieurement dans Castopod n'est pas réécrit, et modifier le secret ne modifie pas Castopod.

Les secrets sont nommés `secret-<resource-prefix>-<application_name>-analytics-salt` et `…-admin-password`. Récupérez-les après le déploiement :

```bash
# List the secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~castopod"

# Read the secret value:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Castopod nécessite **MySQL** ; le moteur est fixé à `MYSQL_8_0` et PostgreSQL ou d'autres moteurs ne sont pas pris en charge. Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant `mysql:8.0-debian` et de manière idempotente :

1. Résout la connexion Cloud SQL — il privilégie la socket Unix Cloud SQL Auth Proxy sous `/cloudsql` lorsqu'elle est montée, sinon il bascule sur une connexion TCP en IP privée (`DB_IP`),
2. Attend que le port MySQL 3306 soit accessible (chemin TCP),
3. Crée (ou met à jour) l'utilisateur de l'application avec le mot de passe généré (`CREATE USER IF NOT EXISTS … ALTER USER …`),
4. Crée la base de données de l'application (`CREATE DATABASE IF NOT EXISTS`),
5. Octroie tous les privilèges sur cette base de données à l'utilisateur de l'application,
6. Vérifie que l'utilisateur de l'application peut réellement se connecter — cela réchauffe également le cache d'authentification côté serveur `caching_sha2_password` afin que les connexions PHP ultérieures utilisent le chemin d'authentification rapide,
7. Signalise au sidecar Cloud SQL Auth Proxy de s'arrêter proprement (via l'point de terminaison (endpoint) d'administration `quitquitquit`).

Le job est marqué `execute_on_apply = true` et peut être réexécuté sans risque. **Il n'y a pas de job de migration séparé — mais c'est parce que le point d'entrée du wrapper de plateforme exécute explicitement la migration, et non parce que l'image de base le fait automatiquement.** L'image `castopod/castopod` (construite sur `serversideup/php`) n'a pas de mécanisme de migration CodeIgniter propre — son seul comportement de migration automatique intégré est spécifique à Laravel (`php artisan migrate`, contrôlé par `AUTORUN_ENABLED`, qui vaut par défaut `false`), et elle ne saurait pas comment exécuter `spark migrate` de CI4 même si elle était activée. À la place, `Castopod_Common/scripts/entrypoint.sh` (voir §4) exécute explicitement `php spark migrate
--all` — de manière idempotente, sans risque à chaque démarrage — une fois que `.env` / la connectivité à la base de données est établie, de sorte que le schéma (`cp_settings`, `cp_users`, etc.) est créé au premier démarrage après que `db-init` a provisionné la base de données et l'utilisateur. Une régression qui supprime cet appel explicite (par exemple en supposant que l'image migre d'elle-même) se manifeste par une erreur 500 sur chaque requête avec `Table '...' doesn't exist`, même si `db-init` a réussi — vérifiez d'abord `entrypoint.sh`, et non l'image de base, lors du débogage de ce symptôme.

Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée (entrypoint) {#4-container-image-and-entrypoint}

L'image personnalisée est un **build léger FROM `castopod/castopod:<version>`** (la valeur par défaut de la campagne `latest` est épinglée à la version stable actuelle, `1.15.5`, pour des builds reproductibles). Le tag de base est transmis via l'argument de build (ARG) spécifique à l'application `CASTOPOD_VERSION` — et **non** l'argument générique `APP_VERSION`, que le socle écraserait autrement par `latest`, remportant la fusion `build_args`. L'image greffe un petit point d'entrée (entrypoint) de wrapper de plateforme (`entrypoint.sh`) qui écrit la configuration de base de données CI4, exécute explicitement le `spark migrate --all` de CodeIgniter (voir §3 — l'image amont ne le fait pas d'elle-même), puis délègue uniquement au point d'entrée FrankenPHP/Caddy amont, qui sert le trafic HTTP sur `:8080` :

- **Matérialise la configuration de base de données native CI4 dans le fichier `.env` de Castopod.** Castopod utilise CodeIgniter 4 et lit sa connexion par défaut à partir des clés natives du framework, **notées par des points** `database.default.hostname|database|username|password|port|
  DBDriver|DBPrefix`. Les noms de variables d'environnement Cloud Run/GKE ne pouvant pas contenir de points, la plateforme ne peut pas les injecter en tant que variables d'environnement de conteneur — le point d'entrée les écrit par conséquent dans `.env` (chargé par CI4 au démarrage) à partir des valeurs `DB_HOST`/`DB_IP`/`DB_NAME`/`DB_USER`/`DB_PASSWORD` injectées par le socle. Sans cela, Castopod se connecte à `localhost` et chaque route utilisant la base de données (y compris `/`) renvoie une erreur 500.
- **Résout un hôte de base de données TCP.** Le pilote `mysqli` de CI4 nécessite un véritable hôte TCP, et non un répertoire de sockets Cloud SQL. Si `DB_HOST` est un chemin de socket (commençant par `/`), le point d'entrée utilise `DB_IP` (TCP en IP privée, aucun SSL requis pour MySQL) ; sur GKE, `DB_HOST` est déjà `127.0.0.1` (le sidecar Auth Proxy) et est utilisé directement.
- **Dérive `CP_BASEURL`.** Castopod nécessite son URL de base publique. Lorsqu'elle n'est pas explicitement définie, le point d'entrée la dérive à partir de `GKE_SERVICE_URL` ou `CLOUDRUN_SERVICE_URL` injecté par le socle et l'écrit en tant que `app.baseURL` dans `.env`.
- **Exécute explicitement les migrations CodeIgniter** (`php spark migrate --all`) une fois que `.env` / la connectivité à la base de données est en place — voir la section §3 pour savoir pourquoi cela doit être explicite plutôt que supposé automatique.
- **Crée le premier administrateur et ferme les pages d'installation.** Sur un site sans administrateur, le point d'entrée crée `admin_email` avec le mot de passe généré avant le démarrage du serveur web. À chaque démarrage, il supprime les routes de l'assistant d'installation. Si l'une de ces étapes échoue, le conteneur s'arrête et redémarre ; il n'ouvre pas le site.
- **Découvre et délègue au point d'entrée amont**, en exécutant (exec) le serveur FrankenPHP/Caddy (`frankenphp run --config /etc/frankenphp/Caddyfile`).

L'image pré-crée également `/var/www/html/public/media` (la racine de l'application est `/var/www/html`, et non le répertoire quasi vide `/var/www/castopod` de l'image), et le point d'entrée réinitialise l'arborescence des médias à cet endroit au démarrage, car un volume fraîchement attaché est monté vide.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Castopod_Common` établit l'environnement Castopod de base afin que l'application
démarre correctement lors du premier lancement :

- **Cache handler** — `CP_CACHE_HANDLER = "file"` par défaut (cache système de fichiers). Redis
  peut être activé via les paramètres de déploiement de la plateforme, ce qui injecte `REDIS_HOST` /
  `REDIS_PORT`.
- **Database wiring** — `CP_DATABASE_PORT = "3306"` et `CP_DATABASE_PREFIX = "cp_"`
  (préfixe de table Castopod). Les clés `database.default.*` sont écrites dans `.env` par le
  point d'entrée comme décrit ci-dessus.
- **Base URL** — `CP_BASEURL` est défini à partir de l'URL de service prédite lorsqu'elle est disponible et
  corrigé à l'exécution par le point d'entrée.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Castopod sert une page d'accueil non authentifiée sur `/` qui renvoie HTTP 200 une fois que l'application
a démarré et s'est connectée à MySQL, de sorte que les sondes la ciblent directement :

- **Startup probe** — **TCP** sur le port du conteneur avec un délai initial de 30 secondes et
  une fenêtre de 20 réessais, donnant amplement le temps aux migrations CodeIgniter du premier démarrage de se terminer.
- **Liveness probe** — **HTTP `GET /`** avec un délai initial de 300 secondes (5 minutes) et
  une période de 60 secondes, correspondant à la page d'accueil de Castopod renvoyant 200 après le démarrage.

---

## 7. Object storage and media persistence {#7-object-storage-and-media-persistence}

Un bucket **Cloud Storage** dédié (suffixe `media`) est déclaré ici et provisionné
par le socle, qui accorde également l'accès au compte de service de la charge de travail. Castopod
stocke les fichiers audio des épisodes de podcast, les illustrations de pochette et autres fichiers importés sous
`/var/www/html/public/media` ; les deux variantes de plateforme activent en outre un système de fichiers
partagé (**Cloud Filestore / NFS**, `enable_nfs = true` par défaut, monté sur ce chemin) afin que ces importations
survivent aux redémarrages des conteneurs et soient partagées entre les réplicas. Listez le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~media"
```

---

Pour la configuration spécifique à Castopod et destinée à l'utilisateur (variables par groupe, sorties et
comment explorer chaque service depuis la Console et la CLI), consultez les guides de la plateforme :
**[Castopod_GKE](Castopod_GKE.md)** et **[Castopod_CloudRun](Castopod_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Castopod on Google Cloud Run](Castopod_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Castopod on GKE Autopilot](Castopod_GKE.md) — cette configuration déployée sur GKE.
