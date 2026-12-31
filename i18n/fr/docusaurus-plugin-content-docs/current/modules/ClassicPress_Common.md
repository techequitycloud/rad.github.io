---
title: "ClassicPress Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module ClassicPress — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/ClassicPress_Common.md @ 2ea88681 sha256:8f14691cf4dc -->

# ClassicPress Common — Configuration partagée de l'application {#classicpress-common--shared-application-configuration}

`ClassicPress_Common` est la **couche application partagée** pour ClassicPress. Elle n'est pas déployée seule ; à la place, elle fournit la configuration spécifique à ClassicPress sur laquelle s'appuient à la fois [ClassicPress_GKE](ClassicPress_GKE.md) et [ClassicPress_CloudRun](ClassicPress_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement ClassicPress, consultez les guides de plateforme ([ClassicPress_GKE](ClassicPress_GKE.md), [ClassicPress_CloudRun](ClassicPress_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par ClassicPress_Common | Où cela apparaît |
|---|---|---|
| Secret cryptographique | Génère `CLASSICPRESS_SALT_SEED` (clé aléatoire de 64 caractères) et la stocke dans **Secret Manager** | Injecté automatiquement ; l'entrypoint en dérive l'ensemble des 8 clés/salts d'authentification de style WordPress |
| Image de conteneur | Enrobe l'image officielle `classicpress/classicpress` avec un script d'entrypoint personnalisé léger ; effectue le build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour MySQL 8.0** comme le seul moteur pris en charge (`database_type = "MYSQL_8_0"` en dur dans `config`) | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données et l'utilisateur, puis octroie les privilèges | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket **Cloud Storage** `classicpress-uploads` | Sortie `storage_buckets` |
| Paramètres de base | Définit l'environnement ClassicPress de base : port DB, préfixe de table, charset, variables d'environnement Redis conditionnelles | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit les valeurs par défaut des sondes de démarrage/vivacité (port TCP 80 / HTTP `/`) | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini en texte clair et ne doit jamais être modifié après le premier déploiement :

- **`CLASSICPRESS_SALT_SEED`** — une chaîne aléatoire de 64 caractères (sans caractères spéciaux) générée par `random_password.classicpress_salt_seed`. ClassicPress (un fork de WordPress 4.9.x) nécessite 8 phrases secrètes `AUTH_KEY`/`SALT` (`AUTH_KEY`, `SECURE_AUTH_KEY`, `LOGGED_IN_KEY`, `NONCE_KEY` et leurs valeurs `_SALT` correspondantes). Plutôt que de stocker 8 secrets séparés, `ClassicPress_Common` stocke cette graine unique et l'entrypoint dérive les 8 valeurs de manière déterministe (`sha256(seed-<key-name>)`) à chaque démarrage de conteneur. Étant donné que `/var/www/html` (et par conséquent `wp-config.php`) n'est pas garanti de persister lors d'une recréation de conteneur/pod sur chaque plateforme, la dérivation à partir d'une graine unique, stable et sécurisée par un secret permet de maintenir des sessions et des cookies signés cohérents entre les redémarrages et au sein d'un parc de plusieurs instances, sans dépendre de la propre génération de sel aléatoire de l'image. **La rotation de cette graine après le premier démarrage invalide immédiatement tous les cookies signés et toutes les sessions connectées** pour l'ensemble des utilisateurs.

L'ID Secret Manager du secret utilise un seul tiret bas, et non un double tiret bas (`CLASSICPRESS_SALT_SEED`, exposé en tant que clé de sortie du même nom) — le CRD SecretSync de GKE rejetant les valeurs `targetKey` contenant `__`, ce nom est donc sûr sur les deux plateformes.

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

Récupérez le secret après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~salt-seed"

# Read the secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Un sous-module de nettoyage des éléments orphelins (`cleanup_orphaned_secrets`) s'exécute avant la création du secret afin de supprimer tout élément `secret-<prefix>-<app>-salt-seed` obsolète laissé par un déploiement partiel précédent avant que le nouveau ne soit créé.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

ClassicPress requiert **MySQL 8.0** ; le fichier `config` de `ClassicPress_Common` met en dur `database_type = "MYSQL_8_0"` — le moteur est figé quelle que soit la valeur définie pour la variable `database_type` propre au module Application. Lors du premier déploiement, un job ponctuel (`db-init`, script `scripts/db-init.sh`, image `mysql:8.0-debian`) s'exécute de manière idempotente pour :

1. Attendre le socket Unix Cloud SQL Auth Proxy sous `/cloudsql` (jusqu'à 30 secondes) si `enable_cloudsql_volume = true` ; sinon, recourir au TCP via `DB_IP` (préféré) ou à un mode `DB_HOST` sans socket,
2. Confirmer que `DB_PASSWORD` et `ROOT_PASSWORD` sont présents (injectés par le socle) et renvoyer une erreur claire si l'un d'eux est manquant,
3. Attendre la connectivité TCP sur le port 3306 lorsqu'aucun socket n'est utilisé,
4. Détecter si le client `mysql` local prend en charge `--get-server-public-key` (requis pour le plug-in d'authentification par défaut `caching_sha2_password` de MySQL 8 sur une connexion TCP simple terminée par un proxy) et ajouter le paramètre lorsqu'il est disponible,
5. Créer (ou mettre à jour le mot de passe de) l'utilisateur de l'application avec `CREATE USER IF NOT EXISTS` / `ALTER USER ... IDENTIFIED BY`,
6. Créer la base de données de l'application avec `CREATE DATABASE IF NOT EXISTS`,
7. Octroyer `ALL PRIVILEGES` sur la base de données à l'utilisateur de l'application et actualiser les privilèges,
8. Vérifier que l'utilisateur de l'application peut réellement se connecter et exécuter `SELECT 1` — cela permet à la fois de détecter en amont les incohérences de mots de passe/privilèges et d'initialiser le cache d'authentification côté serveur `caching_sha2_password` de MySQL pour les connexions PHP ultérieures,
9. Indiquer au sidecar Cloud SQL Auth Proxy de s'arrêter proprement (`POST
   /quitquitquit`, en basculant vers `SIGKILL` après une attente de 30 secondes) afin que le job se termine par un statut `0` plutôt que d'être relancé sous `restartPolicy: OnFailure`.

Il n'y a pas de job de migration ou de schéma séparé. Une fois que `db-init` a provisionné la base de données vide et l'utilisateur, ClassicPress crée son propre schéma et son compte administrateur via son propre programme d'installation Web de premier lancement (`/wp-admin/install.php`) — le même schéma que celui utilisé par WordPress lui-même. Le job peut être relancé en toute sécurité (`execute_on_apply = true`, `max_retries = 3`, `timeout_seconds = 600`).

Examinez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

L'image personnalisée est un build léger `FROM classicpress/classicpress:${CLASSICPRESS_VERSION}` (le tag de base utilise par défaut `php8.3-apache` ; les tags en amont sont qualifiés par PHP et non par version, et les modules Application résolvent `application_version =
"latest"` vers cette valeur par défaut épinglée via un argument de build `CLASSICPRESS_VERSION` spécifique à l'application — l'argument de build générique `APP_VERSION` du Socle écraserait sinon silencieusement un argument portant le même nom avec le tag littéral inexistant `"latest"`). Le Dockerfile intègre un entrypoint shell (`entrypoint.sh`, copié vers `/usr/local/bin/cp-entrypoint.sh`) en amont de l'entrypoint `docker-entrypoint.sh` d'origine :

- **Traduit `DB_*`/`DB_IP` en `CLASSICPRESS_DB_*`** — l'entrypoint `wp-config-docker.php` de ClassicPress lit des variables `CLASSICPRESS_DB_HOST` / `CLASSICPRESS_DB_NAME` / `CLASSICPRESS_DB_USER` / `CLASSICPRESS_DB_PASSWORD` distinctes, et non la convention de style Laravel `DB_USERNAME` utilisée par certaines autres applications PHP de ce dépôt. Le Socle injecte les variables génériques `DB_HOST`, `DB_IP`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` ; l'entrypoint construit `CLASSICPRESS_DB_HOST` à partir de `${DB_IP:-DB_HOST}` : un préfixe `/` est traité comme un *répertoire* de sockets Cloud SQL (l'entrypoint y recherche un fichier de socket et émet le format mysqli `localhost:<socket>`), une valeur vide est laissée telle quelle pour que la valeur par défaut de l'image affiche une erreur claire, et tout le reste est traité comme un hôte TCP suffixé par `:${DB_PORT:-3306}`. MySQL sur la plage d'IP privées Cloud SQL ne nécessite aucun SSL (contrairement à Postgres), de sorte que ce chemin de code unique fonctionne sans modification à la fois sur Cloud Run (`DB_IP` = l'IP privée de l'instance) et sur GKE (`DB_HOST` remplacé par `127.0.0.1`, le sidecar cloud-sql-proxy).
- **Dérive les 8 clés/salts d'authentification** — lorsque `CLASSICPRESS_SALT_SEED` est présent, calcule `CLASSICPRESS_AUTH_KEY`, `CLASSICPRESS_SECURE_AUTH_KEY`, `CLASSICPRESS_LOGGED_IN_KEY`, `CLASSICPRESS_NONCE_KEY` et leurs homologues `_SALT` sous forme de `sha256(seed-<key-name>)`, afin que chaque redémarrage et chaque instance d'un parc s'accordent sur les mêmes valeurs (voir §2).
- **Passe le relais à l'entrypoint d'origine** — `exec docker-entrypoint.sh "$@"`, qui matérialise `wp-config.php` à partir des variables d'environnement `CLASSICPRESS_*`, copie l'application ClassicPress dans `/var/www/html` si ce répertoire est vide, et démarre `apache2-foreground` comme PID 1 (le paramètre `CMD` du Dockerfile).

**Comment fonctionne réellement la persistance — le chemin de montage NFS EST le répertoire de données de l'entrypoint.** Le Dockerfile et `entrypoint.sh` de `ClassicPress_Common` ne contiennent eux-mêmes aucune référence explicite à un chemin Filestore/NFS — les deux seules choses que l'entrypoint fait directement sont l'alias `DB_*` ci-dessus et la dérivation des salts. La persistance provient plutôt de l'endroit vers lequel pointe l'élément `nfs_mount_path` de chaque module Application : les deux variantes utilisent par défaut `/var/www/html/wp-content`, c'est-à-dire le sous-répertoire exact que l'élément *d'origine* `docker-entrypoint.sh` lit et dans lequel il écrit les médias téléversés, les plugins installés et les thèmes. La logique de copie du premier démarrage en amont ignore explicitement un répertoire `wp-content` existant au lieu de l'écraser, de sorte que le montage du NFS directement sur ce chemin rend le montage effectif, sans que cette couche Common n'ait besoin de code propre pour l'interconnecter :

- Sur **Cloud Run**, aucun équivalent de PVC n'existe, de sorte que l'élément par défaut `enable_nfs = true` montant Filestore sur `/var/www/html/wp-content` constitue le mécanisme de persistance *principal* : les médias téléversés et tous les plugins/thèmes installés via wp-admin survivent aux démarrages à froid après une mise à l'échelle à zéro, aux redéploiements et au remplacement d'instances. Seuls les fichiers du noyau ClassicPress situés en dehors de `wp-content` sont fraîchement copiés dans `/var/www/html` à chaque démarrage à froid, ce qui est attendu puisqu'ils sont fournis avec l'image. Voir [ClassicPress_CloudRun](ClassicPress_CloudRun.md) §3 et §6.
- Sur **GKE**, le module Application (et non cette couche Common) active en outre `stateful_pvc_enabled = true`, qui sélectionne automatiquement un élément `StatefulSet` et monte un PVC en mode bloc par pod sur `stateful_pvc_mount_path = /var/www/html` — l'ensemble du répertoire peuplé par l'entrypoint d'origine, conférant à toute l'installation (fichiers du noyau inclus) une persistance par pod. Le paramètre par défaut `enable_nfs = true` de GKE continue de monter Filestore sur `/var/www/html/wp-content`, un sous-répertoire de ce PVC ; sur un StatefulSet à réplica unique, le PVC couvre déjà à lui seul l'élément `wp-content`, mais le montage NFS est ce qui permettrait de maintenir `wp-content` durable et partagé si `stateful_pvc_enabled` venait à être désactivé ou si la charge de travail était mise à l'échelle sur plusieurs réplicas — voir [ClassicPress_GKE](ClassicPress_GKE.md) §3.

En résumé : le Dockerfile/l'entrypoint de cette couche n'ont pas besoin de connaître directement le NFS — la persistance fonctionne parce que la valeur par défaut `nfs_mount_path` de chaque module Application s'aligne sur le sous-répertoire exact (`wp-content`) que la logique d'ignorance de copie de l'origine traite de manière spécifique. Cet alignement, et non un quelconque code dans `ClassicPress_Common`, est ce qui rend le montage effectif sur les deux plateformes.

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

`ClassicPress_Common` établit l'environnement ClassicPress de base afin que l'application s'initialise correctement au premier démarrage :

- **Port de base de données** — `DB_PORT = "3306"`, lu par `entrypoint.sh` pour construire `CLASSICPRESS_DB_HOST` au format `host:port`.
- **Préfixe de table** — `CLASSICPRESS_TABLE_PREFIX = "cp_"` (valeur par défaut de l'image).
- **Jeu de caractères** — `CLASSICPRESS_DB_CHARSET = "utf8mb4"`.
- **Redis (conditionnel)** — lorsque `var.enable_redis = true`, fusionne l'élément `REDIS_HOST` (soit la valeur explicite `var.redis_host`, soit une référence littérale `$(REDIS_HOST)` que la plateforme doit résoudre) et `REDIS_PORT =
  var.redis_port`. L'élément `enable_redis` est transmis sans modification depuis le module Application — il n'est jamais conditionné à la définition de `redis_host`, de sorte que l'injection Redis NFS-VM du propre Socle s'exécute toujours lorsque `redis_host` est laissé vide.
- **Plugins MySQL** — `enable_mysql_plugins = false`, `mysql_plugins = []` ; aucun plugin côté serveur MySQL n'est installé par défaut.

Ajustements spécifiques à la plateforme effectués dans les modules Application (et non dans cette couche Common, mais construits au-dessus de sa sortie `config`) :

- **Cloud Run** force `enable_cloudsql_volume = false` dans sa fusion `main.tf` (TCP IP privée par défaut, remplaçant tout ce que `ClassicPress_Common` pourrait transmettre par ailleurs), de sorte que la branche TCP de `entrypoint.sh` (`DB_IP:DB_PORT`) est celle qui s'exécute normalement.
- **GKE** fusionne `DB_HOST = "127.0.0.1"` par-dessus l'élément `config.environment_variables` de `ClassicPress_Common`, et force `enable_cloudsql_volume = true` — le sidecar cloud-sql-proxy écoute sur la boucle locale (loopback), de sorte que la branche TCP de `entrypoint.sh` s'exécute contre `127.0.0.1:3306`.

`php_memory_limit`, `upload_max_filesize` et `post_max_size` atteignent le conteneur en tant que `PHP_MEMORY_LIMIT`, `UPLOAD_MAX_FILESIZE` et `POST_MAX_SIZE` ; `entrypoint.sh` les écrit dans les paramètres PHP à chaque démarrage.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

L'élément `variables.tf` de `ClassicPress_Common` fournit les valeurs par défaut des sondes que les deux modules Application répercutent directement (aucune variante ne les surcharge) :

- **Sonde de démarrage (startup probe)** — **TCP** sur le port du conteneur (80), `initial_delay_seconds =
  30`, `period_seconds = 15`, `timeout_seconds = 10` et un délai `failure_threshold = 20` généreux (environ 5 minutes de nouvelles tentatives après le délai initial) — suffisamment de temps pour que l'élément `docker-entrypoint.sh` d'origine peuple un répertoire `/var/www/html` vide lors du premier démarrage d'une nouvelle instance ou d'un nouveau pod.
- **Sonde de vivacité (liveness probe)** — **HTTP** `GET /`, `initial_delay_seconds = 300`, `period_seconds = 60`, `timeout_seconds = 60`, `failure_threshold = 3`. À la fois une page `200` (un site déjà installé) et une redirection `302` vers le programme d'installation de premier lancement (un site neuf et non installé) sont considérées comme saines.

Il n'y a pas de différence CloudRun par rapport à GKE à cette couche — les deux variantes de plateforme utilisent des valeurs par défaut de sonde identiques provenant de `ClassicPress_Common`. (La documentation de la variante GKE mentionne les mêmes valeurs par défaut TCP/HTTP ; aucun paramètre de substitution par plateforme n'existe dans l'un ou l'autre des éléments `main.tf`.)

---

## 7. Stockage objet {#7-object-storage}

Un bucket **Cloud Storage** dédié dont le suffixe de nom est `classicpress-uploads` est déclaré dans `outputs.tf` (`location = var.region`, `force_destroy = true`) et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Il n'est **pas** configuré par défaut comme un montage `gcs_volumes` par l'un ou l'autre des modules Application — ajoutez une entrée dans `gcs_volumes` (par exemple, monté sur `/var/www/html/wp-content/uploads`) si vous souhaitez qu'il prenne réellement en charge les téléversements de médias.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~classicpress-uploads"
```

---

Pour la configuration spécifique à ClassicPress orientée utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[ClassicPress_GKE](ClassicPress_GKE.md)** et **[ClassicPress_CloudRun](ClassicPress_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [ClassicPress sur Google Cloud Run](ClassicPress_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [ClassicPress sur GKE Autopilot](ClassicPress_GKE.md) — cette configuration déployée sur GKE.

## Définir le mot de passe {#setup-password}

`scripts/setup-gate.php` s'exécute avant `wp-admin/install.php` et `wp-admin/setup-config.php` et demande le mot de passe présent dans le secret `…-setup-password` (variable `RAD_SETUP_PASSWORD`). Sans cette variable, les pages restent inaccessibles. Elles renvoient toujours le code 200, car les sondes de santé les utilisent. Apache l'associe au fichier, de sorte que `.htaccess` et `.user.ini` ne peuvent pas le désactiver.
