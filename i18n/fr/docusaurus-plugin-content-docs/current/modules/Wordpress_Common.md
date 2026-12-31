---
title: "WordPress Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module WordPress — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Wordpress_Common.md @ 2ea88681 sha256:91293cddd5ba -->

# WordPress Common — Configuration d'application partagée {#wordpress-common--shared-application-configuration}

`Wordpress_Common` est la **couche application partagée** pour WordPress. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à WordPress sur laquelle s'appuient [Wordpress_GKE](Wordpress_GKE.md) et [Wordpress_CloudRun](Wordpress_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'UI de déploiement propre — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement WordPress, consultez les guides de plateforme ([Wordpress_GKE](Wordpress_GKE.md), [Wordpress_CloudRun](Wordpress_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Wordpress_Common | Où cela apparaît |
|---|---|---|
| Secrets d'authentification | Génère huit clés et sels de sécurité WordPress et les stocke dans **Secret Manager** | Récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Construit une image personnalisée PHP 8.4 + Apache à partir de la source officielle WordPress via Cloud Build | Sortie `container_image` du déploiement de plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** comme le seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket de médias **Cloud Storage** `wp-uploads` | Sortie `storage_buckets` |
| Paramètres de base | Définit l'environnement WordPress de référence (préfixe de table, mode debug, connexion Redis, gestion des proxys de confiance) | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la configuration par défaut des sondes de démarrage (TCP) et de vivacité (HTTP `/wp-admin/install.php`) | § Observabilité dans les guides de plateforme |

---

## 2. Secrets d'authentification WordPress dans Secret Manager {#2-wordpress-authentication-secrets-in-secret-manager}

Huit constantes de sécurité WordPress sont générées automatiquement sous forme de chaînes aléatoires de 64 caractères (incluant des caractères spéciaux) et stockées en tant que secrets Secret Manager — elles ne sont jamais définies en clair. Récupérez-les après le déploiement :

```bash
# List all secrets for this deployment:
gcloud secrets list --project "$PROJECT" --filter="name~<resource-prefix>"

# Retrieve a specific secret value:
gcloud secrets versions access latest --secret=secret-<resource-prefix>-wordpress-auth-key --project "$PROJECT"
```

Les huit secrets correspondent aux constantes WordPress `AUTH_KEY`, `SECURE_AUTH_KEY`, `LOGGED_IN_KEY`, `NONCE_KEY`, `AUTH_SALT`, `SECURE_AUTH_SALT`, `LOGGED_IN_SALT` et `NONCE_SALT`. Ils sont injectés dans les pods de l'application au moment de l'exécution via le pilote CSI Secrets Store pour Kubernetes (GKE) ou le montage de secrets Cloud Run (Cloud Run).

**Important :** La rotation de ces secrets (par suppression et recréation) invalide immédiatement toutes les sessions de navigateur WordPress actives. Chaque utilisateur connecté — y compris les administrateurs — sera déconnecté. N'effectuez une rotation que si vous pensez qu'un secret a été compromis.

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

WordPress nécessite **MySQL 8.0** ; le moteur est figé et PostgreSQL n'est pas pris en charge. Lors du premier déploiement, un unique `db-init` job se connecte à Cloud SQL via le proxy d'authentification et, de manière idempotente :

1. Crée la base de données WordPress (si elle est absente).
2. Crée l'utilisateur de l'application avec le mot de passe généré.
3. Octroie à l'utilisateur tous les privilèges sur cette base de données.

Le job s'exécute à **chaque** `tofu apply` car il est idempotent — il ignore en toute sécurité les étapes déjà terminées. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur {#4-container-image}

L'image WordPress est construite à partir d'un `Dockerfile` personnalisé basé sur `php:8.4-apache`. Le build est effectué par Cloud Build au moment du déploiement avec `application_version` passé en tant qu'argument de build `APP_VERSION`, qui contrôle quelle version de WordPress est téléchargée depuis wordpress.org.

L'image comprend :

- **Extensions PHP :** `bcmath`, `exif`, `gd` (AVIF, FreeType, JPEG, WebP), `intl`, `mysqli`, `zip`
- **Extensions PECL :** `imagick` (ImageMagick pour le traitement d'image avancé), `redis` (requis par le plugin WP Redis object cache)
- **Modules Apache :** `mod_rewrite` (prise en charge des permaliens WordPress), `mod_expires`, `mod_remoteip` (fait confiance à `X-Forwarded-For` des équilibreurs de charge Cloud Run et GKE)
- **Surcharges PHP.ini :** `memory_limit`, `upload_max_filesize` et `post_max_size` sont intégrées à partir des arguments de build définis dans le module de plateforme.

Les modifications de configuration PHP (limite de mémoire, taille de téléchargement) nécessitent une nouvelle exécution de Cloud Build et un nouveau déploiement. Inspectez les valeurs actives dans une instance en cours d'exécution :

```bash
# GKE:
kubectl exec -n "$NAMESPACE" deploy/<service-name> -- php -r "
  echo 'memory_limit: ' . ini_get('memory_limit') . PHP_EOL;
  echo 'upload_max_filesize: ' . ini_get('upload_max_filesize') . PHP_EOL;
  echo 'post_max_size: ' . ini_get('post_max_size') . PHP_EOL;
"
# Cloud Run:
gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
```

---

## 5. Paramètres de configuration principale de l'application {#5-core-application-settings}

`Wordpress_Common` établit l'environnement WordPress de référence afin que l'application démarre correctement au premier lancement :

- **Préfixe de table** — `WORDPRESS_TABLE_PREFIX` est défini sur `wp_`. Ne le surchargez via `environment_variables` que lors de la migration d'une base de données existante avec un préfixe non standard.
- **Mode debug** — `WORDPRESS_DEBUG` est défini sur `false`. À activer uniquement dans les environnements de développement ; le mode debug peut exposer des informations sensibles dans les réponses HTTP.
- **Cache d'objets Redis** — lorsque `enable_redis = true`, `WP_REDIS_HOST` et `WP_REDIS_PORT` sont injectés et écrits dans `wp-config.php`. Ils prennent effet uniquement après l'installation et l'activation d'un plugin de cache d'objets. Les clés portent un préfixe propre à l'installation (`WP_REDIS_PREFIX`), de sorte qu'un site supprimé puis recréé sous le même nom ne lit pas l'ancien cache. `WP_REDIS_SELECTIVE_FLUSH` est activé, ce qui évite que le nettoyage du cache n'affecte les clés d'autres applications. Lorsque `redis_host` est laissé vide, le paramètre fictif `$(REDIS_HOST)` est résolu au démarrage du conteneur en l'adresse IP du serveur NFS, ce qui permet d'activer Redis sur la machine virtuelle NFS sans connaître son IP au moment du plan.

Ajustements spécifiques aux plateformes gérés ici :

- **Les deux plateformes** déduisent `WP_HOME` et `WP_SITEURL` de l'URL de service injectée par la plateforme — `CLOUDRUN_SERVICE_URL` sur Cloud Run, `GKE_SERVICE_URL` sur GKE, avec un repli sur une variable d'environnement `WP_HOME` — afin que WordPress génère des liens absolus corrects, évite les boucles de redirection HTTP→HTTPS et suive l'adresse actuellement desservie par la plateforme plutôt que les lignes `siteurl`/`home` stockées dans sa base de données au moment de l'installation.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut sont adaptées aux caractéristiques de démarrage de WordPress :

- **Sonde de démarrage (TCP) :** Vérifie que le port d'Apache est ouvert. Utilise TCP plutôt que HTTP car WordPress peut émettre des redirections ou renvoyer des erreurs avant que la connexion à la base de données ne soit établie et que l'application ne soit entièrement initialisée. La valeur élevée de `failure_threshold` (20 tentatives × 15 secondes = 300 secondes de grâce) prend en compte le job `db-init` et la phase d'initialisation au premier démarrage de WordPress.
- **Sonde de vivacité (HTTP) :** Interroge `/wp-admin/install.php` avec un délai initial de 300 secondes. Cette page gérée par WordPress renvoie HTTP 200 que WordPress soit fraîchement installé ou déjà configuré, ce qui en fait un indicateur de vivacité fiable qui ne dépend pas d'une route `/healthz` personnalisée.

Les sondes sont identiques pour les variantes GKE et Cloud Run — toutes deux utilisent TCP pour le démarrage et HTTP pour la vivacité.

---

## 7. Stockage objet {#7-object-storage}

Un bucket de médias **Cloud Storage** dédié avec le suffixe de nom `wp-uploads` est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~wp-uploads"
```

Le bucket est provisionné dans la région de déploiement. Combiné avec le volume Filestore (NFS) partagé, cela offre à WordPress un stockage de médias durable et cohérent sur toutes les instances.

---

Pour la configuration spécifique à WordPress et orientée utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme :
**[Wordpress_GKE](Wordpress_GKE.md)** et **[Wordpress_CloudRun](Wordpress_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [WordPress sur Google Cloud Run](Wordpress_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [WordPress sur GKE Autopilot](Wordpress_GKE.md) — cette configuration déployée sur GKE.

## Configuration du mot de passe {#setup-password}

`scripts/setup-gate.php` s'exécute avant `wp-admin/install.php` et `wp-admin/setup-config.php` et demande le mot de passe dans le
secret `…-setup-password` (variable `RAD_SETUP_PASSWORD`). Sans cette variable, les pages restent fermées. Elles répondent toujours 200,
car les contrôles de santé les utilisent. Apache l'associe au fichier, de sorte que `.htaccess` et `.user.ini` ne peuvent pas le désactiver.
