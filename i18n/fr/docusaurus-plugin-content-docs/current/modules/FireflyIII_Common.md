---
title: "Firefly III Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Firefly III — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/FireflyIII_Common.md @ 2ea88681 sha256:8d5c8e6cedb7 -->

# Firefly III Common — Configuration partagée de l'application {#firefly-iii-common--shared-application-configuration}

`FireflyIII_Common` est la **couche application partagée** pour Firefly III. Elle n'est pas déployée de manière isolée ; elle fournit plutôt la configuration spécifique à Firefly III sur laquelle s'appuient [FireflyIII_GKE](FireflyIII_GKE.md) et [FireflyIII_CloudRun](FireflyIII_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Firefly III, consultez les guides de plateforme ([FireflyIII_GKE](FireflyIII_GKE.md), [FireflyIII_CloudRun](FireflyIII_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par FireflyIII_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère le `APP_KEY` Laravel (`base64:<44-char base64>`) ainsi qu'un `STATIC_CRON_TOKEN` de 32 caractères et les stocke dans **Secret Manager** | Injecté automatiquement en tant que `APP_KEY` / `STATIC_CRON_TOKEN` ; récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Utilise directement l'image officielle préconstruite `fireflyiii/core:<version>` — pas de Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** (`DB_CONNECTION = pgsql`) comme unique moteur | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement (`db-init`) qui crée le rôle, la base de données et les privilèges | Sortie `initialization_jobs` |
| Stockage objets | Déclare le bucket de téléversements **Cloud Storage** | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement de base de Firefly III : connexion, mode SSL, proxies de confiance, URL de l'application, environnement | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de démarrage (TCP) / de vivacité (`/health`) par défaut | § Observabilité dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais définis en texte clair et ne doivent jamais être modifiés après le premier déploiement :

- **`APP_KEY`** — la clé d'application Laravel, générée sous la forme `"base64:${base64encode(<32 random bytes>)}"` (une chaîne base64 de 44 caractères après le préfixe `base64:`), ce qui correspond exactement à ce qu'attend le chiffre AES-256-CBC de Laravel. Firefly III l'utilise pour chiffrer les champs sensibles au repos. **La faire pivoter après le premier démarrage rendrait illisible les données précédemment chiffrées** — elle est générée une seule fois et laissée intacte.
- **`STATIC_CRON_TOKEN`** — une chaîne alphanumérique aléatoire de 32 caractères. Elle authentifie l'endpoint cron de Firefly III (`GET /api/v1/cron/<STATIC_CRON_TOKEN>`) qui pilote les transactions récurrentes, les rappels de factures et les budgets automatiques. Le token **doit faire exactement 32 caractères**, sous peine de voir Firefly III rejeter la requête.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~app-key OR name~cron-token"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Firefly III requiert **PostgreSQL 15** ; le moteur est figé (`database_type = "POSTGRES_15"`, `DB_CONNECTION = "pgsql"`) et aucun autre moteur, tel que MySQL, n'est utilisé par ce module. Lors du premier déploiement, un job ponctuel (`db-init`) s'exécute en utilisant `postgres:15-alpine` et effectue de manière idempotente les actions suivantes :

1. Résout l'hôte de la base de données — une IP privée Cloud SQL (Cloud Run) ou `127.0.0.1` (le sidecar GKE Auth Proxy), avec un repli sur `DB_IP`,
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour) le rôle de l'application avec `LOGIN CREATEDB` et le mot de passe généré,
4. Crée la base de données de l'application si elle n'existe pas (possédée par `postgres`, étant donné que la connexion `postgres` de Cloud SQL ne peut pas `SET ROLE` s'attribuer aux rôles d'application),
5. Accorde `ALL PRIVILEGES` sur la base de données et `ALL ON SCHEMA public` au rôle de l'application, et transfère la propriété du schéma `public` (Postgres 15 n'accorde plus par défaut `CREATE` sur `public`).

Il n'y a **pas de job de migration séparé**. L'image `fireflyiii/core` exécute `php artisan migrate --force` et `firefly-iii:upgrade-database` au démarrage du conteneur, de sorte que le schéma est créé et mis à niveau au premier démarrage une fois que `db-init` a provisionné la base de données et le rôle. Le job `db-init` peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs figurent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur {#4-container-image}

Firefly III exécute directement l'image officielle préconstruite **`fireflyiii/core:<application_version>`** — `image_source = "prebuilt"`, sans étape Cloud Build et sans Dockerfile personnalisé. Le conteneur dessert l'application Laravel via **Apache sur le port 8080**. Les modules d'application transmettent `container_image_source` et `container_image` afin que le socle déploie cette image plutôt que de pointer le service vers un chemin Artifact Registry non construit.

L'image s'auto-migre au démarrage (`php artisan migrate --force` + `firefly-iii:upgrade-database`), de sorte qu'une mise à niveau de `application_version` applique les modifications de schéma au prochain démarrage sans nécessiter d'étape de migration distincte.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`FireflyIII_Common` établit l'environnement de base de Firefly III (Laravel) afin que l'application démarre correctement dès le premier lancement. Firefly III lit les variables de base de données natives de Laravel, le module d'application définit donc `db_name_env_var_name = "DB_DATABASE"`, `db_user_env_var_name = "DB_USERNAME"` et `db_password_env_var_name = "DB_PASSWORD"`, et le socle les alimente avec les noms de rôle/base de données liés au déploiement, aux côtés de `DB_HOST` et `DB_PORT` :

- **`DB_CONNECTION = "pgsql"`**, **`DB_PORT = "5432"`**.
- **`PGSQL_SSL_MODE`** — le sslmode libpq/PDO. `"require"` sur **Cloud Run** (TCP en IP privée vers Cloud SQL, qui rejette le texte en clair) ; `"prefer"` sur **GKE** (la boucle locale du sidecar Cloud SQL Auth Proxy est en texte clair, le TLS est donc négocié mais non requis).
- **`DB_HOST`** — l'IP privée Cloud SQL sur Cloud Run ; `127.0.0.1` sur GKE (le sidecar proxy).
- **`TRUSTED_PROXIES`** — défini au démarrage du conteneur : les équilibreurs de charge de Google, l'adresse interne de Cloud Run et l'adresse publique du site lui-même. Firefly III bloque une adresse après plusieurs mots de passe incorrects, il doit donc voir la véritable adresse de chaque visiteur. Une valeur dans `environment_variables` est conservée.
- **`APP_ENV = "production"`**.
- **`APP_URL`** — défini sur l'URL du service estimée sur Cloud Run (via `service_url`) ; sur GKE, il revient à l'opérateur de configurer le véritable hôte du navigateur via `application_domains` / `APP_URL`.

Ajustements spécifiques à la plateforme gérés ici :

- **Cloud Run** définit `APP_URL` à partir de l'URL du service `run.app` estimée au moment du plan et se connecte à Cloud SQL via TCP en IP privée avec `sslmode=require`.
- **GKE** surcharge `DB_HOST = 127.0.0.1` (le sidecar Auth Proxy) et conserve `sslmode=prefer` ; l'opérateur définit `APP_URL` sur l'URL du LoadBalancer ou du domaine personnalisé une fois l'IP externe connue.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

- **Démarrage (Startup)** : utilise une sonde **TCP** sur le port 8080 (l'application est prête dès qu'Apache lie son port), évitant ainsi les problèmes de redirection/authentification sur un chemin HTTP pendant le démarrage.
- **Vivacité (Liveness)** : cible l'endpoint non authentifié `/health` de Firefly III, qui renvoie un code HTTP 200 sans nécessiter de connexion — un signal de bonne santé qui ne requiert pas de session. Un délai initial généreux permet d'accommoder les migrations de schéma qui s'exécutent au premier démarrage.

---

## 7. Stockage objets {#7-object-storage}

Un bucket de téléversements **Cloud Storage** dédié (`fireflyiii-uploads`) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Sur GKE et Cloud Run, le répertoire des pièces jointes et d'exécution de Firefly III est également adossé au montage NFS (Filestore) optionnel situé à `/var/lib/fireflyiii`. Listez le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

## 8. Premier lancement {#8-first-run}

En l'absence d'utilisateurs, Firefly III permet au premier visiteur qui s'inscrit de devenir le propriétaire. Le job `firefly-prepare` crée par conséquent le propriétaire avant que le site ne soit public, et le site ne démarre pas tant qu'il n'y a aucun utilisateur. Les tokens d'accès personnel de Firefly III (pour son API REST et l'outil compagnon Data Importer) sont créés depuis l'application en cours d'exécution — ils sont distincts de la ressource `STATIC_CRON_TOKEN` de la plateforme.

---

Pour la configuration spécifique à Firefly III orientée utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[FireflyIII_GKE](FireflyIII_GKE.md)** et **[FireflyIII_CloudRun](FireflyIII_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Firefly III sur Google Cloud Run](FireflyIII_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Firefly III sur GKE Autopilot](FireflyIII_GKE.md) — cette configuration déployée sur GKE.
