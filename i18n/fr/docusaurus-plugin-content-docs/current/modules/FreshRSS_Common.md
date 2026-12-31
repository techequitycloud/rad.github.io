---
title: "FreshRSS Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module FreshRSS — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/FreshRSS_Common.md @ 2ea88681 sha256:e2ada19ebe37 -->

# FreshRSS Common — Configuration d'application partagée {#freshrss-common--shared-application-configuration}

`FreshRSS_Common` est la **couche application partagée** pour FreshRSS. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à FreshRSS sur laquelle s'appuient à la fois [FreshRSS_GKE](FreshRSS_GKE.md) et [FreshRSS_CloudRun](FreshRSS_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche (elle ne possède aucune entrée d'UI de déploiement propre), mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement FreshRSS, consultez les guides de plateforme ([FreshRSS_GKE](FreshRSS_GKE.md), [FreshRSS_CloudRun](FreshRSS_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par FreshRSS_Common | Où cela apparaît |
|---|---|---|
| Identifiant administrateur | Génère un `FRESHRSS_ADMIN_PASSWORD` de 24 caractères et le stocke dans **Secret Manager** ; injecté en tant que variable secrète de service (env) | Récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Build personnalisé léger superposé à l'image officielle `freshrss/freshrss` avec un wrapper `platform-entrypoint.sh` ; build via Cloud Build | Sortie `container_image` du déploiement de plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme moteur pris en charge (le point d'entrée code en dur `--db-type pgsql`) | § Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Installation et réparation | `rad-setup.php` installe un nouveau site et répare ou refuse un site existant à chaque démarrage (voir la section 4) | Comportement de l'application dans les guides de plateforme |
| Stockage persistant | Ne déclare **aucun bucket GCS** ; l'état et la configuration par utilisateur résident dans le répertoire de données FreshRSS, persistés via NFS (ou un PVC de type block sur GKE) | Sortie `storage_buckets` (vide) |
| Paramètres de base | Définit la base de référence de FreshRSS : utilisateur administrateur, langue, fuseau horaire, cadence de cron pour l'actualisation des flux, URL de base | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit des sondes de démarrage (TCP) et de vivacité (HTTP) par défaut ; FreshRSS expose également un point de terminaison JSON non authentifié `/status` | § Observabilité dans les guides de plateforme |

---

## 2. Identifiant administrateur dans Secret Manager {#2-admin-credential-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager :

- **`FRESHRSS_ADMIN_PASSWORD`** — un mot de passe aléatoire de 24 caractères (sans caractères spéciaux). Lors de la première installation, le point d'entrée le transmet au CLI `create-user.php` de FreshRSS afin que le compte `admin` par défaut (et le mot de passe API correspondant utilisé par les clients mobiles via l'API Google Reader / Fever) soit immédiatement utilisable après le déploiement. Il est transmis au conteneur en cours d'exécution en tant que **variable secrète de service (env)** via la sortie `secret_ids` du module.

Le secret est nommé `secret-<resource_prefix>-<application_name>-admin-password`
(par exemple `secret-appfreshrssdemo1a2b3c4d-freshrss-admin-password`). Récupérez-le
après le déploiement :

```bash
# List the FreshRSS admin-password secret for this deployment:
gcloud secrets list --project "$PROJECT" --filter="name~admin-password"

# Read the current admin password:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

L'utilisateur de connexion par défaut est `admin`. Le secret n'est utilisé que lors de la création du compte. Le modifier ultérieurement ne change pas la connexion : utilisez plutôt **Profile** dans FreshRSS.

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est indiqué dans les sorties du déploiement de plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

FreshRSS s'exécute sur **PostgreSQL 15**. Bien que la variable `database_type` de la plateforme propose nominalement d'autres options, le point d'entrée FreshRSS s'installe avec `--db-type pgsql` et le job de bootstrap est exclusivement réservé à Postgres, ce qui fait de PostgreSQL le moteur pris en charge. Lors du premier déploiement, un job à exécution unique (`db-init`) s'exécute en utilisant `postgres:15-alpine` et effectue de manière idempotente les actions suivantes :

1. Détecte le socket Unix Cloud SQL Auth Proxy (Cloud Run) et le mappe pour l'accès `psql`, ou utilise la boucle locale du proxy `127.0.0.1` (GKE) / le TCP en IP privée,
2. Sélectionne le `PGSSLMODE` correct pour le saut de connexion (`disable` pour le socket / la boucle locale, `require` pour le TCP direct en IP privée),
3. Attend que PostgreSQL soit joignable (`pg_isready`),
4. Crée (ou met à jour) l'utilisateur de l'application avec le mot de passe généré,
5. Crée (ou reconfigure) la base de données de l'application avec cet utilisateur comme propriétaire,
6. Accorde tous les privilèges sur la base de données et le schéma `public`,
7. Signalise au conteneur secondaire (sidecar) Cloud SQL Auth Proxy de s'arrêter (`/quitquitquit`) afin que le job puisse se terminer.

Il est possible de relancer ce job en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties du déploiement de plateforme.
Il n'y a **pas de job de migration séparé** : le schéma FreshRSS est créé par le propre `cli/do-install.php` de l'application, que le point d'entrée exécute au premier démarrage une fois que `db-init` a provisionné la base de données et le rôle.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un build léger `FROM freshrss/freshrss:<version>` (Apache, port 80) avec un petit `platform-entrypoint.sh` superposé. Le tag de l'image de base est piloté par un **ARG de build `FRESHRSS_VERSION` spécifique à l'application** (jamais le générique `APP_VERSION`, que le socle injecte et écraserait en `latest`) ; lorsque le déploiement demande `latest`, le module épingle un tag connu comme valide (`1.31.1`) pour des reconstructions déterministes.

À chaque démarrage, avant le serveur web :

- **La base de données est trouvée :** le dossier de sockets Cloud SQL (Cloud Run), le proxy sur `127.0.0.1` (GKE) ou l'adresse privée.
- **`rad-setup.php` vérifie le site.** Il attend jusqu'à 5 minutes que la base de données soit accessible et s'arrête si elle ne peut pas être jointe ; il ne considère jamais cela comme un site vide.

  | Ce qu'il trouve | Ce qu'il fait |
  |---|---|
  | Ni articles ni comptes | Installe FreshRSS et crée l'administrateur |
  | Un site existant | Écrit l'adresse de la base de données actuelle et le mot de passe dans `config.php` ; ne modifie rien d'autre |
  | `config.php` provenant d'une sauvegarde d'un autre site | Écrit la propre base de données et l'adresse de ce site à l'intérieur |
  | `config.php` manquant ou endommagé | Restaure la copie propre `config.php.bak.php` de FreshRSS. Sans cela, écrit les paramètres système par défaut ; les comptes, les flux et les articles sont conservés |
  | Des articles dans la base de données, mais un disque partagé vide | **S'arrête et ne modifie rien** (voir ci-dessous) |
  | Des comptes sur le disque partagé, mais aucune table dans la base de données | **S'arrête et ne modifie rien.** Restaurez la base de données |

- **L'installateur web reste fermé.** FreshRSS l'affiche à chaque visiteur lorsque `data/applied_migrations.txt` est absent. Le site répond par une erreur 503 à la place, et le démarrage suivant réécrit le fichier.
- **Les limites PHP** sont définies à partir de `php_memory_limit`, `upload_max_filesize` et `post_max_size`.
- **Adresse du visiteur :** Apache ne considère `X-Forwarded-For` comme valide que s'il provient des frontends Google. Pour utiliser votre propre liste, définissez `TRUSTED_PROXY` dans `environment_variables`.
- **Le script de démarrage officiel prend le relais :** actualisation des flux, droits d'accès, Apache.

### Si les fichiers sur le disque partagé sont perdus {#if-the-files-on-the-shared-disk-are-lost}

FreshRSS conserve les comptes et les paramètres sur le disque partagé, ainsi que les flux et les articles dans PostgreSQL. **Sauvegardez les deux.** Avec un disque partagé vide, FreshRSS ne démarre pas et les journaux indiquent les comptes qu'il a trouvés dans la base de données. Restaurez le disque partagé à partir de sa sauvegarde.

Cela s'applique également à un site avec `enable_nfs = false` : ses comptes et paramètres sont perdus à chaque nouveau conteneur, veillez donc à laisser le disque partagé activé.

S'il n'y a pas de sauvegarde :

1. Définissez `rebuild_lost_accounts = true` et effectuez un update. L'administrateur est créé à nouveau avec le mot de passe provenant de Secret Manager et retrouve les anciens flux et articles.
2. Créez à nouveau les autres comptes sous **Manage users**, en reprenant exactement les noms indiqués dans les journaux. Leurs flux et articles y sont également toujours.
3. Saisissez à nouveau vos paramètres et remettez `rebuild_lost_accounts` à `false`.

Le `Dockerfile` restaure également le CMD par défaut de l'amont (upstream) à l'identique (variables d'environnement Apache source → démarrage de `cron` → `exec apache2 -D FOREGROUND`), car la définition d'un ENTRYPOINT personnalisé réinitialise le CMD hérité.

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

`FreshRSS_Common` établit l'environnement FreshRSS de référence afin que l'application s'initialise correctement au premier démarrage :

- **Utilisateur admin** — `FRESHRSS_ADMIN_USER = "admin"`.
- **Langue** — `FRESHRSS_LANGUAGE = "en"`.
- **Fuseau horaire** — `TZ = "UTC"`.
- **Cron d'actualisation des flux** — `CRON_MIN = "*/15"` ; l'image amont exécute un cron intégré au conteneur qui actualise les flux abonnés toutes les 15 minutes.
- **URL de base** — `BASE_URL` est défini sur l'URL du service public (l'URL Cloud Run prédite ou l'URL du service GKE) ; le point d'entrée privilégie `CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL` injecté au moment de l'exécution lorsqu'il est présent.
- **Câblage de la base de données** — le socle injecte les variables standard `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_HOST`, `DB_IP`, `DB_PORT` sous leurs **noms par défaut** (ce module ne les renomme pas) ; le point d'entrée les consomme directement.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

La sonde de démarrage est un contrôle **TCP** sur le port 80 (le conteneur est prêt dès qu'Apache lie son port), et la sonde de vivacité (liveness) est un contrôle **HTTP**. FreshRSS expose son index non authentifié sur `/` (HTTP 200) et un point de terminaison de santé JSON non authentifié sur `/status` ; les variantes CloudRun/GKE ciblent par défaut `/`, tandis que la propre sonde de vivacité par défaut de cette couche partagée cible `/status`. Une fenêtre de démarrage généreuse (un `failure_threshold` élevé) permet d'accommoder l'installation du premier démarrage qui crée le schéma.

---

## 7. Stockage persistant {#7-persistent-storage}

FreshRSS conserve sa configuration générée (`data/config.php`), l'état par utilisateur, les articles en cache et les favicons des flux sous le répertoire de données `/var/www/FreshRSS/data`. Cette couche ne déclare **aucun bucket GCS** (`storage_buckets` est vide) ; à la place, les variantes de plateforme montent un **volume NFS sur `/var/www/FreshRSS/data`** (`enable_nfs = true` par défaut) afin que l'état survive aux redémarrages et redéploiements de conteneurs. Sur GKE, un PVC de type block (StatefulSet) constitue un mode de persistance alternatif.

Listez le stockage provisionné avec :

```bash
gcloud storage buckets list --project "$PROJECT"   # FreshRSS declares none of its own
```

---

Pour la configuration spécifique à FreshRSS et orientée utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et le CLI), consultez les guides de plateforme : **[FreshRSS_GKE](FreshRSS_GKE.md)** et **[FreshRSS_CloudRun](FreshRSS_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [FreshRSS sur Google Cloud Run](FreshRSS_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [FreshRSS sur GKE Autopilot](FreshRSS_GKE.md) — cette configuration déployée sur GKE.
