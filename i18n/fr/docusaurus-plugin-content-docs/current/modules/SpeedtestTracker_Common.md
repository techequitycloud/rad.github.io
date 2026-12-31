---
title: "Speedtest Tracker Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Speedtest Tracker — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/SpeedtestTracker_Common.md @ 2ea88681 sha256:170e064c94c6 -->

# Speedtest Tracker Common — Configuration partagée de l'application {#speedtest-tracker-common--shared-application-configuration}

`SpeedtestTracker_Common` est la **couche application partagée** pour Speedtest Tracker.
Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique
à Speedtest Tracker sur laquelle s'appuient [SpeedtestTracker_GKE](SpeedtestTracker_GKE.md)
et [SpeedtestTracker_CloudRun](SpeedtestTracker_CloudRun.md), afin que les deux
variantes de plateforme se comportent de manière identique là où c'est important.
Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne
comporte aucune saisie d'UI de déploiement qui lui soit propre —, mais comprendre
ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans
la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Speedtest Tracker,
consultez les guides de plateforme ([SpeedtestTracker_GKE](SpeedtestTracker_GKE.md),
[SpeedtestTracker_CloudRun](SpeedtestTracker_CloudRun.md)) et les guides du socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par SpeedtestTracker_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère le `APP_KEY` Laravel (`base64:<44-char base64>`) et le stocke dans **Secret Manager** | Injecté automatiquement en tant que variable d'environnement secrète `APP_KEY` |
| Image de conteneur | Fige l'image préconstruite **`linuxserver/speedtest-tracker`** (pas de build personnalisé) | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fige **Cloud SQL for MySQL 8.0** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Planning des speed tests | Définit `SPEEDTEST_SCHEDULE` et `PRUNE_RESULTS_OLDER_THAN` — le planificateur Laravel intégré au processus qui déclenche des tests de vitesse automatisés | Comportement de l'application dans les guides de plateforme |
| Paramètres principaux | Définit `DB_CONNECTION = mysql`, `DB_PORT = 3306`, `APP_URL`, et les noms des variables d'environnement de base de données natives Laravel | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de démarrage (TCP) / de vivacité (HTTP `/api/healthcheck`) par défaut | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini
en texte clair et ne doit jamais être modifié après le premier déploiement :

- **`APP_KEY`** — la clé d'application Laravel, au format `base64:<44-char base64>`
  (32 octets aléatoires, encodés en base64). Générée par `random_password` dans
  `SpeedtestTracker_Common`, stockée sous forme de secret
  `secret-<resource_prefix>-speedtesttracker-app-key`, et injectée en tant que variable d'environnement
  secrète `APP_KEY`. Speedtest Tracker l'utilise pour chiffrer les données d'application stockées de manière chiffrée.
  La faire pivoter après le premier démarrage rend ces valeurs chiffrées définitivement
  indéchiffrables — elle est effectivement immuable pour toute la durée de vie du déploiement.

Récupérez le secret après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~app-key"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son
nom de secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`)
et il est injecté en tant que `DB_PASSWORD`. Voir [App_Common](App_Common.md) pour le secret partagé
et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Speedtest Tracker requiert **MySQL 8.0** (`database_type = "MYSQL_8_0"`) dans ce
module ; le moteur est figé et PostgreSQL n'est pas pris en charge (la valeur par défaut
SQLite de l'image amont n'est jamais atteinte, puisque ce module connecte toujours MySQL).
Lors du premier déploiement, un job unique (`db-init`) s'exécute à l'aide de `mysql:8.0-debian` et,
de manière idempotente :

1. Détecte le socket Unix Cloud SQL Auth Proxy ou l'endpoint TCP et sélectionne la
   bonne forme de connexion pour le client `mysql`,
2. Attend que MySQL soit joignable,
3. Crée (ou met à jour) l'utilisateur de l'application avec le mot de passe généré,
4. Crée la base de données de l'application,
5. Accorde tous les privilèges sur la base de données à l'utilisateur de l'application,
6. Vérifie que l'utilisateur de l'application peut se connecter,
7. Signalise au sidecar Cloud SQL Auth Proxy de s'arrêter proprement
   (`POST /quitquitquit`).

Le job peut être relancé en toute sécurité (`max_retries = 3`). Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs figurent dans les sorties de déploiement de la plateforme.

**Remarque :** `db-init` ne provisionne que la base de données, l'utilisateur et les privilèges — le schéma
lui-même est créé par la `php artisan migrate --force` automatique de l'image lors du
**premier démarrage du conteneur** (et réappliqué lors des démarrages ultérieurs pour les mises à niveau). Il n'y a pas
de job de migration séparé.

---

## 4. Image de conteneur {#4-container-image}

Speedtest Tracker est déployé à partir de l'image préconstruite officielle **LinuxServer.io**,
`linuxserver/speedtest-tracker:<version>` — il n'y a **pas de Cloud Build personnalisé**. Les
modules d'application transmettent `container_image_source = "prebuilt"` (et
`container_build_config.enabled = false`), de sorte que la plateforme met l'image en miroir dans
Artifact Registry (`enable_image_mirroring = true`) et la déploie directement.

**Solution de repli :** l'image LinuxServer utilise s6-overlay comme PID 1. S'il s'avère un jour
qu'elle est incompatible avec un runtime spécifique (une classe de risque documentée pour les images s6-overlay
dans ce dépôt — confirmée sur Prowlarr sous le bac à sable gVisor de Cloud Run, bien que non
universelle ; BookStack, également de LinuxServer, fonctionne bien sur Cloud Run), remplacez
`container_image` par `ghcr.io/alexjustesen/speedtest-tracker:<tag>` — l'image
basée sur Alpine sans s6-overlay.

Puisque Speedtest Tracker est une application Laravel, elle lit les variables d'environnement
de base de données **natives de Laravel** plutôt que les variables génériques `DB_USER`/`DB_PASS` de l'image. Les
modules d'application font correspondre les valeurs de base de données injectées par la plateforme aux noms Laravel via
`db_*_env_var_name` :

- `db_user_env_var_name = "DB_USERNAME"`,
- `db_password_env_var_name = "DB_PASSWORD"`,
- `db_name_env_var_name = "DB_DATABASE"`.

`SpeedtestTracker_Common` définit en outre les éléments statiques `DB_CONNECTION = "mysql"` et
`DB_PORT = "3306"`. `DB_HOST` diffère selon la plateforme :

- **Cloud Run** se connecte via l'**IP privée** Cloud SQL (`enable_cloudsql_volume = false`),
  de sorte que `DB_HOST` est l'IP privée de l'instance ; MySQL sur TCP en IP privée ne nécessite pas de SSL.
- **GKE** se connecte via le **sidecar Cloud SQL Auth Proxy**
  (`enable_cloudsql_volume = true`), de sorte que le câblage GKE remplace `DB_HOST = "127.0.0.1"`.

L'image LinuxServer exécute `php artisan migrate --force` au démarrage (voir §3), aucun point d'entrée personnalisé
n'est donc nécessaire pour créer le schéma.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`SpeedtestTracker_Common` établit l'environnement de base de Speedtest Tracker afin
que l'application démarre correctement au premier lancement :

- **Connexion à la base de données** — `DB_CONNECTION = "mysql"`, `DB_PORT = "3306"` ; les
  variables natives Laravel `DB_USERNAME` / `DB_PASSWORD` / `DB_DATABASE` et `DB_HOST` sont
  injectées par le socle (voir §4).
- **URL de l'application** — `APP_URL` est l'URL du service public afin que les liens dans
  les notifications et les redirections pointent vers la vraie adresse : l'URL
  prévue `run.app` sur Cloud Run, et sur GKE le paramètre fictif `$(GKE_SERVICE_URL)`, que le
  socle résout vers l'adresse de l'équilibreur de charge au moment du déploiement.
- **Planning des speed tests** — `SPEEDTEST_SCHEDULE` (par défaut `"0 * * * *"`, horaire)
  pilote le planificateur Laravel intégré de Speedtest Tracker, qui déclenche un test de vitesse
  automatisé indépendamment de toute requête HTTP entrante. C'est pourquoi la variante
  Cloud Run définit par défaut `cpu_always_allocated = true` et `min_instance_count = 1` — la
  même classe de besoin que n8n/Kestra dans ce catalogue.
- **Purge des résultats** — `PRUNE_RESULTS_OLDER_THAN` (par défaut `"0"`, désactivé)
  supprime automatiquement les résultats des tests de vitesse plus anciens que le nombre de jours configuré.
- **Redis (facultatif)** — lorsque Redis est activé via les paramètres de déploiement de la plateforme,
  `REDIS_HOST` et `REDIS_PORT` sont injectés ; sinon, Speedtest Tracker utilise son
  pilote de cache local de type fichier/synchronisation, ce qui convient parfaitement pour un déploiement à instance unique.
- **Premier administrateur** — Speedtest Tracker crée un administrateur, `admin@example.com`. Le
  déploiement remplace son mot de passe publiquement connu `password` par un mot de passe généré, conservé dans le
  secret nommé par la sortie `admin_password_secret`. Un mot de passe que vous avez choisi vous-même n'est jamais
  modifié.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut s'appuient sur la surface de santé publique de Speedtest Tracker :

- **Démarrage (Startup)** — un contrôle TCP sur le port `80`, qui réussit dès que le serveur web PHP
  lie son port.
- **Vivacité (Liveness)** — une requête HTTP `GET /api/healthcheck`, l'**endpoint de santé JSON non authentifié**
  de Speedtest Tracker (renvoie 200 avec un message JSON). Une fenêtre de premier démarrage généreuse
  (délai initial de 300 secondes) s'adapte à la `php artisan migrate --force` automatique
  qui s'exécute au premier démarrage du conteneur.

> Sur la variante GKE, la valeur par défaut fournie pour `liveness_probe` pointe déjà vers
> `/api/healthcheck` — aucun remplacement nécessaire pour une signalisation de santé précise.

---

## 7. Stockage d'objets {#7-object-storage}

Speedtest Tracker stocke tous les résultats et la configuration dans Cloud SQL (MySQL) et n'a
pas de flux de travail de téléversement de fichiers utilisateur analogue aux pièces jointes de BookStack,
de sorte qu'**aucun bucket GCS n'est provisionné par défaut** (la sortie `storage_buckets` est une liste vide). Si
vous avez besoin de persister `/config` (par exemple, des certificats SSL personnalisés) entre les redémarrages, activez NFS
via les variables de stockage du groupe 11/13 de la plateforme.

---

Pour la configuration spécifique à Speedtest Tracker et destinée à l'utilisateur (variables par groupe,
sorties et comment explorer chaque service depuis la Console et la CLI), consultez les guides de
plateforme : **[SpeedtestTracker_GKE](SpeedtestTracker_GKE.md)** et
**[SpeedtestTracker_CloudRun](SpeedtestTracker_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Speedtest Tracker sur Google Cloud Run](SpeedtestTracker_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Speedtest Tracker sur GKE Autopilot](SpeedtestTracker_GKE.md) — cette configuration déployée sur GKE.
