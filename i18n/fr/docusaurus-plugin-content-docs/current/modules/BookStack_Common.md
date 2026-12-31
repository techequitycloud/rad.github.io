---
title: "BookStack Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module BookStack — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/BookStack_Common.md @ 2ea88681 sha256:063fe2879e77 -->

# BookStack Common — Configuration partagée de l'application {#bookstack-common--shared-application-configuration}

`BookStack_Common` est la **couche application partagée** pour BookStack. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à BookStack sur laquelle s'appuient à la fois [BookStack_GKE](BookStack_GKE.md) et [BookStack_CloudRun](BookStack_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède pas ses propres entrées d'UI de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement BookStack, consultez les guides de plateforme ([BookStack_GKE](BookStack_GKE.md), [BookStack_CloudRun](BookStack_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par BookStack_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère la clé Laravel `APP_KEY` (`base64:<44-char base64>`) et la stocke dans **Secret Manager** | Injecté automatiquement en tant que variable d'environnement secrète `APP_KEY` |
| Image de conteneur | Fige l'image préconstruite **`linuxserver/bookstack`** (pas de build personnalisé) | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fige **Cloud SQL for MySQL 8.0** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket **Cloud Storage** `bookstack-uploads` | Sortie `storage_buckets` |
| Fichiers persistants | Déclare le point de montage **NFS** sur `/config/www` pour les images et pièces jointes importées | §Storage dans les guides de plateforme |
| Paramètres principaux | Définit `DB_CONNECTION = mysql`, `DB_PORT = 3306`, `APP_URL` et les noms des variables d'environnement de base de données natives de Laravel | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de démarrage (TCP) / de vivacité (HTTP `/status`) par défaut | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini en clair et ne doit jamais être modifié après le premier déploiement :

- **`APP_KEY`** — la clé d'application Laravel, au format `base64:<44-char base64>` (32 octets aléatoires, encodés en base64). Générée par `random_password` dans `BookStack_Common`, stockée en tant que secret `secret-<resource_prefix>-bookstack-app-key`, et injectée sous forme de variable d'environnement secrète `APP_KEY`. BookStack l'utilise pour chiffrer toutes les données d'application stockées de manière chiffrée (secrets d'authentification à deux facteurs et certains paramètres). La faire pivoter après le premier démarrage rend ces valeurs chiffrées définitivement indéchiffrables — elle est effectivement immuable pendant toute la durée de vie du déploiement.

Récupérez le secret après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~app-key"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`) et il est injecté en tant que `DB_PASSWORD`. Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

BookStack nécessite **MySQL 8.0** (`database_type = "MYSQL_8_0"`) ; le moteur est figé et PostgreSQL ou d'autres moteurs ne sont pas pris en charge. Lors du premier déploiement, un job unique (`db-init`) s'exécute à l'aide de `mysql:8.0-debian` et effectue de manière idempotente les actions suivantes :

1. Détecte le socket Unix Cloud SQL Auth Proxy ou l'endpoint TCP et sélectionne le bon format de connexion pour le client `mysql`,
2. Attend que MySQL soit accessible,
3. Crée (ou met à jour) l'utilisateur de l'application avec le mot de passe généré,
4. Crée la base de données de l'application,
5. Accorde tous les privilèges sur la base de données à l'utilisateur de l'application,
6. Vérifie que l'utilisateur de l'application peut se connecter,
7. Envoie un signal au sidecar Cloud SQL Auth Proxy pour s'arrêter proprement (`POST /quitquitquit`).

Le job peut être relancé en toute sécurité (`max_retries = 3`). Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

**Remarque :** `db-init` provisionne uniquement la base de données, l'utilisateur et les privilèges — le schéma lui-même est créé par la `php artisan migrate --force` automatique de l'image lors du **premier démarrage du conteneur** (et réappliqué lors des démarrages ultérieurs pour les mises à niveau). Il n'y a pas de job de migration séparé.

---

## 4. Image de conteneur {#4-container-image}

BookStack est déployé à partir de l'image préconstruite officielle de **LinuxServer.io**, `linuxserver/bookstack:<version>` — il n'y a **pas de Cloud Build personnalisé**. Les modules Application transmettent `container_image_source = "prebuilt"` (et `container_build_config.enabled = false`), de sorte que la plateforme met en miroir l'image dans Artifact Registry (`enable_image_mirroring = true`) et la déploie directement.

Puisque BookStack est une application Laravel, elle lit les variables d'environnement de base de données **natives de Laravel** plutôt que les variables génériques `DB_USER`/`DB_PASS` de l'image. Les modules Application font correspondre les valeurs de base de données injectées par la plateforme aux noms Laravel via `db_*_env_var_name` :

- `db_user_env_var_name = "DB_USERNAME"`,
- `db_password_env_var_name = "DB_PASSWORD"`,
- `db_name_env_var_name = "DB_DATABASE"`.

`BookStack_Common` définit en outre les valeurs statiques `DB_CONNECTION = "mysql"` et `DB_PORT = "3306"`. `DB_HOST` varie selon la plateforme :

- **Cloud Run** se connecte via l'**IP privée** Cloud SQL (`enable_cloudsql_volume = false`), de sorte que `DB_HOST` est l'IP privée de l'instance ; MySQL sur TCP via IP privée ne nécessite pas de SSL.
- **GKE** se connecte via le **sidecar Cloud SQL Auth Proxy** (`enable_cloudsql_volume = true`), de sorte que le câblage GKE remplace `DB_HOST = "127.0.0.1"`.

L'image LinuxServer exécute `php artisan migrate --force` au démarrage (voir la section 3), aucun point d'entrée personnalisé n'est donc nécessaire pour créer le schéma.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`BookStack_Common` établit l'environnement de base de BookStack afin que l'application démarre correctement lors du premier lancement :

- **Connexion à la base de données** — `DB_CONNECTION = "mysql"`, `DB_PORT = "3306"` ; les variables d'environnement natives de Laravel `DB_USERNAME` / `DB_PASSWORD` / `DB_DATABASE` et `DB_HOST` sont injectées par le socle (voir la section 4).
- **URL de l'application** — `APP_URL` est l'URL du service public afin que les liens, les ressources et les redirections de connexion pointent vers la vraie adresse : l'URL `run.app` prévue sur Cloud Run, et sur GKE le paramètre fictif `$(GKE_SERVICE_URL)`, que le socle résout vers l'adresse de l'équilibreur de charge au moment du déploiement (jamais le nom DNS interne au cluster).
- **Redis (facultatif)** — lorsque Redis est activé via les paramètres de déploiement de la plateforme, `REDIS_HOST` et `REDIS_PORT` sont injectés afin que BookStack puisse utiliser Redis pour le cache et les sessions ; sinon, BookStack utilise ses drivers locaux.
- **Administrateur du premier lancement** — l'administrateur est `admin@admin.com`. Chaque déploiement remplace le mot de passe connu publiquement `password` par un mot de passe généré, conservé dans le secret nommé par la sortie `admin_password_secret`. Un mot de passe que vous avez choisi vous-même n'est jamais modifié.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut s'appuient sur la surface de santé publique de BookStack :

- **Démarrage (Startup)** — un test TCP sur le port `80`, qui réussit dès que le serveur web PHP lie son port.
- **Vivacité (Liveness)** — une requête HTTP `GET /status`, l'**endpoint de santé JSON non authentifié** de BookStack qui rapporte l'état de l'application, de la base de données, du cache et des sessions. Une large fenêtre pour le premier démarrage (délai initial de 300 secondes) prend en compte le job `php artisan migrate --force` automatique qui s'exécute lors du premier démarrage du conteneur.

> Sur la variante GKE, la valeur par défaut fournie pour `liveness_probe` pointe déjà vers `/status` — aucune modification n'est nécessaire pour un signalement précis de la santé de BookStack.

---

## 7. Stockage objet & fichiers persistants {#7-object-storage--persistent-files}

Deux surfaces de stockage sont déclarées ici et provisionnées par le socle :

- **Cloud Storage** — un bucket `bookstack-uploads` dédié (dans la région de déploiement, `force_destroy = true`) ; l'accès est accordé au compte de service de la charge de travail.
- **NFS** — activé par défaut (`enable_nfs = true`) et monté sur `/config/www`, où BookStack stocke les images, pièces jointes et fichiers importés afin qu'ils persistent entre les redémarrages, les redéploiements et les événements de mise à l'échelle.

Listez le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à BookStack et orientée utilisateur (variables par groupe, sorties et méthodes pour explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[BookStack_GKE](BookStack_GKE.md)** et **[BookStack_CloudRun](BookStack_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [BookStack sur Google Cloud Run](BookStack_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [BookStack sur GKE Autopilot](BookStack_GKE.md) — cette configuration déployée sur GKE.
