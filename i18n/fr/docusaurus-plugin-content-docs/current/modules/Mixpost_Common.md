---
title: "Mixpost Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Mixpost — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Mixpost_Common.md @ 2ea88681 sha256:30f244164251 -->

# Mixpost Common — Configuration d'application partagée {#mixpost-common--shared-application-configuration}

`Mixpost_Common` est la **couche application partagée** pour Mixpost. Elle n'est pas déployée seule ; à la place, elle fournit la configuration spécifique à Mixpost sur laquelle s'appuient à la fois [Mixpost_GKE](Mixpost_GKE.md) et [Mixpost_CloudRun](Mixpost_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela importe. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface utilisateur de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut visibles dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Mixpost, consultez les guides de plateforme ([Mixpost_GKE](Mixpost_GKE.md), [Mixpost_CloudRun](Mixpost_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Mixpost_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère le `APP_KEY` Laravel (32 octets aléatoires, stockés en tant que `base64:<value>`) et le stocke dans **Secret Manager** | Injecté automatiquement en tant que variable d'environnement secrète `APP_KEY` ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Déploie l'image officielle `inovector/mixpost:<version>` **directement** — `image_source = "prebuilt"`, aucun build personnalisé, `enable_image_mirroring = true` la met en miroir dans Artifact Registry | Sortie `container_image` du déploiement de plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** (`database_type = "MYSQL_8_0"`) comme unique moteur pris en charge | § Base de données dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données (`utf8mb4`), l'utilisateur et les privilèges — aucun job de migration séparé, l'image effectuant elle-même ses migrations au démarrage | Sortie `initialization_jobs` |
| Stockage objet | Déclare un bucket **Cloud Storage** avec le suffixe `storage` | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement Laravel/Mixpost de base : nom/env/débogage de l'app, `DB_CONNECTION=mysql`, `TRUSTED_PROXIES`, expéditeur d'e-mails sortants | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit les valeurs par défaut des sondes de démarrage/vivacité (toutes deux HTTP sur `/`) ; surchargées par plateforme dans le fichier de variante `main.tf`/`variables.tf` | § Comportement des sondes de santé ci-dessous et guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini en texte clair et ne doit jamais être permuté (rotation) après le premier déploiement :

- **`APP_KEY`** (`secret-<resource_prefix>-<application_name>-app-key`) — 32 octets aléatoires (`random_password`, `special = false`) écrits dans Secret Manager sous la forme `base64:<base64-encoded-value>`, ce qui correspond au format natif `APP_KEY` de Laravel. Les applications Laravel ont besoin de cette clé pour chiffrer/déchiffrer les données de session, les cookies et tous les champs de base de données chiffrés. La permuter après le premier démarrage invalide toutes les données de session/cookie chiffrées existantes ainsi que toutes les colonnes chiffrées — il n'existe aucun moyen de rechiffrer.

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

Récupérez le secret après le déploiement :

```bash
# List secrets for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~mixpost-app-key"

# Read the secret version (Laravel's native base64: format):
gcloud secrets versions access latest --secret=<app-key-secret-name> --project "$PROJECT"
```

`Mixpost_Common` exécute également un sous-module `cleanup_orphaned_secrets` en amont de la création du secret, et retarde la version du secret `APP_KEY` par une `time_sleep` de 30 secondes afin que les ressources dépendantes (jobs d'initialisation, configuration du conteneur) ne devancent pas la propagation du secret dans Secret Manager.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Mixpost nécessite **MySQL 8.0** ; le moteur est figé (`database_type = "MYSQL_8_0"`, `DB_CONNECTION = "mysql"`) et les autres moteurs ne sont pas pris en charge. Lors du premier déploiement, un job unique (`db-init`, image `mysql:8.0-debian`) exécute `scripts/db-init.sh` et effectue de manière idempotente les actions suivantes :

1. Résout l'hôte cible — privilégie `DB_HOST` (l'adresse de boucle locale Cloud SQL Auth Proxy sur GKE) et se replie sur `DB_IP` (IP privée directe) — et détecte s'il s'agit d'un chemin de socket Unix (`-S`, Cloud Run) ou d'un hôte TCP (`-h ... --get-server-public-key`, GKE via le sidecar Auth Proxy ; l'indicateur de clé publique est requis car le plugin d'authentification `caching_sha2_password` de MySQL 8 refuse d'envoyer un mot de passe sur ce qui ressemble à une connexion non chiffrée),
2. Attend que MySQL devienne joignable (jusqu'à 30 tentatives, espacées de 2 s), en utilisant les identifiants root si `ROOT_PASSWORD` est défini, ou les propres identifiants de l'utilisateur de l'application dans le cas contraire,
3. Crée la base de données de l'application avec `utf8mb4` / `utf8mb4_0900_ai_ci` (interclassement par défaut de MySQL 8.0),
4. Supprime et recrée l'utilisateur de l'application (`DROP USER IF EXISTS` puis `CREATE USER ... IDENTIFIED BY`, en s'appuyant sur le plugin d'authentification par défaut du serveur plutôt qu'en épinglant `mysql_native_password`, que MySQL 8.4 a supprimé),
5. Accorde tous les privilèges sur la base de données ainsi que `CREATE, ALTER, DROP, INDEX,
   REFERENCES`,
6. Vérifie que l'utilisateur de l'application peut se connecter et affiche les informations de jeu de caractères, d'interclassement et de version de la base de données,
7. Sur le chemin TCP (GKE) uniquement, envoie un POST d'arrêt `quitquitquit` au sidecar Cloud SQL Auth Proxy sur `127.0.0.1:9091` (via `curl` ou un repli brut `/dev/tcp`, car `mysql:8.0-debian` ne garantit ni `curl` ni `wget`) afin que le sidecar s'arrête une fois le job terminé ; sur le chemin en socket Unix (Cloud Run), il n'y a pas de sidecar proxy, cette étape est donc ignorée.

Il n'y a **aucun job de migration séparé** — le propre point d'entrée (entrypoint) supervisord de l'image préconstruite `inovector/mixpost` exécute `php artisan migrate --force` à chaque démarrage de conteneur, de sorte que les mises à jour de schéma s'appliquent automatiquement au prochain démarrage de l'application après des modifications de `application_version`. Le job `db-init` peut être relancé en toute sécurité (`execute_on_apply = true`, `max_retries = 1`).

Examinez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

Contrairement à la plupart des modules d'application personnalisés, `Mixpost_Common` ne **construit** pas et n'encapsule pas d'image — `image_source = "prebuilt"` et `container_build_config.enabled = false`. La configuration du conteneur pointe directement vers `inovector/mixpost:<application_version>` (Mixpost Lite), que Google met en miroir dans Artifact Registry lorsque `enable_image_mirroring = true` est activé (valeur par défaut). Il n'y a pas de `entrypoint.sh` ou `Dockerfile` personnalisé dans `modules/Mixpost_Common/scripts/` — le seul script fourni par cette couche est `db-init.sh` pour le job d'initialisation.

Toutes les responsabilités du point d'entrée — lecture des variables d'environnement, exécution de `php artisan migrate --force`, création du compte administrateur par défaut et démarrage de nginx + PHP-FPM sous supervisord — sont entièrement gérées au sein même du processus de démarrage de l'image officielle `inovector/mixpost`. Cela signifie que :

- Il n'y a **aucune couche de traduction des variables d'environnement** dans ce module (contrairement aux applications comme Activepieces, qui mappent les variables de plateforme `DB_*` vers un préfixe natif de l'application dans un entrypoint personnalisé) — Mixpost lit directement les variables natives Laravel `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_PASSWORD`, ainsi que `DB_USERNAME` / `DB_DATABASE`, que les fichiers de variante `main.tf` mappent à partir des éléments `DB_USER`/`DB_NAME` délimités par locataire du socle via les surcharges `db_user_env_var_name` / `db_name_env_var_name` (absentes de `Mixpost_Common` lui-même).
- Il n'y a **aucune étape de correction d'URL à l'exécution** — `service_url_env_var_name =
  "APP_URL"` est défini dans la variante `main.tf`, de sorte que le socle injecte l'URL du service prévue ou réelle directement dans la variable native Laravel `APP_URL` ; l'image la consomme telle quelle au démarrage sans aucune réécriture au niveau de l'entrypoint.
- Le premier compte est créé par le job `first-account`, avant que le site ne soit public : e-mail de connexion `mixpost_admin_email`, mot de passe généré et conservé dans Secret Manager (sortie `admin_password_secret`). Sans cela, le premier visiteur créerait le seul compte sur la page d'installation de Mixpost. Le site ne démarre pas tant qu'il n'a pas de compte ; un site qui en possède un n'est jamais modifié.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Mixpost_Common` établit l'environnement de base Mixpost/Laravel afin que l'application s'initialise correctement au premier démarrage :

- **Identité de l'application** — `APP_NAME` (provenant de `display_name`, valeur par défaut `Mixpost`), `APP_ENV = "production"`, `APP_DEBUG = "false"`.
- **Connexion à la base de données** — `DB_CONNECTION = "mysql"` inconditionnellement ; le socle injecte les véritables `DB_HOST` / `DB_PORT` / `DB_PASSWORD` (et le câblage de variante mappe `DB_USER` → `DB_USERNAME`, `DB_NAME` → `DB_DATABASE`).
- **Proxies** — `TRUSTED_PROXIES = "*"` pour que Laravel fasse confiance à l'équilibreur de charge / au frontal Cloud Run pour les en-têtes `X-Forwarded-*`.
- **E-mails sortants** — `MAIL_MAILER = "smtp"`, `MAIL_FROM_NAME` (provenant de `var.mail_from_name`, valeur par défaut `Mixpost`), `MAIL_FROM_ADDRESS` (provenant de `var.mail_from_address`, valeur par défaut `mixpost@example.com`).
- **Hooks de plugins MySQL** — `enable_mysql_plugins = false`, `mysql_plugins = []` (aucun indicateur de plugin Cloud SQL requis par ce module).

Les pilotes de file d'attente, de cache et de session (`QUEUE_CONNECTION`, `CACHE_DRIVER`, `SESSION_DRIVER`) ne sont **pas** définis par `Mixpost_Common` — les variables locales `main.tf` de chaque variante les connectent à `redis` lorsque `enable_redis = true` est activé (valeur par défaut partagée), et se replient sur `sync`/`file` lorsque Redis est désactivé.

Les ajustements spécifiques à la plateforme se font entièrement dans les modules de variantes, et non ici :

- **Cloud Run** définit par défaut `min_instance_count = 0` et `cpu_always_allocated = false` — démarrage à froid, facturation basée sur les requêtes. Le planificateur Laravel et le worker de file d'attente intégrés au conteneur (exécutés par le supervisord de l'image) s'arrêtent lorsque le site est mis à l'échelle à zéro. `Mixpost_CloudRun` crée par conséquent un job Cloud Run planifié, `<service>-mixpost-publish`, qui publie les messages programmés toutes les 5 minutes (`scheduler_schedule`). Les statistiques des comptes connectés ne sont actualisées que lorsque le site est utilisé. Avec `cpu_always_allocated = true` et `min_instance_count = 1`, le planificateur tourne en permanence et le job peut être désactivé avec `scheduler_schedule = ""`.
- **GKE** définit par défaut `min_instance_count = 1`, de sorte qu'au moins un pod est toujours en cours d'exécution et que le planificateur et le worker de file d'attente gérés par supervisord fonctionnent sans aucun câblage cron externe.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les propres variables `startup_probe` / `liveness_probe` de `Mixpost_Common` ont toutes deux pour valeur par défaut **HTTP sur `/`** (démarrage : délai initial de 90 s, période de 15 s, seuil de 30 tentatives ; vivacité : délai initial de 120 s, période de 30 s, seuil de 3 tentatives), mais chaque variante de plateforme surcharge la sonde réellement appliquée à la charge de travail :

- **Cloud Run** définit les deux sondes sur **HTTP** sur `/` dans son propre fichier `main.tf`. Mixpost répond par une redirection vers sa page de connexion, ce qu'accepte Cloud Run. Une vérification du port seul réussit plusieurs secondes avant que l'application ne réponde.
- **GKE** surcharge **les deux** sondes en **TCP** sur le port 80 (`startup_probe_config` / `health_check_config`, les variables que le socle injecte réellement dans les sondes du Deployment) — Mixpost répond sur `/` avec une redirection `302` vers l'URL externe de l'application, et la sonde HTTP du kubelet suit cette redirection vers `https://<pod-ip>:443`, où rien n'écoute, provoquant une boucle de redémarrage alors même que l'application se porte bien sur `:80`. Les variables `startup_probe` / `liveness_probe` héritées de `Mixpost_Common` (toujours en HTTP) sont donc cosmétiques sur GKE — elles renseignent l'objet de configuration de l'application mais sont supplantées par les sondes TCP `startup_probe_config` / `health_check_config` pour les sondes réelles du pod.

---

## 7. Stockage objet {#7-object-storage}

Un bucket **Cloud Storage** dédié (`name_suffix = "storage"`, `force_destroy = true`) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Affichez-le avec la commande :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
```

---

Pour la configuration spécifique à Mixpost et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Mixpost_GKE](Mixpost_GKE.md)** et **[Mixpost_CloudRun](Mixpost_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Mixpost sur Google Cloud Run](Mixpost_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Mixpost sur GKE Autopilot](Mixpost_GKE.md) — cette configuration déployée sur GKE.
