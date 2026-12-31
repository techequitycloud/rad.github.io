---
title: "Monica Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Monica — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Monica_Common.md @ 2ea88681 sha256:62153be28536 -->

# Monica Common — Configuration d'application partagée {#monica-common--shared-application-configuration}

`Monica_Common` est la **couche applicative partagée** de Monica. Elle n'est pas déployée seule ; à la place, elle fournit la configuration spécifique à Monica sur laquelle s'appuient [Monica_GKE](Monica_GKE.md) et [Monica_CloudRun](Monica_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface utilisateur de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Monica, consultez les guides de plateforme ([Monica_GKE](Monica_GKE.md), [Monica_CloudRun](Monica_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Monica_Common | Où cela apparaît |
|---|---|---|
| Secret cryptographique | Génère la clé Laravel `APP_KEY` (`base64:` + 32 octets aléatoires) et la stocke dans **Secret Manager** | Injecté automatiquement sous forme de `APP_KEY` ; récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Récupère directement l'**image officielle Apache `monica:<version>`** depuis Docker Hub — préconstruite, aucune étape Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** comme moteur par défaut | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage objets | Déclare le bucket de téléversements **Cloud Storage** (`monica-uploads`) | Sortie `storage_buckets` |
| Paramètres de base | Définit la base des variables d'environnement natives de Laravel : `DB_CONNECTION`, `DB_PORT`, `APP_URL` et le mappage de noms d'environnement `DB_USERNAME`/`DB_PASSWORD`/`DB_DATABASE` | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Déclare sa propre sonde de démarrage TCP par défaut (ciblant `/`) et sa sonde de vivacité HTTP (ciblant `/status`), mais les deux variantes de plateforme remplacent cette valeur par défaut — voir §6 | §Observability dans les guides de plateforme |

---

## 2. Secret cryptographique dans Secret Manager {#2-cryptographic-secret-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini en clair et ne doit jamais être modifié après le premier déploiement :

- **`APP_KEY`** — Monica est une application Laravel et nécessite une `APP_KEY` de la forme `base64:<base64 of 32 random bytes>`. `Monica_Common` génère 32 octets aléatoires, les encode en base64 et stocke la valeur préfixée par `base64:` dans le secret `secret-<resource-prefix>-monica-app-key`. Laravel utilise cette clé pour le chiffrement AES-256-CBC de toutes les colonnes de base de données chiffrées et pour la signature des cookies/sessions. **La faire pivoter après le premier démarrage corrompt définitivement chaque champ chiffré** (et invalide toutes les sessions) — le texte chiffré ne peut pas être déchiffré avec une nouvelle clé.

Récupérez le secret après le déploiement :

```bash
# List the APP_KEY secret for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~monica-app-key"

# Read the secret value:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Monica nécessite **MySQL** ; `Monica_Common` fixe le moteur à `database_type = "MYSQL_8_0"`. Lors du premier déploiement, un job unique (`db-init`) s'exécute à l'aide de `mysql:8.0-debian` et procède de manière idempotente :

1. Localise la connexion Cloud SQL — la socket Unix Auth Proxy sous `/cloudsql` lorsqu'un volume de socket est monté, sinon en TCP via l'adresse IP privée de l'instance (`DB_IP`),
2. Attend que le port MySQL `3306` soit joignable (chemin TCP),
3. Crée (ou réaligne le mot de passe de) l'utilisateur de l'application (`CREATE USER IF NOT EXISTS … / ALTER USER …`),
4. Crée la base de données de l'application (`CREATE DATABASE IF NOT EXISTS`),
5. Accorde tous les privilèges sur la base de données à l'utilisateur de l'application,
6. Vérifie que l'utilisateur de l'application peut réellement se connecter (détecte rapidement les incompatibilités de mot de passe/privilèges et préchauffe le cache d'authentification MySQL 8 `caching_sha2_password`),
7. Signale au sidecar Cloud SQL Auth Proxy de s'arrêter proprement (via le point de terminaison d'administration `quitquitquit`) afin que le job se termine proprement.

Le job peut être relancé en toute sécurité (`execute_on_apply = true`, `max_retries = 3`). **Il n'y a pas de job de migration séparé** — le point d'entrée de l'image officielle de Monica exécute `php artisan migrate --force` automatiquement au démarrage du conteneur, de sorte que le schéma est créé et mis à niveau au premier démarrage une fois que `db-init` a provisionné la base de données et l'utilisateur.

Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs figurent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur {#4-container-image}

Monica est déployée à partir de **l'image amont officielle** — `monica:<application_version>` (la variante Apache) extraite directement de la bibliothèque Docker Hub. La source de l'image est `prebuilt` (`image_source = "prebuilt"`), il n'y a donc **aucune étape Cloud Build et aucun point d'entrée personnalisé** ; la plateforme exécute l'image de l'éditeur telle quelle. La variante Apache sert l'application sur le **port 80** et exécute `php artisan migrate --force` au démarrage du conteneur.

L'image étant préconstruite, la variante de plateforme doit transmettre `container_image_source = "prebuilt"` au socle (qui par défaut utilise `custom` et pointerait le service vers un chemin Artifact Registry non construit). C'est ce que font à la fois `Monica_CloudRun` et `Monica_GKE`.

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

Monica est une application Laravel et lit les variables d'environnement **natives de Laravel**. `Monica_Common` définit la configuration statique non dérivée et s'appuie sur le mappage `db_*_env_var_name` de la variante de plateforme pour les valeurs propres au déploiement :

- **`DB_CONNECTION = "mysql"`** et **`DB_PORT = "3306"`** — sélectionnent le pilote MySQL et le port.
- **`DB_USERNAME` / `DB_PASSWORD` / `DB_DATABASE`** — le socle les injecte à partir du rôle, de la base de données et du mot de passe généré associés au tenant, car la variante `main.tf` définit `db_user_env_var_name = "DB_USERNAME"`, `db_password_env_var_name = "DB_PASSWORD"` et `db_name_env_var_name = "DB_DATABASE"`. Ne codez jamais les noms courts en dur — le rôle et la base de données réels sont préfixés par le tenant.
- **`DB_HOST`** — le socle injecte l'IP privée Cloud SQL sur Cloud Run, et `Monica_GKE` la remplace par `127.0.0.1` (le sidecar Cloud SQL Auth Proxy). MySQL sur le chemin TCP avec IP privée ne nécessite pas de SSL (le modèle SnipeIT/Matomo).
- **`APP_URL`** — défini sur l'URL publique prévue du service afin que Laravel construise des liens absolus corrects et que la redirection `/` → configuration/inscription se résolve sur le bon hôte.
- **`REDIS_HOST` / `REDIS_PORT`** — ajoutés uniquement lorsque `enable_redis = true` ; lorsque l'hôte est laissé vide, le socle injecte l'IP de la machine virtuelle du serveur NFS (qui héberge également Redis).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

La variable `liveness_probe` de `Monica_Common` pointe par défaut vers le point de terminaison de santé JSON non authentifié de Monica à l'adresse `/status`. Cependant, **cette valeur par défaut est du code mort en pratique** : `Monica_CloudRun` et `Monica_GKE` déclarent toutes deux leurs propres variables `startup_probe`/`liveness_probe` (chacune ayant par défaut `path = "/"`) et les transmettent à `Monica_Common` à chaque appel, de sorte que la valeur par défaut `/status` n'est jamais réellement appliquée par l'une ou l'autre variante déployée. Ce qui est effectivement déployé est :

- **Sonde de démarrage (startup probe)** — **TCP** sur `/` (écoute du port) avec un `failure_threshold` généreux pour que le démarrage d'Apache au premier lancement et `php artisan migrate --force` aient le temps de se terminer avant que le trafic ne soit acheminé.
- **Sonde de vivacité (liveness probe)** — **HTTP** `GET /` (page d'accueil de Monica, renvoie HTTP 200 sans authentification), avec un délai initial long afin qu'une première migration lente ne déclenche pas de boucle de redémarrage.

---

## 7. Stockage objets {#7-object-storage}

Un bucket **Cloud Storage** dédié (suffixe `monica-uploads`) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Il contient les fichiers téléversés par Monica (photos de contacts, documents, avatars). Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Monica et orientée utilisateur (variables par groupe, sorties et exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Monica_GKE](Monica_GKE.md)** et **[Monica_CloudRun](Monica_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Monica sur Google Cloud Run](Monica_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Monica sur GKE Autopilot](Monica_GKE.md) — cette configuration déployée sur GKE.
