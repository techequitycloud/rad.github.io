---
title: "WriteFreely Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module WriteFreely — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/WriteFreely_Common.md @ 2ea88681 sha256:812b6af032d5 -->

# WriteFreely Common — Configuration partagée de l'application {#writefreely-common--shared-application-configuration}

`WriteFreely_Common` est la **couche application partagée** pour WriteFreely. Elle n'est pas déployée de manière isolée ; elle fournit plutôt la configuration spécifique à WriteFreely sur laquelle s'appuient à la fois [WriteFreely_GKE](WriteFreely_GKE.md) et [WriteFreely_CloudRun](WriteFreely_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède pas ses propres entrées d'interface de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut visibles dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement WriteFreely, consultez les guides de plateforme ([WriteFreely_GKE](WriteFreely_GKE.md), [WriteFreely_CloudRun](WriteFreely_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par WriteFreely_Common | Où cela apparaît |
|---|---|---|
| Clés cryptographiques | Génère trois fichiers de clés **AES-256 (32 octets)** — `cookies_auth`, `cookies_enc`, `email` — et les stocke dans **Secret Manager** au format base64 | Injectées en tant que `WF_KEY_COOKIES_AUTH` / `WF_KEY_COOKIES_ENC` / `WF_KEY_EMAIL` ; récupérées via Secret Manager (voir ci-dessous) |
| Image de conteneur | Construit un **wrapper personnalisé léger** par-dessus l'image officielle `writeas/writefreely`, en ajoutant un point d'entrée de génération de configuration ; construit via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** (`database_type = MYSQL_8_0`) comme moteur | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Administrateur | Génère le mot de passe de l'administrateur, le stocke dans **Secret Manager** et définit le job `writefreely-first-admin` qui crée l'administrateur avant que le site ne soit public | Sorties `initialization_jobs` et `admin_password_secret` |
| Inscription fermée | Place nginx devant WriteFreely ; nginx refuse le formulaire d'inscription Web lorsque les inscriptions sont fermées | § Application behaviour dans les guides de plateforme |
| Initialisation du schéma | Le point d'entrée exécute `writefreely db init` à chaque démarrage pour créer les tables | § Application behaviour dans les guides de plateforme |
| Stockage objet | Déclare un bucket de données **Cloud Storage** (`writefreely-uploads`) | Sortie `storage_buckets` |
| Paramètres principaux | Génère `config.ini` à partir des variables `DB_*` injectées ; définit l'adresse de liaison, le port, l'hôte public, l'état des inscriptions | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la sonde de démarrage TCP par défaut et la sonde de vivacité HTTP `/` | § Observability dans les guides de plateforme |

---

## 2. Clés cryptographiques dans Secret Manager {#2-cryptographic-keys-in-secret-manager}

WriteFreely refuse de démarrer sans ses trois fichiers de clés AES-256 (brutes de 32 octets chacun, écrits dans `keys/cookies_auth.aes256`, `keys/cookies_enc.aes256` et `keys/email.aes256`). Si l'application était laissée à `writefreely keys generate`, elle générerait de *nouvelles clés aléatoires à chaque démarrage de conteneur* — ce qui invalide toutes les sessions au redémarrage et, pire encore, perturbe tout déploiement multi-instance (chaque instance signerait les cookies avec une clé différente, de sorte qu'un cookie émis par l'instance A est rejeté par l'instance B, provoquant une boucle de connexion).

`WriteFreely_Common` génère par conséquent les trois clés **une seule fois** au moment du plan (en tant que ressources `random_id` avec `byte_length = 32`, encodées en base64), les stocke dans Secret Manager et les injecte en tant que variables d'environnement secrètes. Le point d'entrée décode chacune d'elles en base64 dans le répertoire `keys/` avant de démarrer le serveur :

- **`WF_KEY_COOKIES_AUTH`** → `keys/cookies_auth.aes256` — authentifie (signe) les cookies de session.
- **`WF_KEY_COOKIES_ENC`** → `keys/cookies_enc.aes256` — chiffre les charges utiles des cookies de session.
- **`WF_KEY_EMAIL`** → `keys/email.aes256` — chiffre les adresses e-mail stockées.

Les trois secrets de Secret Manager se nomment :

```
secret-<resource-prefix>-writefreely-cookies-auth
secret-<resource-prefix>-writefreely-cookies-enc
secret-<resource-prefix>-writefreely-email-key
```

Ces clés ne doivent **jamais** être pivotées après le premier déploiement — les faire pivoter déconnecte chaque utilisateur et rend les données d'e-mail précédemment chiffrées indéchiffrables. Un sous-module `cleanup_orphaned_secrets` efface tous les secrets obsolètes portant le même nom avant la (re)création, et une garde de 30 secondes `time_sleep` protège contre les problèmes de concurrence de cohérence de type read-after-write lorsque les valeurs sont consommées.

Récupérez les clés après le déploiement :

```bash
# List the WriteFreely key secrets (names include the resource prefix):
gcloud secrets list --project "$PROJECT" \
  --filter="name~cookies-auth OR name~cookies-enc OR name~email-key"

# Read a secret version (base64 of the raw 32-byte key):
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Image de conteneur et point d'entrée {#3-container-image-and-entrypoint}

L'image de base `writeas/writefreely` attend un fichier `config.ini` et des fichiers de clés pré-générés, et **ne dispose d'aucun mécanisme pour récupérer ses coordonnées de base de données à partir de l'environnement**. Étant donné que Cloud Run et GKE ne peuvent pas monter un fichier de configuration fourni par l'hôte, `WriteFreely_Common` intègre un wrapper léger (`Dockerfile` + `entrypoint.sh`) par-dessus l'image officielle et le construit avec Cloud Build (`image_source = "custom"`).

Le Dockerfile dérive son tag de base d'un ARG de build **spécifique à l'application**, `WRITEFREELY_VERSION` (par défaut `0.12.0`) — et *non* du générique `APP_VERSION`, que le socle injecte dans `build_args` et qui écraserait autrement la valeur par `latest`. `WriteFreely_Common` associe un `application_version` de `latest` au tag épinglé et reconnu comme valide avant de définir l'ARG, ce qui garantit une résolution déterministe de l'image de base.

Le point d'entrée de génération de configuration (`entrypoint.sh`, un script Alpine `/bin/sh`) s'exécute avant le binaire WriteFreely et effectue les opérations suivantes :

1. **Localise le binaire et la racine des ressources** — résout le binaire `writefreely` et le répertoire de travail qui contient réellement `templates/` (WriteFreely résout `templates/`, `static/`, `pages/`, `keys/` et `config.ini` par rapport au CWD).
2. **Génère `config.ini`** — écrit les sections `[server]`, `[database]` et `[app]` à partir des variables `DB_HOST` / `DB_PORT` / `DB_NAME` / `DB_USER` / `DB_PASSWORD` injectées par le socle et des paramètres `WF_*` (`WF_BIND`, `WF_PORT`, `WF_PUBLIC_URL`, `WF_SITE_NAME`, `WF_SITE_DESCRIPTION`, `WF_OPEN_REGISTRATION`). `[database] type = mysql` est fixe.
3. **Amorce les clés de chiffrement stables** — décode en base64 les variables d'environnement secrètes `WF_KEY_*` dans `keys/*.aes256` ; se replie sur la génération de clés éphémères uniquement si elles sont absentes.
4. **Initialise le schéma** — exécute `writefreely db init` (tolérant face aux erreurs « les tables existent déjà » afin que les redémarrages ne échouent pas).
5. **Crée l'administrateur, uniquement dans le job** — le job `writefreely-first-admin` exécute la même image avec `WF_FIRST_ADMIN = 1`. Le point d'entrée exécute ensuite la propre commande de WriteFreely pour créer l'administrateur, puis se termine. Un site qui possède un administrateur n'est pas modifié. Le mot de passe n'est pas affiché.
6. **Démarre nginx** — nginx écoute sur le port `0.0.0.0:8080` et transmet chaque requête à WriteFreely. Tant que l'inscription est fermée, il refuse `POST /auth/signup` avec `403`.
7. **Sert l'application** — `exec writefreely serve`, en écoutant uniquement sur `127.0.0.1:8081`.

L'hôte public utilisé pour les liens générés provient de `WF_PUBLIC_URL`, avec un repli sur `CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL` injectés par le socle.

---

## 4. Moteur de base de données et bootstrap {#4-database-engine-and-bootstrap}

WriteFreely est provisionné sur **Cloud SQL for MySQL 8.0** (`database_type =
MYSQL_8_0`) ; les noms par défaut de la base de données et de l'utilisateur sont tous deux `writefreely`. Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant `mysql:8.0-debian` et effectue de manière idempotente les actions suivantes :

1. Résout la connexion — privilégie la socket Unix Cloud SQL Auth Proxy sous `/cloudsql` lorsqu'elle est montée, sinon se replie sur TCP via `DB_IP` (IP privée),
2. Attend que le port MySQL 3306 soit accessible,
3. Crée (ou met à jour) l'utilisateur de l'application avec le mot de passe généré,
4. Crée la base de données de l'application si elle n'existe pas,
5. Accorde `ALL PRIVILEGES` sur la base de données à l'utilisateur de l'application (ce qui permet au propre `writefreely db init` de l'application de créer les tables au démarrage),
6. Vérifie que l'utilisateur de l'application peut s'authentifier (en remplissant le cache du serveur MySQL 8 `caching_sha2_password`), puis arrête proprement le sidecar Cloud SQL Proxy via `quitquitquit`.

Le job peut être relancé en toute sécurité (`CREATE ... IF NOT EXISTS`, `max_retries = 3`). Le schéma des *tables* en lui-même est créé par le point d'entrée de l'application (`writefreely db init`), et non par ce job. Un second job, `writefreely-first-admin`, s'exécute après `db-init` et crée l'administrateur (voir §5). Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties du déploiement de la plateforme.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`WriteFreely_Common` établit l'environnement WriteFreely de base afin que l'application démarre correctement au premier lancement :

- **Liaison et port** — `WF_BIND = "0.0.0.0"`, `WF_PORT = "8080"` (l'adresse et le port sur lesquels nginx écoute ; WriteFreely lui-même écoute sur l'adresse de boucle locale [loopback]) ; `DB_PORT = "3306"`.
- **Hôte public** — `WF_PUBLIC_URL` est défini sur l'URL de service prédite lorsqu'elle est connue, et le point d'entrée se replie sur les variables `CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL` injectées par le socle au moment de l'exécution — de sorte que les liens de fédération et les redirections utilisent le véritable hôte.
- **Inscription** — `open_registration = false` par défaut (remplaçable avec `WF_OPEN_REGISTRATION`), `single_user = false`, `max_blogs = 1`, `federation =
  false`, `public_stats = true`. WriteFreely lui-même (toutes les versions jusqu'à la 0.16.0) accepte toujours le formulaire d'inscription Web lorsque les inscriptions sont fermées, c'est pourquoi nginx dans l'image du module refuse `POST /auth/signup` avec `403` tant que les inscriptions sont fermées.
- **Administrateur** — le job `writefreely-first-admin` crée l'administrateur (`admin_username`, par défaut `siteadmin` ; `admin` et `administrator` sont réservés par WriteFreely et refusés) avec un mot de passe généré stocké dans Secret Manager sous la forme `secret-<resource-prefix>-writefreely-admin-password`. Les variantes de plateforme indiquent le nom du secret dans la sortie `admin_password_secret`. Connectez-vous sur `/login`. Un site qui possède un administrateur n'est pas modifié. Si vous modifiez le mot de passe dans WriteFreely par la suite, le secret ne correspondra plus.
- **Métadonnées du site** — `WF_SITE_NAME` (par défaut `WriteFreely`) et `WF_SITE_DESCRIPTION` (vide) peuvent être fournis via `environment_variables`.

Ajustements spécifiques à la plateforme gérés par les wrappers des variantes :

- **Cloud Run** se connecte à MySQL via **TCP sur IP privée** (`enable_cloudsql_volume =
  false`) ; Cloud SQL MySQL accepte le protocole TCP sur IP privée non chiffré, de sorte que `DB_HOST` correspond à l'IP privée de l'instance.
- **GKE** se connecte via le **sidecar Cloud SQL Auth Proxy** et remplace `DB_HOST = 127.0.0.1` (`enable_cloudsql_volume = true`).

> **Remarque — Restes de la structure WordPress.** WriteFreely est une application **Go** et n'utilise **ni** PHP ni Redis. Les variables `php_memory_limit`, `upload_max_filesize`, `post_max_size`, `enable_redis`, `redis_host` et `redis_port` sont héritées de la structure du module et ne sont **pas consommées** par WriteFreely ; leurs valeurs par défaut sont inertes pour cette application.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

WriteFreely sert sa page d'accueil à l'adresse `/` et y renvoie un code `200` une fois que le serveur est démarré et connecté à MySQL — il n'y a pas de point de terminaison `/health` dédié. Les valeurs par défaut reflètent ce comportement :

- **Sonde de démarrage (startup probe)** — **TCP** sur le port du conteneur (`type = "TCP"`, délai initial de 30 secondes, période de 15 secondes, seuil de 20 échecs ≈ 5 minutes) — la charge de travail devient prête (Ready) dès qu'elle lie le port 8080, indépendamment de la latence de la base de données au premier démarrage.
- **Sonde de vivacité (liveness probe)** — **HTTP** `GET /` (délai initial de 300 secondes, période de 60 secondes, seuil de 3 échecs) — redémarre le conteneur si la page d'accueil cesse de répondre.

---

## 7. Stockage objet {#7-object-storage}

Un bucket de données **Cloud Storage** dédié (suffixe de nom `writefreely-uploads`) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à WriteFreely destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[WriteFreely_GKE](WriteFreely_GKE.md)** et **[WriteFreely_CloudRun](WriteFreely_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [WriteFreely sur Google Cloud Run](WriteFreely_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [WriteFreely sur GKE Autopilot](WriteFreely_GKE.md) — cette configuration déployée sur GKE.
