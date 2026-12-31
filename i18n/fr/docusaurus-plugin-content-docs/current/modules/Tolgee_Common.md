---
title: "Tolgee Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Tolgee — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Tolgee_Common.md @ 2ea88681 sha256:bff44191dfa9 -->

# Tolgee Common — Configuration d'application partagée {#tolgee-common--shared-application-configuration}

`Tolgee_Common` est la **couche d'application partagée** pour Tolgee. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Tolgee sur laquelle s'appuient à la fois [Tolgee_GKE](Tolgee_GKE.md) et [Tolgee_CloudRun](Tolgee_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais cette couche directement — elle n'a pas ses propres entrées d'UI de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Tolgee, consultez les guides de plateforme ([Tolgee_GKE](Tolgee_GKE.md), [Tolgee_CloudRun](Tolgee_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Tolgee_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère le mot de passe administrateur initial (24 caractères) et le secret de signature JWT (64 caractères) et les stocke dans **Secret Manager** | Injectés automatiquement ; récupérables via Secret Manager (voir ci-dessous) |
| Image de conteneur | Build un wrapper personnalisé léger `FROM tolgee/tolgee:<version>` avec un point d'entrée cloud ; build via Cloud Build et mis en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Amorçage de la base de données | S'appuie sur l'élément `create-db-and-user.sh` du socle (pas de job d'init séparé) ; Tolgee migre automatiquement son schéma avec Liquibase au premier démarrage | §Database dans les guides de plateforme |
| Stockage objet | Déclare un bucket **Cloud Storage** pour le stockage de fichiers optionnel (captures d'écran/imports) | Sortie `storage_buckets` |
| Paramètres principaux | Définit `SERVER_PORT`, le nom d'utilisateur administrateur initial, l'authentification native et désactive le PostgreSQL intégré de Tolgee | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de disponibilité/démarrage/vivacité par défaut ciblant `/actuator/health` | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais définis en texte clair :

- **`TOLGEE_AUTHENTICATION_INITIAL_PASSWORD`** — un mot de passe aléatoire de 24 caractères pour le propriétaire de l'instance (compte `admin`) que Tolgee crée au premier démarrage à partir de `TOLGEE_AUTHENTICATION_INITIAL_USERNAME` / `_PASSWORD`. Récupérez-le pour vous connecter pour la première fois. L'ID du secret est `secret-<resource-prefix>-<application_name>-admin-password`.
- **`TOLGEE_AUTHENTICATION_JWT_SECRET`** — une chaîne aléatoire de 64 caractères utilisée pour signer tous les jetons de session utilisateur (Tolgee exige au moins 32 caractères). Elle est maintenue **stable** entre les redémarrages et les instances afin que les jetons émis restent valides. La faire pivoter après le premier démarrage invalide immédiatement chaque session active, obligeant tous les utilisateurs à se reconnecter. L'ID du secret est `secret-<resource-prefix>-<application_name>-jwt-secret`.

Les deux secrets sont exposés via la sortie `secret_ids` que chaque variante de plateforme connecte au conteneur en tant que `module_secret_env_vars`. Récupérez-les après le déploiement :

```bash
# List Tolgee secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~admin-password OR name~jwt-secret"

# Read the initial admin password:
gcloud secrets versions access latest \
  --secret="secret-<resource-prefix>-<app>-admin-password" --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et amorçage {#3-database-engine-and-bootstrap}

Tolgee nécessite **PostgreSQL 15** ; le moteur est fixé (`database_type = "POSTGRES_15"`) et MySQL ou d'autres moteurs ne sont pas pris en charge. Contrairement à la plupart des modules d'application, Tolgee n'embarque **pas** de job `db-init` par défaut. L'étape `create-db-and-user.sh` du socle App_CloudRun / App_GKE effectue déjà les actions suivantes :

1. Crée le rôle et la base de données PostgreSQL sous le nom `DB_USER` / `DB_NAME` délimité par locataire,
2. Définit le propriétaire de la base de données sur le rôle de l'application (en en faisant un membre de `pg_database_owner`, qui possède le schéma `public` sur Postgres 15+),
3. Exécute `GRANT ALL ON SCHEMA public TO <app_user>`.

Cela prépare entièrement la base de données, de sorte que les propres migrations **Liquibase** de Tolgee créent et font évoluer l'ensemble du schéma automatiquement au premier démarrage — il n'y a pas de job de migration séparé à exécuter. (Un `scripts/db-init.sh` autonome est présent pour référence/usage manuel mais n'est pas connecté à `initialization_jobs` par défaut.)

Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

Tolgee est une application **Spring Boot (Java)**. Le module build un **wrapper personnalisé léger** `FROM tolgee/tolgee:<version>` (via Cloud Build ; `enable_image_mirroring = true` met en miroir l'image de base dans Artifact Registry). Le wrapper intègre un point d'entrée cloud POSIX-`sh` (`entrypoint.sh`) qui s'exécute avant le propre lanceur `/app/cmd.sh` de Tolgee :

- **Assemble `SPRING_DATASOURCE_URL` sur TCP.** Le pilote JDBC PostgreSQL intégré de Tolgee **ne peut pas** se connecter via un socket Unix Cloud SQL (la même contrainte que Keycloak), le point d'entrée construit donc toujours une URL JDBC TCP à partir des variables injectées par le socle `DB_*` :
  - `DB_HOST` est un répertoire de sockets `/…` → bascule sur `DB_IP` (l'IP privée Cloud SQL) avec `sslmode=require`.
  - `DB_HOST` est `127.0.0.1` / `localhost` (boucle locale du proxy d'authentification GKE) → TCP simple, sans SSL (le proxy termine le TLS).
  - sinon (une IP privée) → TCP avec `sslmode=require` (Cloud SQL rejette le TCP IP privé non chiffré).
- **Définit les identifiants de manière discrète** — `SPRING_DATASOURCE_USERNAME` / `_PASSWORD` proviennent de `DB_USER` / `DB_PASSWORD`, aucun encodage d'URL n'est donc nécessaire.
- **Exporte `SERVER_PORT`** — Tolgee lit `SERVER_PORT` (Cloud Run réserve `PORT` et rejette une valeur fournie par l'utilisateur), le point d'entrée définit donc `SERVER_PORT=8080`.
- **Désactive le PostgreSQL intégré** — `TOLGEE_POSTGRES_AUTOSTART_ENABLED=false` force Tolgee à utiliser l'instance Cloud SQL externe plutôt que sa base de données intégrée.
- **Transmet le relais avec `exec`** — après avoir préparé l'environnement, il exécute (`exec`) textuellement le propre lanceur `/app/cmd.sh` de l'image en tant que PID 1.

Le point d'entrée et le Dockerfile étant intégrés dans l'image personnalisée, toute modification nécessite un nouveau build de l'image suivi d'un nouveau déploiement.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Tolgee_Common` établit l'environnement Tolgee de base afin que l'application démarre correctement au premier lancement :

- **Port** — `SERVER_PORT = "8080"` (écouteur HTTP Spring Boot de Tolgee).
- **DB intégrée** — `TOLGEE_POSTGRES_AUTOSTART_ENABLED = "false"` (utilise Cloud SQL externe).
- **Propriétaire initial** — `TOLGEE_AUTHENTICATION_INITIAL_USERNAME` (par défaut `admin@example.com`) ; le mot de passe correspondant est injecté depuis Secret Manager.
- **Authentification** — `TOLGEE_AUTHENTICATION_ENABLED = "true"` active l'authentification native par e-mail/mot de passe ; les opérateurs peuvent activer des fournisseurs supplémentaires (Google/OAuth2/SSO) après le déploiement.

Aucun Redis n'est configuré — Tolgee stocke tout l'état des traductions dans PostgreSQL.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent **`/actuator/health`** — l'endpoint Spring Boot Actuator de Tolgee, qui renvoie un `200` non authentifié uniquement une fois que les migrations Liquibase sont terminées et que l'application est entièrement initialisée. Une fenêtre de démarrage généreuse (délai initial de 60 secondes, jusqu'à 30 échecs à une période de 15 secondes) s'adapte aux migrations de schéma du premier démarrage sur une instance Cloud SQL fraîche.

---

## 7. Stockage objet {#7-object-storage}

Un unique bucket **Cloud Storage** (`name_suffix = "storage"`) est déclaré ici et provisionné par le socle, avec un accès accordé au compte de service de la charge de travail. Tolgee conserve les traductions et les métadonnées dans PostgreSQL ; ce bucket est destiné au stockage de fichiers **optionnel** (captures d'écran importées, artefacts d'importation) — montez-le via `gcs_volumes` ou pointez le stockage de fichiers compatible S3 de Tolgee vers celui-ci. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Tolgee et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Tolgee_GKE](Tolgee_GKE.md)** et **[Tolgee_CloudRun](Tolgee_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Tolgee sur Google Cloud Run](Tolgee_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Tolgee sur GKE Autopilot](Tolgee_GKE.md) — cette configuration déployée sur GKE.
