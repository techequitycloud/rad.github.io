---
title: "Wallabag Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Wallabag — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Wallabag_Common.md @ 2ea88681 sha256:b10f36001afa -->

# Wallabag Common — Configuration d'application partagée {#wallabag-common--shared-application-configuration}

`Wallabag_Common` est la **couche d'application partagée** pour Wallabag. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Wallabag sur laquelle s'appuient à la fois [Wallabag_GKE](Wallabag_GKE.md) et [Wallabag_CloudRun](Wallabag_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement — mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Wallabag, consultez les guides de plateforme ([Wallabag_GKE](Wallabag_GKE.md), [Wallabag_CloudRun](Wallabag_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Wallabag_Common | Où cela apparaît |
|---|---|---|
| Secret d'application | Génère un `APP_SECRET` Symfony (chaîne aléatoire de 32 caractères) et le stocke dans **Secret Manager**, remplaçant la valeur par défaut intégrée et publiquement connue de Wallabag | Injecté en tant que variable d'environnement secrète de conteneur ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Build personnalisé léger de l'image officielle `wallabag/wallabag` (nginx + php-fpm, s6-overlay) avec un point d'entrée wrapper ; compilé via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** (`MYSQL_8_0`) comme moteur | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit une chaîne de deux jobs : `db-init` (crée la base de données, l'utilisateur et les privilèges) → `wallabag-install` (exécute l'installateur propre à Wallabag) | Sortie `initialization_jobs` |
| Paramètres de base | Définit l'environnement de base de Wallabag : pilote de base de données, jeu de caractères (charset), préfixe de table, auto-inscription désactivée | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Déclare les variables `startup_probe`/`liveness_probe` — les valeurs par défaut de la variante appelante l'emportent en pratique (voir § 6) | § Observability dans les guides de plateforme |

---

## 2. Le secret d'application Symfony dans Secret Manager {#2-the-symfony-app-secret-in-secret-manager}

Exactement un secret est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini en texte clair :

- **`APP_SECRET`** — une chaîne aléatoire de 32 caractères (sans caractères spéciaux), stockée sous la forme `secret-<prefix>-<app>-app-secret`. Le fichier `parameters.yml` fourni avec Wallabag intègre par défaut un secret Symfony **publiquement connu** (`ovmpmAWXRCabNlMgzlzFXDYmCFfzGv`) utilisé pour les jetons CSRF et autres signatures sensibles en matière de sécurité — ce module en génère un vrai et le remplace. La clé sous laquelle Wallabag enregistre les connexions pour d'autres sites est également dérivée de celui-ci, ne la modifiez donc pas manuellement.

Le secret est matérialisé dans Secret Manager sous la clé simple `APP_SECRET` (et non le nom cible réel `SYMFONY__ENV__SECRET`) car la CRD SecretSync de GKE rejette les valeurs `targetKey` contenant des séparateurs `_` consécutifs. Le point d'entrée wrapper associe un alias de `APP_SECRET` vers `SYMFONY__ENV__SECRET` au démarrage du conteneur.
Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).

Récupérez le secret après le déploiement :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~app-secret"
gcloud secrets versions access latest --secret=<app-secret-name> --project "$PROJECT"
```

Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Wallabag s'exécute sur **Cloud SQL for MySQL 8.0** (`MYSQL_8_0`) ; le moteur est fixé par cette couche. Deux jobs d'initialisation s'exécutent en séquence :

1. **`db-init`** (`mysql:8.0-debian`, `execute_on_apply = true`, `max_retries = 3`, `timeout_seconds = 600`) — localise la connexion Cloud SQL (un socket Unix sous `/cloudsql` lorsque le volume/sidecar du proxy d'authentification est monté, sinon en TCP via l'adresse IP privée de l'instance), attend que MySQL soit joignable, crée/aligne l'utilisateur de l'application et la base de données, accorde les privilèges, vérifie que l'utilisateur de l'application peut se connecter (tout en réchauffant le cache côté serveur `caching_sha2_password`), puis signale au sidecar du proxy d'authentification Cloud SQL de s'arrêter proprement.
2. **`wallabag-install`** (`depends_on_jobs = ["db-init"]`, `max_retries = 3`, `timeout_seconds = 900`) — réutilise la même image d'application personnalisée (`image = null`), de sorte que le point d'entrée wrapper définit toujours `SYMFONY__ENV__DATABASE_*` et `SYMFONY__ENV__SECRET`, avec sa commande remplacée via `args = ["bin/console",
   "wallabag:install", "--env=prod", "-n"]`. Cette commande unique crée le schéma MySQL **et** effectue la configuration de première exécution de Wallabag (y compris le compte administrateur par défaut) — il n'y a pas de job de migration séparé, contrairement à d'autres applications de ce catalogue où l'installation du schéma et la configuration au niveau de l'application sont deux étapes distinctes.

Les deux jobs peuvent être relancés en toute sécurité. Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un build léger : `FROM wallabag/wallabag:<WALLABAG_VERSION>` (l'image officielle nginx + php-fpm, s'exécutant sous s6-overlay, `WORKDIR
/var/www/wallabag`) plus un point d'entrée wrapper qui s'exécute avant le propre point d'entrée de l'image de base.

`scripts/Dockerfile` :

```dockerfile
ARG WALLABAG_VERSION=2.6.14
FROM wallabag/wallabag:${WALLABAG_VERSION}

COPY entrypoint.sh /entrypoint-wrapper.sh
RUN mv /entrypoint.sh /original-entrypoint.sh \
    && mv /entrypoint-wrapper.sh /entrypoint.sh \
    && chmod +x /entrypoint.sh /original-entrypoint.sh

EXPOSE 80
ENTRYPOINT ["/entrypoint.sh"]
CMD ["wallabag"]
```

`scripts/entrypoint.sh` s'exécute en premier à chaque démarrage de conteneur :

- **Associe `DB_*` à `SYMFONY__ENV__DATABASE_*`** — la plateforme injecte les variables standard à portée de tenant `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` ; Wallabag lit à la place des variables distinctes `SYMFONY__ENV__DATABASE_HOST`/`_PORT`/`_NAME`/`_USER`/`_PASSWORD`. Le script exporte les alias directement — ce mappage est codé en dur dans le point d'entrée, et non piloté par les entrées `db_*_env_var_name` des modules d'application, qui sont inutilisées pour Wallabag (elles ont toutes la valeur par défaut `""`).
- **Définit explicitement `SYMFONY__ENV__DATABASE_DRIVER=pdo_mysql`.** Voir le § 5 ci-dessous — il s'agit de la correction d'un bug réel de échec silencieux rencontré précédemment.
- **Associe un alias de `APP_SECRET` vers `SYMFONY__ENV__SECRET`.**
- **Conserve la clé pour les connexions enregistrées.** Wallabag chiffre les connexions qu'il enregistre pour d'autres sites avec une clé située dans `data/site-credentials-secret-key.txt`, et en crée une nouvelle lorsque le fichier est absent, comme c'est le cas après chaque redémarrage. Le script écrit le fichier à partir de `APP_SECRET` à chaque démarrage, de sorte que la clé reste la même. Les connexions enregistrées avant cette modification doivent être saisies à nouveau. Un fichier de clé situé sur l'un de vos propres volumes n'est pas modifié ; il constitue alors la vraie clé, et `restore_data_keys` ne la restaure pas.
- **Transmet le relais à l'image de base sans modification** — `exec /original-entrypoint.sh
  "$@"` préserve la logique de répartition des commandes de l'image de base (démarrage du serveur `wallabag` vs. passage en CLI vs. commande d'importation/migration) intacte.

Le tag de base est contrôlé par un ARG de build **spécifique à l'application** `WALLABAG_VERSION` (et non le paramètre générique `APP_VERSION` que le socle injecte dans `build_args` et qui écraserait sinon la valeur par `"latest"`) ; `application_version = "latest"` correspond à un tag épinglé connu et validé (`2.6.14`) au moment du build. Les deux variantes de plateforme transmettent `container_image_source = "custom"` afin que l'étape Cloud Build s'exécute réellement (une substitution `"prebuilt"` ignorerait complètement le point d'entrée wrapper ainsi que la base de données et l'alias de secret).

---

## 5. La correction `SYMFONY__ENV__DATABASE_DRIVER` (pourquoi c'est important) {#5-the-symfony__env__database_driver-fix-why-it-matters}

Le fichier `parameters.yml` fourni avec Wallabag définit par défaut `database_driver` à la valeur `pdo_sqlite`.
Définir uniquement `SYMFONY__ENV__DATABASE_HOST`/`_PORT`/`_NAME`/`_USER`/`_PASSWORD` — sans `SYMFONY__ENV__DATABASE_DRIVER` explicite — laisse la résolution des paramètres de Symfony retomber sur la valeur par défaut SQLite intégrée. Cela a été confirmé via des tests Docker locaux avant même tout déploiement dans le cloud : le conteneur a enregistré dans ses logs `"Configuring the SQLite database..."` et s'est installé sur un fichier SQLite jetable à l'intérieur du conteneur, en ignorant totalement et silencieusement la connexion MySQL correctement configurée.

Il s'agit d'une catégorie de bug véritablement dangereuse car elle ne génère **aucune** erreur — l'installation "réussit", l'application semble fonctionner de bout en bout, mais toutes les données résident dans un fichier local au conteneur qui est effacé à chaque redémarrage ou redéploiement, et Cloud SQL n'est jamais contacté. `scripts/entrypoint.sh` corrige cela avec une seule ligne explicite :

```sh
export SYMFONY__ENV__DATABASE_DRIVER="pdo_mysql"
```

aux côtés des autres exportations `SYMFONY__ENV__DATABASE_*`, avant de déléguer au point d'entrée de l'image de base. **Si ce module est un jour cloné comme modèle pour une autre application basée sur Symfony, vérifiez que la variable d'environnement du pilote de base de données est définie explicitement** — une variable de pilote manquante peut retomber silencieusement sur une valeur par défaut SQLite groupée sans aucune erreur, et l'échec est invisible de l'extérieur (les contrôles de santé réussissent, l'interface utilisateur fonctionne) — seuls les logs de démarrage du conteneur ou le journal d'audit de la base de données le révèlent.

---

## 6. Paramètres principaux de l'application {#6-core-application-settings}

`Wallabag_Common` établit l'environnement de base afin que l'application s'installe et démarre correctement lors du premier lancement :

- **`SYMFONY__ENV__DATABASE_CHARSET = "utf8mb4"`**, **`SYMFONY__ENV__DATABASE_TABLE_PREFIX
  = "wallabag_"`** — valeurs de configuration MySQL statiques.
- **`SYMFONY__ENV__FOSUSER_REGISTRATION = "false"`**, **`SYMFONY__ENV__FOSUSER_CONFIRMATION
  = "false"`** — l'auto-inscription des comptes est désactivée ; le compte administrateur amorcé (créé par `wallabag-install`) est le seul compte jusqu'à ce qu'un opérateur active explicitement les inscriptions ou crée des comptes supplémentaires.
- **`SYMFONY__ENV__DOMAIN_NAME`** — défini à partir de l'URL de service prévue/réelle lorsqu'elle est fournie par la variante appelante, utilisé pour construire des liens absolus.

Valeurs par défaut du conteneur définies ici : `container_port = 80`, `database_type =
MYSQL_8_0`, `cloudsql_volume_mount_path = /cloudsql`, ainsi que les limites de ressources et le nombre d'instances transmis par la variante.

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Cette couche déclare des *variables* `startup_probe`/`liveness_probe` (chacune ayant par défaut en interne la valeur HTTP `/api/info`, un point de terminaison API Wallabag non authentifié), mais à la fois `Wallabag_CloudRun` et `Wallabag_GKE` transmettent toujours leurs propres valeurs `startup_probe`/`liveness_probe` dans l'appel de ce module — la valeur qui prend réellement effet sur les deux plates-formes est donc celle par défaut de la **variante**, et non celle interne de cette couche :

- **Sonde de démarrage (startup probe)** — **TCP** sur le port du conteneur (80), de sorte qu'elle nécessite uniquement que nginx soit à l'écoute, indépendamment de la progression de l'installateur.
- **Sonde de vivacité (liveness probe)** — **HTTP `GET /`**. Wallabag redirige une requête non authentifiée vers `/login` (HTTP 302), que la sémantique des sondes de Cloud Run et de Kubernetes traite comme une réponse valide (tout code 2xx–3xx).

---

## 8. Stockage objet {#8-object-storage}

Cette couche ne déclare **pas** son propre bucket de stockage (la sortie `storage_buckets` est `[]`) et ne remplit pas `gcs_volumes` par défaut. Wallabag conserve l'ensemble de son contenu — articles enregistrés, tags, utilisateurs, annotations — dans MySQL ; il n'a pas de répertoire de données basé sur le système de fichiers qui nécessite de la persistance. Le bucket GCS générique `data` visible dans les guides de plateforme provient de la propre valeur par défaut au niveau du socle `storage_buckets` du module d'application, et non de cette couche, et n'est pas monté dans le conteneur à moins que `gcs_volumes` ne soit renseigné explicitement.

---

Pour la configuration spécifique à Wallabag et destinée à l'utilisateur (variables par groupe, sorties et guide d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Wallabag_GKE](Wallabag_GKE.md)** et **[Wallabag_CloudRun](Wallabag_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Wallabag sur Google Cloud Run](Wallabag_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Wallabag sur GKE Autopilot](Wallabag_GKE.md) — cette configuration déployée sur GKE.
