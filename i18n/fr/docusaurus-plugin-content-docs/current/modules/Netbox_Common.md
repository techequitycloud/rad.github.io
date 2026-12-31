---
title: "NetBox Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module NetBox — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Netbox_Common.md @ 2ea88681 sha256:24656fef7464 -->

# NetBox Common — Configuration partagée de l'application {#netbox-common--shared-application-configuration}

`Netbox_Common` est la **couche application partagée** pour NetBox. Elle n'est pas déployée de manière isolée ; elle fournit plutôt la configuration spécifique à NetBox sur laquelle s'appuient à la fois [Netbox_GKE](Netbox_GKE.md) et [Netbox_CloudRun](Netbox_CloudRun.md), afin que les deux variantes de la plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède pas ses propres entrées d'interface utilisateur de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement NetBox, consultez les guides de plateforme ([Netbox_GKE](Netbox_GKE.md), [Netbox_CloudRun](Netbox_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Netbox_Common | Où cela se manifeste |
|---|---|---|
| Secrets cryptographiques | Génère `SECRET_KEY` (secret Django de 64 caractères ; NetBox exige ≥ 50), `SUPERUSER_PASSWORD` (mot de passe administrateur initial de 24 caractères) et `API_TOKEN_PEPPER_1` (clé de 64 caractères pour les jetons d'API) et les stocke dans **Secret Manager** | Injecté automatiquement ; récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe l'image officielle `netboxcommunity/netbox` avec un script de point d'entrée personnalisé ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Worker d'arrière-plan | Co-implante `manage.py rqworker --with-scheduler` en tant que processus en arrière-plan aux côtés du serveur Web dans le même conteneur | Comportement de l'application dans les guides de plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket **Cloud Storage** `media`, monté sur le véritable emplacement `MEDIA_ROOT` de NetBox | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement NetBox de base : transfert du moteur de base de données, résolution de l'hôte Redis, fuseau horaire, identité administrateur, CSRF/CORS | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage/de vivacité par défaut ciblant `/login/` | § Observabilité dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Trois secrets sont générés automatiquement et stockés dans Secret Manager :

- **`SECRET_KEY`** — une chaîne aléatoire de 64 caractères. NetBox (Django) l'utilise pour la signature de session, la protection CSRF et les cookies signés, et exige qu'elle comporte au moins 50 caractères. La faire pivoter après le premier démarrage invalide toutes les sessions actives et tous les cookies signés.
- **`SUPERUSER_PASSWORD`** — une chaîne aléatoire de 24 caractères utilisée pour définir le mot de passe du compte administrateur initial créé automatiquement (`admin_user`/`admin_email`, avec `admin`/`admin@example.com` comme valeurs par défaut) lors du premier démarrage. La création de superutilisateur est idempotente — ignorée (pas une erreur) si un utilisateur portant ce nom existe déjà —, de sorte que la régénération de ce secret ne modifie pas rétroactivement le mot de passe d'un compte déjà créé ; modifiez-le plutôt via l'interface utilisateur de NetBox.
- **`API_TOKEN_PEPPER_1`** — une chaîne aléatoire de 64 caractères. NetBox 4.5 et versions ultérieures en ont besoin pour créer des jetons d'API. Chaque jeton d'API cesse de fonctionner lorsqu'il est modifié.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~-key OR name~admin-password OR name~token-pepper"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

NetBox nécessite **PostgreSQL 14 ou version ultérieure** (ce module épingle la version **15**) ; le moteur est fixe et MySQL ou SQLite ne sont pas pris en charge pour un usage en production. Lors du premier déploiement, un job ponctuel (`db-init`) s'exécute à l'aide de `postgres:15-alpine` et effectue de manière idempotente les actions suivantes :

1. Détecte le socket Unix du proxy Cloud SQL Auth (sur Cloud Run) et le mappe pour l'accès `psql`,
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour) l'utilisateur de l'application avec le mot de passe généré,
4. Crée (ou reconfigure) la base de données de l'application avec cet utilisateur comme propriétaire,
5. Accorde tous les privilèges sur la base de données et le schéma public,
6. Signale au proxy Cloud SQL Auth de s'arrêter proprement.

Le propre composant `configuration.py` de NetBox lit `DB_HOST`/`DB_PORT`/`DB_USER`/`DB_NAME`/`DB_PASSWORD` de manière native (via les variables d'environnement discrètes de psycopg2) — aucun renommage n'est nécessaire, contrairement aux applications qui composent une chaîne DSN unique. Le job peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée enrobe `netboxcommunity/netbox:<version>` (via `Netbox_Common/scripts/Dockerfile`, `USER root` — ce qui correspond à l'image en amont, qui ne définit aucun `USER` non-root) avec un script de point d'entrée shell léger (`entrypoint.sh`) qui s'exécute avant le démarrage de l'application :

- **Ramification du mode SSL de la base de données** — `DB_SSLMODE` est défini sur `disable` pour un répertoire de socket Unix Cloud Run (chemin commençant par `/`) ou une boucle locale Cloud SQL Auth Proxy GKE (`127.0.0.1`/`localhost`), et sur `require` pour une connexion TCP brute en IP privée.
- **Résolution des espaces réservés Redis** — si `REDIS_HOST` contient toujours une référence `$(NFS_SERVER_IP)` non résolue (une particularité de l'ordre de déclaration de Cloud Run où les substitutions `$(VAR)` peuvent passer littéralement), le point d'entrée la résout directement à partir de la variable d'environnement `NFS_SERVER_IP`.
- **Épinglage de la base de données Redis** — `REDIS_DATABASE` (file d'attente de tâches, par défaut `0`) et `REDIS_CACHE_DATABASE` (cache, par défaut `1`) sont toujours définis comme des bases de données logiques distinctes.
- **Séquence de premier démarrage propre à NetBox** — `/opt/netbox/docker-entrypoint.sh true` s'exécute de manière synchrone : attente de la disponibilité de la base de données, `migrate --no-input`, nettoyage des contenttypes obsolètes, nettoyage des sessions, réindexation paresseuse de l'index de recherche et bootstrap du superutilisateur à partir des variables d'environnement `SUPERUSER_*`. Le suffixe `true` l'amène à exécuter sa configuration complète et à quitter avec un code de retour 0 pour revenir dans ce script (la convention propre au projet netbox-docker pour exécuter la configuration une fois par rôle de conteneur avant de lancer le processus réel de ce rôle), plutôt que de remplacer ce processus.
- **Worker RQ en arrière-plan** — `manage.py rqworker --with-scheduler` démarre en tant que processus en arrière-plan (`&`) avec une interception de signal (signal trap), puis le serveur Web est lancé en dernier via un `exec` en tant que PID 1. Il est co-implanté ici (plutôt que dans un service Cloud Run additionnel distinct) car les deux processus doivent partager cette image personnalisée et l'environnement de base de données/Redis/secrets injecté par la plateforme — le même modèle que celui utilisé ailleurs dans ce catalogue pour les processus worker co-implantés (par exemple, le worker Celery de Saleor, l'agent de Woodpecker).

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Netbox_Common` établit l'environnement NetBox de base afin que l'application démarre correctement lors du premier déploiement :

- **Redis est obligatoire.** `REDIS_HOST` est résolu à partir de `redis_host`, de l'IP du serveur NFS ou de l'espace réservé d'exécution `$(NFS_SERVER_IP)`, dans cet ordre. `REDIS_SSL = "false"` par défaut.
- **`ALLOWED_HOSTS = "*"` et `CORS_ORIGIN_ALLOW_ALL = "true"`** — ouverts par défaut pour un premier déploiement sans intervention ; à restreindre via `environment_variables` dans le module d'application pour une instance de production durcie.
- **`CSRF_TRUSTED_ORIGINS`** est défini à partir de la variable `service_url` de l'appelant — `Netbox_CloudRun` et `Netbox_GKE` calculent tous deux cette valeur à partir de l'URL de service réelle prévue (le hachage de portée d'application + le numéro de projet sur Cloud Run ; l'URL de service du cluster interne sur GKE), et non à partir du préfixe de ressource propre au locataire (tenant), ce qui générerait une URL pour un service inexistant et rejeter y compris la connexion avec une erreur CSRF.
- **`TIME_ZONE`** — défini à partir de `time_zone` (par défaut `UTC`).
- **Compte administrateur initial** — `SUPERUSER_NAME`/`SUPERUSER_EMAIL` provenant de `admin_user`/`admin_email` (par défaut `admin`/`admin@example.com`) ; `SUPERUSER_PASSWORD` est injecté en tant que référence de secret Secret Manager.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `/login/` — la page de connexion publique et non authentifiée de NetBox, qui ne répond qu'une fois que le serveur est entièrement initialisé et connecté à PostgreSQL. `/api/status/` n'est délibérément **pas** utilisé, car il nécessite une authentification et échouerait à chaque sonde de santé de la plateforme.

- Sonde de démarrage (startup probe) : HTTP `/login/`, délai initial de 60 secondes, seuil d'échec de 60 (pour s'adapter aux migrations du premier démarrage).
- Sonde de vivacité (liveness probe) : HTTP `/login/`, délai initial de 60 secondes, seuil d'échec de 3.

---

## 7. Stockage objet {#7-object-storage}

Un bucket **Cloud Storage** `media` dédié est déclaré ici et monté via GCS Fuse sur le véritable emplacement `MEDIA_ROOT` de NetBox, à savoir `/etc/netbox/media` (confirmé actif via `manage.py shell` ; et **non** l'emplacement `/opt/netbox/netbox/media` qui semble plus évident, mais qui ne correspond pas à l'endroit où NetBox écrit ses fichiers téléversés). Il s'agit délibérément de l'unique stockage persistant pour les images d'appareils/de baies et les pièces jointes — si vous vous trompez de chemin de montage, les fichiers téléversés s'écrivent sur le système de fichiers éphémère du conteneur à la place : ils se relisent immédiatement (via le même système de fichiers local), ne générant aucune erreur visible, mais n'atteignent jamais GCS et sont perdus à chaque redémarrage.

Options de montage : `implicit-dirs`, `stat-cache-ttl=60s`, `type-cache-ttl=60s`, `uid=0`, `gid=0`, `file-mode=0664`, `dir-mode=0775`. L'association `uid=0`/`gid=0` correspond au conteneur NetBox s'exécutant en tant que root (l'image officielle ne définit aucun `USER`). Sur **Cloud Run**, c'est presque une opération sans effet — l'intégration GCS Fuse de la plateforme applique déjà `uid:1000/gid:1000` par défaut, et root peut écrire dans les fichiers de n'importe quel propriétaire de toute façon. Sur **GKE**, le pilote CSI GCS Fuse n'a pas d'équivalent par défaut, c'est donc cet épinglage explicite qui rend le montage inscriptible.

```bash
gcloud storage buckets list --project "$PROJECT"
```

Le nom du bucket est calculé sous la forme `gcs-${application_name}${tenant_resource_prefix}-media`, en utilisant le préfixe **exclusif au locataire** (correspondant au propre hachage du module `deployment_id`) pour s'aligner sur ce que le socle crée réellement.

---

Pour la configuration spécifique à NetBox et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Netbox_GKE](Netbox_GKE.md)** et **[Netbox_CloudRun](Netbox_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [NetBox sur Google Cloud Run](Netbox_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [NetBox sur GKE Autopilot](Netbox_GKE.md) — cette configuration déployée sur GKE.
