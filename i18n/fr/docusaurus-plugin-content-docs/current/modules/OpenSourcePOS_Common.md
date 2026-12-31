---
title: "OpenSourcePOS Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Open Source POS — paramètres de la couche application consommés par le déploiement Cloud Run."
---

<!-- translated-from: docs/modules/OpenSourcePOS_Common.md @ 2ea88681 sha256:23ecdf1a9ab8 -->

# OpenSourcePOS Common — Configuration partagée de l'application {#opensourcepos-common--shared-application-configuration}

`OpenSourcePOS_Common` est la **couche application partagée** pour Open Source Point
of Sale. Elle n'est pas déployée seule ; elle fournit à la place la
configuration spécifique à OpenSourcePOS sur laquelle s'appuie
[OpenSourcePOS_CloudRun](OpenSourcePOS_CloudRun.md). Les utilisateurs finaux ne
configurent jamais directement cette couche — elle n'a pas ses propres entrées
d'UI de déploiement — mais comprendre ce qu'elle fournit explique les valeurs par
défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement OpenSourcePOS, consultez le
guide de la plateforme ([OpenSourcePOS_CloudRun](OpenSourcePOS_CloudRun.md)) et les
guides du socle ([App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par OpenSourcePOS_Common | Où cela apparaît |
|---|---|---|
| Secrets | Le premier mot de passe administrateur et la clé pour les paramètres chiffrés. Le mot de passe de la base de données est généré par le socle | Sortie `admin_password_secret_id` ; `secret_ids` (`OSPOS_ENCRYPTION_KEY`) |
| Image de conteneur | Build personnalisé et léger de `jekkos/opensourcepos` avec trois correctifs d'image et un point d'entrée wrapper ; compilé via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** (`MYSQL_8_0`) | §Database dans le guide de la plateforme |
| Bootstrap de la base de données | Chaîne de jobs : `db-init` (base de données, utilisateur, privilèges) → `schema-load` (charge le schéma inclus dans l'image) → `secure-admin` (mot de passe administrateur) | Sortie `initialization_jobs` |
| Stockage des uploads | Déclare un bucket `storage` et, lorsque `enable_gcs_storage_volume = true`, un volume GCS Fuse sur `/app/public/uploads` | Sortie `storage_buckets` |
| Paramètres principaux | `DB_PORT = 3306` et `memory_limit` (depuis `php_memory_limit`) | Comportement de l'application dans le guide de la plateforme |
| Tests de santé | Déclare les variables `startup_probe`/`liveness_probe` — les valeurs propres à la variante sont celles qui s'appliquent (voir §7) | §Observability dans le guide de la plateforme |

Elle active également l'API Secret Manager (`secretmanager.googleapis.com`) sur le
projet, avec `disable_on_destroy = false`.

---

## 2. Secrets {#2-secrets}

Cette couche génère deux secrets. `OSPOS_ENCRYPTION_KEY` (`secret_ids`) est la clé
pour les mots de passe dans les paramètres de messagerie, de SMS et de Mailchimp de l'application ;
la page des ventes ne s'ouvre pas sans cette clé. L'autre est le premier mot de passe de l'utilisateur
`admin` (sortie `admin_password_secret_id`). Le schéma inclus crée
`admin` avec un mot de passe publiquement connu ; le job
`secure-admin` (`scripts/secure-admin.sh`, sur l'image de l'application, après `schema-load`) le remplace
avant que le site ne soit créé ou mis à jour. Un mot de passe choisi par le propriétaire n'est
jamais modifié. Si le test n'est pas concluant, le déploiement s'arrête avec une erreur. Une sauvegarde
restaurée à partir d'un ancien site peut réintroduire le mot de passe connu ; le déploiement suivant
le remplace.

Le mot de passe de la base de données est généré et géré par le socle ; le nom de son secret
est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`).

```bash
gcloud secrets list --project "$PROJECT"
```

Consultez [App_Common](App_Common.md) pour en savoir plus sur le modèle de secrets partagés.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

OpenSourcePOS s'exécute sur **Cloud SQL for MySQL 8.0** (`MYSQL_8_0`) ; le moteur est
fixé par cette couche. `enable_cloudsql_volume = false` : OpenSourcePOS lit un hôte
TCP standard, l'IP privée brute Cloud SQL (`DB_IP`) est donc utilisée et aucun volume
de socket n'est monté. Il n'y a pas de modification de port dans OpenSourcePOS — le port reste 3306.

Lorsque `initialization_jobs` est vide, ces jobs s'exécutent en séquence (le troisième,
`secure-admin`, est décrit au §2) :

1. **`db-init`** (`mysql:8.0-debian`, `execute_on_apply = true`, `max_retries = 3`,
   `timeout_seconds = 600`) — utilise le socket Unix Cloud SQL sous `/cloudsql`
   lorsqu'un tel socket est monté, sinon le protocole TCP via `DB_IP` ; attend MySQL ; crée (ou
   réaligne le mot de passe de) l'utilisateur de l'application ; crée la base de données ; accorde
   les privilèges ; vérifie que l'utilisateur de l'application peut se connecter (ce qui réchauffe également
   le cache côté serveur `caching_sha2_password`) ; puis signale à tout sidecar Cloud SQL Auth
   Proxy de s'arrêter.
2. **`schema-load`** (`depends_on_jobs = ["db-init"]`, `execute_on_apply = true`,
   `max_retries = 2`, `timeout_seconds = 900`) — s'exécute sur l'**image de l'application**
   (`image = null`) car le schéma, `/app/app/Database/database.sql`, est fourni
   uniquement à l'intérieur de `jekkos/opensourcepos`. Il installe un client MySQL si l'image
   en est dépourvue, attend jusqu'à 60 secondes que la base de données soit prête, et compte les tables qu'elle contient : si
   il y en a, il se termine sans modification. Sinon, il charge le schéma puis
   compte à nouveau, et échoue si la base de données ne contient toujours aucune table (un client peut
   se terminer avec le code 0 après n'avoir appliqué qu'une partie d'un script).

Le schéma est chargé par un job, et non de manière paresseuse au démarrage du conteneur, car Cloud Run
peut démarrer à froid plusieurs instances simultanément et deux d'entre elles exécutant en concurrence le même
ensemble `CREATE TABLE` laisseraient un schéma partiellement chargé sans déclencher d'erreur. Les migrations CodeIgniter
de l'image amont (`php spark migrate`) ne sont pas utilisées : elles nécessitent une application
entièrement amorcée et une base de données accessible, ce qui constitue une dépendance circulaire au moment de l'initialisation.

Les jobs que vous ajoutez s'exécutent en parallèle des jobs intégrés ; un job portant le même nom remplace le job intégré.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un build léger : `FROM jekkos/opensourcepos:${OSPOS_VERSION}`
(un processus Apache sur le port 80 ; `/var/www/html` est un lien symbolique vers `/app/public`, de sorte
que le DocumentRoot ne nécessite aucune modification). Le dépôt est **`jekkos/opensourcepos`** —
`opensourcepos/opensourcepos` n'existe pas sur Docker Hub ; l'organisation `opensourcepos`
ne publie que des outils de build.

`OSPOS_VERSION` est un ARG de build spécifique à l'application alimenté par `application_version`. La
valeur de repli (fallback) propre au Dockerfile est `3.4.1`, et la
variante [OpenSourcePOS_CloudRun](OpenSourcePOS_CloudRun.md) a également pour valeur par défaut
`3.4.1` — la variante transmet `application_version` vers le bas, sa valeur est donc celle
qui s'applique. `3.4.1` est le tag le plus récent correspondant à une version stable amont
publiée ; le tag flottant `3.4.2` ne correspond à aucune version amont.

`scripts/Dockerfile` corrige trois défauts intégrés dans l'image amont :

1. **`timezone.ini` vide.** L'amont écrivait `date.timezone = ""` à partir d'un
   argument de build qui n'était jamais défini. Le wrapper écrit `date.timezone = "UTC"`
   (ARG de build `PHP_TIMEZONE`, valeur par défaut `UTC`).
2. **`CI_ENVIRONMENT = development`.** L'environnement de développement de CodeIgniter 4
   affiche les traces de pile (stack traces) et la barre d'outils de débogage dans le navigateur. Le wrapper le réécrit
   en `production` dans `/app/.env`. (Il s'agit d'un correctif de sécurité, et non de base de données :
   les surcharges `MYSQL_*` s'appliquent à chaque groupe de configuration.)
3. **Une réécriture supprimant le `www` qui dégrade le TLS.** `public/.htaccess` intègre
   une règle active qui, derrière la terminaison TLS de Cloud Run, provoquerait une redirection 301
   `https://www.<domain>` vers `http://`. Le wrapper ajoute une
   protection `RewriteCond %{HTTP:X-Forwarded-Proto} !=https`.

`scripts/entrypoint.sh` s'exécute à chaque démarrage du conteneur :

- **Vérifie que `DB_IP`, `DB_USER`, `DB_PASSWORD` et `DB_NAME` ne sont pas vides** et
  quitte avec un message `FATAL:` dans le cas contraire (voir §5).
- **Les mappe sur les quatre noms lus par OpenSourcePOS :** `MYSQL_HOST_NAME` ←
  `DB_IP`, `MYSQL_USERNAME` ← `DB_USER`, `MYSQL_PASSWORD` ← `DB_PASSWORD`,
  `MYSQL_DB_NAME` ← `DB_NAME`. `DB_HOST` n'est pas utilisé, car son format
  de répertoire de socket n'est pas un hôte TCP.
- Enregistre `[startup] OpenSourcePOS pointed at <ip>:3306/<db> as <user>` dans les logs.
- Transmet le relais avec `exec docker-php-entrypoint "$@"` (`CMD ["apache2-foreground"]`).

---

## 5. Le piège de la variable vide (pourquoi le point d'entrée refuse de démarrer) {#5-the-empty-variable-trap-why-the-entrypoint-refuses-to-start}

Le mécanisme `Config/Database.php` d'OpenSourcePOS applique chaque surcharge sous forme de
`!getenv('X') ? $baked : getenv('X')`. `!getenv()` renvoie vrai pour une **chaîne vide**
ainsi que pour une variable non définie, de sorte qu'une valeur vide ne provoque pas d'échec — elle se rabat silencieusement
sur les identifiants intégrés dans le fichier `/app/.env` de l'image (`localhost` /
`admin` / `pointofsale` / `ospos`). Le conteneur démarrerait, ne parviendrait pas à joindre
une base de données inexistante, et afficherait une erreur CodeIgniter générique ne mentionnant rien
d'utile. Le wrapper vérifie par conséquent les quatre valeurs et refuse de démarrer plutôt que de s'exécuter avec une mauvaise base de données.

---

## 6. Stockage et paramètres principaux {#6-storage-and-core-settings}

- **Bucket `storage`** — déclaré par cette couche (`STANDARD`, `force_destroy =
  true`, versionnement désactivé, prévention de l'accès public appliquée). Lorsque
  `enable_gcs_storage_volume = true` (valeur par défaut), il est monté en lecture-écriture sur
  **`/app/public/uploads`**, où OpenSourcePOS stocke les images d'articles et le
  logo de l'entreprise. L'image amont ne déclare aucun volume pour ce chemin, de sorte qu'sans
  ce montage, les uploads sont perdus à chaque démarrage à froid.
- **Sessions** — stockées dans MySQL (`DatabaseHandler` de CodeIgniter, table
  `ospos_sessions`), ce qui permet d'exécuter plusieurs instances en toute sécurité.
- **Environnement** — `DB_PORT = "3306"` et `memory_limit = var.php_memory_limit`
  (valeur par défaut `512M`), fusionnés avec les valeurs `environment_variables` de l'appelant.
- **`admin_username` / `admin_email`** — déclarés à des fins d'affichage et de documentation uniquement.
  L'administrateur d'OpenSourcePOS est créé par le schéma inclus, et non par ce
  module.

Les valeurs par défaut `min_instance_count`/`max_instance_count` de cette couche (`1`/`3`) sont
remplacées par les valeurs fournies par la variante (`0`/`1` dans
[OpenSourcePOS_CloudRun](OpenSourcePOS_CloudRun.md)).

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Cette couche déclare les variables `startup_probe`/`liveness_probe` sondant la
racine du document (document root), où OpenSourcePOS sert son formulaire de connexion. La
variante [OpenSourcePOS_CloudRun](OpenSourcePOS_CloudRun.md) transmet toujours ses propres
valeurs, qui correspondent également à HTTP `GET /` :

- **Sonde de démarrage (startup)** — `initial_delay_seconds = 30`, `period_seconds = 15`,
  `failure_threshold = 20`.
- **Sonde de vivacité** — `initial_delay_seconds = 60`, `period_seconds = 30`,
  `failure_threshold = 3`.

---

Pour la configuration spécifique à OpenSourcePOS et destinée à l'utilisateur (variables par groupe,
sorties, et guide d'exploration de chaque service depuis la Console et la CLI), consultez le
guide de la plateforme : **[OpenSourcePOS_CloudRun](OpenSourcePOS_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [OpenSourcePOS sur Google Cloud Run](OpenSourcePOS_CloudRun.md) — cette configuration déployée sur Cloud Run.
