---
title: "Nextcloud Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Nextcloud — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Nextcloud_Common.md @ 2ea88681 sha256:53b9610913eb -->

# Nextcloud Common — Configuration d'application partagée {#nextcloud-common--shared-application-configuration}

`Nextcloud_Common` est la **couche application partagée** pour Nextcloud. Elle n'est pas
déployée seule ; elle fournit plutôt la configuration spécifique à Nextcloud sur laquelle
s'appuient à la fois [Nextcloud_GKE](Nextcloud_GKE.md) et [Nextcloud_CloudRun](Nextcloud_CloudRun.md),
afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne
configurent jamais directement cette couche — elle n'a pas ses propres entrées d'UI de déploiement —, mais
comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Nextcloud, consultez les guides de plateforme
([Nextcloud_GKE](Nextcloud_GKE.md), [Nextcloud_CloudRun](Nextcloud_CloudRun.md))
et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Nextcloud_Common | Où cela apparaît |
|---|---|---|
| Identifiant administrateur | Génère le mot de passe administrateur Nextcloud et le stocke dans **Secret Manager** | Récupération via Secret Manager (voir ci-dessous) |
| Secrets de configuration post-installation | Crée des secrets fictifs pour `instanceid`, `passwordsalt` et `secret` ; le hook du conteneur écrit les valeurs réelles après `occ maintenance:install` | Injectés en tant que `NEXTCLOUD_INSTANCE_ID`, `NEXTCLOUD_PASSWORD_SALT`, `NEXTCLOUD_APP_SECRET` |
| Image de conteneur | Éingle l'image officielle Nextcloud Apache et construit une extension personnalisée via Cloud Build avec des limites PHP intégrées comme valeurs `ARG` Docker | Sortie `container_image` du déploiement de plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** comme le seul moteur pris en charge (jeu de caractères `utf8mb4`) | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job `db-init` de premier déploiement qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage objet | Déclare le sequet `nc-data` **Cloud Storage** | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement Nextcloud de base — identité admin, limites PHP, proxys de confiance, configuration de Redis et SMTP si configuré | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la configuration par défaut de la sonde de démarrage / de vivacité ciblant `/status.php` | §Observability dans les guides de plateforme |
| Authentification Redis | Lorsque `redis_auth` n'est pas vide, stocke le mot de passe Redis en tant que secret Secret Manager | Injecté en tant que `REDIS_HOST_PASSWORD` |

---

## 2. Identifiant admin et secrets de configuration dans Secret Manager {#2-admin-credential-and-config-secrets-in-secret-manager}

Le mot de passe de l'administrateur Nextcloud est généré automatiquement (alphanumérique de
24 caractères) et stocké en tant que secret Secret Manager — il n'est jamais défini en texte clair.
Récupérez-le après le déploiement :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~admin-password"
gcloud secrets versions access latest --secret=<admin-password-secret> --project "$PROJECT"
```

Trois secrets supplémentaires (`instanceid`, `passwordsalt`, `secret`) sont créés avec la
valeur fictive `"UNSET"` au moment du déploiement. Le hook de post-installation du conteneur écrit
les valeurs réelles une fois que `occ maintenance:install` est terminé au premier démarrage. Ces secrets
permettent aux démarrages de pods ultérieurs de reconstituer `config.php` à partir de Secret Manager sans
dépendre de la disponibilité de NFS :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~nextcloud"
# Look for: *-instance-id, *-password-salt, *-app-secret
```

Le mot de passe de la base de données est généré et géré par le socle ; le nom de son secret est
signalé dans les sorties de déploiement de la plateforme (`database_password_secret`). Voir
[App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Nextcloud nécessite **MySQL 8.0** ; le moteur est figé et PostgreSQL n'est pas pris en charge.
Lors du premier déploiement, un job `db-init` unique se connecte à Cloud SQL via l'Auth
Proxy et de manière idempotente :

1. crée la base de données Nextcloud avec le jeu de caractères `utf8mb4` et le
   classement (collation) `utf8mb4_unicode_ci` (si absent),
2. crée l'utilisateur de l'application avec l'authentification `mysql_native_password`,
3. accorde à l'utilisateur tous les privilèges sur la base de données,
4. vérifie la connectivité,
5. envoie le signal d'arrêt (quit) du proxy d'authentification Cloud SQL pour que le job Kubernetes se termine proprement.

Le job peut être relancé en toute sécurité. Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Paramètres principaux de l'application {#4-core-application-settings}

`Nextcloud_Common` établit l'environnement Nextcloud de base afin que l'application
démarre correctement au premier lancement :

- **Identité admin** — le nom d'utilisateur admin initial (configurable dans le groupe 23 du
  module de plateforme).
- **Limites PHP** — `php_memory_limit`, `upload_max_filesize` et `post_max_size` sont
  transmisses sous forme de valeurs `ARG` Docker à Cloud Build pour être intégrées dans l'image
  de conteneur, et sont également injectées en tant que variables d'environnement d'exécution.
- **NEXTCLOUD_UPDATE=1** — `occ upgrade` s'exécute automatiquement à chaque démarrage de conteneur.
  Défini sur `0` dans `environment_variables` lors de la gestion manuelle des mises à niveau entre versions
  majeures.
- **Adresses des visiteurs** — Apache récupère l'adresse du visiteur uniquement à partir des équilibreurs de charge de Google, de sorte que la limite de Nextcloud sur
  les mauvais mots de passe s'applique au visiteur qui en est à l'origine. Ne définissez pas `TRUSTED_PROXIES` sur des plages privées : les visiteurs pourraient alors
  inventer une adresse.
- **OVERWRITEPROTOCOL=https** — Nextcloud génère tous les liens de partage et les points de terminaison WebDAV
  en utilisant HTTPS.
- **Configuration de Redis** — lorsque `enable_redis = true`, `REDIS_HOST` et `REDIS_HOST_PORT`
  sont injectés automatiquement.
- **Configuration SMTP** — lorsque `smtp_host` n'est pas vide, `SMTP_HOST`, `SMTP_SECURE`,
  `SMTP_PORT`, `SMTP_AUTHTYPE`, `SMTP_NAME`, `MAIL_FROM_ADDRESS` et `MAIL_DOMAIN`
  sont injectés automatiquement.
- **Variables d'environnement du hook de post-installation** — les identifiants de secret Secret Manager pour les trois secrets
  de configuration (`NC_INSTANCE_ID_SECRET_ID`, `NC_PASSWORD_SALT_SECRET_ID`,
  `NC_APP_SECRET_SECRET_ID`) et l'ID de projet GCP (`GOOGLE_CLOUD_PROJECT`) sont
  injectés afin que le hook du conteneur sache où écrire après `occ maintenance:install`.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes par défaut ciblent `/status.php`, qui renvoie un code HTTP 200 avec un objet de statut
JSON dès qu'Apache démarre — indépendamment du fait que l'assistant d'installation de Nextcloud
ait été exécuté ou non. Cela en fait le point de terminaison de santé canonique de Nextcloud.

| Sonde | Type | Chemin | Délai initial | Période | Seuil d'échec |
|---|---|---|---|---|---|
| Démarrage (Startup) | HTTP | `/status.php` | 60 s | 15 s | 40 (Cloud Run) / 20 (GKE) |
| Vivacité (Liveness) | HTTP | `/status.php` | 120 s | 30 s | 3 |

Les seuils d'échec de démarrage généreux existent parce que `occ maintenance:install` s'exécute
de manière synchrone au premier démarrage avant qu'Apache ne commence à accepter les connexions, et peut prendre
plusieurs minutes sur une instance Cloud SQL froide.

---

## 6. Stockage objet {#6-object-storage}

Un sequet `nc-data` **Cloud Storage** dédié est déclaré ici et provisionné par le
socle dans la région de déploiement. Le compte de service de la charge de travail se voit accorder l'accès
automatiquement. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~nc-data"
```

---

## 7. Scripts {#7-scripts}

`Nextcloud_Common` livre quatre scripts dans son répertoire `scripts/` :

| Fichier | Objectif |
|---|---|
| `Dockerfile` | Image Nextcloud personnalisée étendant `nextcloud:<version>-apache`. Accepte `APP_VERSION`, `NEXTCLOUD_VERSION`, `PHP_MEMORY_LIMIT`, `UPLOAD_MAX_FILESIZE` et `POST_MAX_SIZE` comme valeurs `ARG` Docker intégrées au moment du build. Le tag d'image de base provient de `NEXTCLOUD_VERSION`, et non de `APP_VERSION` — le socle force l'injection de `APP_VERSION = application_version` (souvent `"latest"`, et `nextcloud:latest-apache` n'existe pas), de sorte que le Dockerfile dérive son propre argument `NEXTCLOUD_VERSION` (`"latest"` mappé à `"35.0.4"`) pour le tag `FROM`. |
| `entrypoint.sh` | Wrapper de point d'entrée (entrypoint) : définit `NEXTCLOUD_DATA_DIR` sur `nextcloud-data` sous le montage NFS (`NFS_MOUNT_PATH`, transmis depuis le `nfs_mount_path` du wrapper, par défaut `/mnt/nfs`) pour les données de fichiers utilisateur, et résout `OVERWRITEHOST`/`OVERWRITECLIURL` à partir de l'URL du service au moment de l'exécution. Avec `NC_CRON_JOB=1` (le job `nextcloud-cron`), il exécute `cron.php` de Nextcloud une seule fois et se quitte au lieu de démarrer Apache. `config.php` n'est pas lié par lien symbolique ni stocké sur NFS — il est reconstitué localement à partir des secrets Secret Manager à chaque démarrage (voir la ligne « Secrets de configuration post-installation » dans la §1). |
| `db-init.sh` | Script de configuration MySQL idempotent — crée la base de données avec `utf8mb4`, crée l'utilisateur avec `mysql_native_password`, accorde les privilèges et vérifie la connectivité. |
| `zz-rad.config.php` | Lu par Nextcloud à chaque requête : conserve les paramètres modifiés par l'administrateur sur le disque partagé (`nextcloud-data/.rad-settings.json`) et affiche la page de maintenance pour les conteneurs d'une autre version. |
| `link-apps.sh` | Conserve les applications de l'App Store sur le disque partagé (`nextcloud-custom_apps`). |
| `post-install-config-secrets.sh` | Hook de post-installation : lit `instanceid`, `passwordsalt` et `secret` à partir de `config.php` de Nextcloud après `occ maintenance:install` et les écrit dans Secret Manager. |

---

Pour la configuration spécifique à Nextcloud et destinée à l'utilisateur (variables par groupe, sorties,
et comment explorer chaque service depuis la console et la CLI), consultez les guides de plateforme :
**[Nextcloud_GKE](Nextcloud_GKE.md)** et **[Nextcloud_CloudRun](Nextcloud_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Nextcloud sur Google Cloud Run](Nextcloud_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Nextcloud sur GKE Autopilot](Nextcloud_GKE.md) — cette configuration déployée sur GKE.
