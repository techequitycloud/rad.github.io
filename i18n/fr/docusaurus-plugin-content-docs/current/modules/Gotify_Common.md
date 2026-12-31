---
title: "Gotify Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Gotify — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Gotify_Common.md @ 2ea88681 sha256:8db1dc289330 -->

# Gotify Common — Configuration d'application partagée {#gotify-common--shared-application-configuration}

`Gotify_Common` est la **couche application partagée** pour Gotify. Elle n'est pas déployée
de manière autonome ; elle fournit plutôt la configuration spécifique à Gotify sur laquelle
s'appuient à la fois [Gotify_GKE](Gotify_GKE.md) et [Gotify_CloudRun](Gotify_CloudRun.md), afin que
les deux variantes de la plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne
configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement —, mais
comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Gotify, consultez les guides de la plateforme
([Gotify_GKE](Gotify_GKE.md), [Gotify_CloudRun](Gotify_CloudRun.md)) et les guides du socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Gotify_Common | Où cela apparaît |
|---|---|---|
| Secret d'amorçage administrateur | Génère un mot de passe administrateur de 24 caractères et le stocke dans **Secret Manager** | Injecté en tant que `GOTIFY_DEFAULTUSER_PASS` ; récupéré via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe l'image officielle `ghcr.io/gotify/server` avec un entrypoint personnalisé ; effectue le build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme moteur (le mode SQLite de Gotify n'est pas utilisé) | §Database dans les guides de la plateforme |
| Amorçage de la base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données, le rôle et les privilèges | Sortie `initialization_jobs` |
| Stockage objet | Ne déclare **aucun** bucket — Gotify conserve tous les messages dans PostgreSQL | Sortie `storage_buckets` (vide) |
| Paramètres principaux | Définit l'environnement Gotify de base : dialecte/connexion de la base de données, port du serveur, utilisateur administrateur par défaut | Comportement de l'application dans les guides de la plateforme |
| Contrôles de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/health` | §Observability dans les guides de la plateforme |

---

## 2. Le secret administrateur dans Secret Manager {#2-the-admin-secret-in-secret-manager}

Un unique secret est généré automatiquement et stocké dans Secret Manager :

- **Mot de passe administrateur** — un mot de passe aléatoire de 24 caractères (sans caractères spéciaux, il est donc
  compatible avec les shells et les URL). Il est écrit dans un secret nommé
  `secret-<resource-prefix>-gotify-admin-password` et injecté dans le conteneur
  sous le nom de **`GOTIFY_DEFAULTUSER_PASS`**. Avec `GOTIFY_DEFAULTUSER_NAME=admin`
  (défini par l'entrypoint), Gotify crée le compte administrateur initial **uniquement lors de
  la première initialisation de la base de données**. Modifier le secret après le premier démarrage ne
  réinitialise pas le mot de passe administrateur — cela doit être fait dans l'interface de Gotify ou via l'API.

Récupérez le secret après le déploiement :

```bash
# List the admin-password secret for this deployment:
gcloud secrets list --project "$PROJECT" --filter="name~gotify-admin-password"

# Read it:
gcloud secrets versions access latest \
  --secret="secret-<resource-prefix>-gotify-admin-password" --project "$PROJECT"
```

Gotify ne possède pas de clé de chiffrement ou de secret JWT distinct — il authentifie les appelants avec
des **jetons d'application** et des **jetons client** qu'il génère et stocke dans ses propres
tables `users`/`applications`/`clients`. Ces jetons sont créés via l'interface utilisateur ou
l'API REST après la première connexion, et ne sont pas injectés par cette couche.

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son
secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour connaître le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et amorçage {#3-database-engine-and-bootstrap}

Gotify prend en charge soit un fichier SQLite intégré, soit un serveur PostgreSQL externe. Ce
module utilise toujours **PostgreSQL 15** sur Cloud SQL managé — le mode SQLite intégré
n'est jamais utilisé, aucun disque persistant n'est donc requis pour la base de données. Lors du premier
déploiement, un job unique (`db-init`) s'exécute à l'aide de `postgres:15-alpine` et,
de manière idempotente :

1. Détecte le socket Unix de Cloud SQL Auth Proxy et crée un lien symbolique pour l'accès `psql`,
2. Attend que PostgreSQL soit joignable (jusqu'à 60 essais),
3. Crée (ou met à jour le mot de passe de) le rôle de l'application,
4. Crée la base de données de l'application avec ce rôle comme propriétaire,
5. Donne tous les privilèges sur la base de données au rôle,
6. Signale à Cloud SQL Auth Proxy de s'arrêter proprement.

Gotify applique ensuite son **propre schéma** via l'auto-migration de GORM au premier démarrage
de l'application — il n'y a pas de job de migration distinct. Le job `db-init` peut être relancé en toute sécurité.
Examinez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

L'image personnalisée enrobe `ghcr.io/gotify/server:<version>` avec un entrypoint shell léger
(`gotify-entrypoint.sh`) qui s'exécute avant le démarrage du serveur Go. Comme Gotify
publie des tags numériques (par ex. `2.9.1`) et que le socle injecte `APP_VERSION` dans
les arguments de build, le Dockerfile utilise un argument de build **`GOTIFY_VERSION`** spécifique à l'application
(que le socle n'injecte pas) ; `application_version = "latest"` pointe vers l'image de base
épinglée `2.9.1` afin qu'un nouveau build ne résolve jamais un mauvais tag.

L'entrypoint :

- **Associe `DB_*` à `GOTIFY_DATABASE_*`** — la plateforme injecte les variables standard `DB_HOST`,
  `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` ; l'entrypoint définit
  `GOTIFY_DATABASE_DIALECT=postgres` et construit `GOTIFY_DATABASE_CONNECTION` en tant que
  DSN GORM `key=value` (`host=… port=… user=… password='…' dbname=… sslmode=disable`).
  Le pilote `lib/pq` accepte le **répertoire** du socket Cloud SQL Auth Proxy comme
  valeur `host=`, de sorte que le même mappage fonctionne sur Cloud Run (répertoire du socket) et sur GKE
  (`127.0.0.1` via le sidecar du proxy).
- **Attend l'endpoint de la base de données** — Gotify panique lors de sa première
  connexion refusée, donc sur un hôte TCP (sidecar proxy de GKE), l'entrypoint attend que
  le port s'ouvre avant de démarrer le serveur ; sur le chemin de socket de Cloud Run, il ignore l'attente.
- **Définit le port du serveur** — `GOTIFY_SERVER_PORT=80`.
- **Définit l'utilisateur administrateur par défaut** — `GOTIFY_DEFAULTUSER_NAME=admin` (le mot de passe
  provient du secret injecté `GOTIFY_DEFAULTUSER_PASS`).
- **Lance le serveur** — `exec /app/gotify-app` en tant que PID 1.

Les valeurs de variables d'environnement distinctes ne nécessitent pas d'encodage d'URL (seuls les DSN au format URL en ont besoin), de sorte que le mot de passe est
passé tel quel entre des guillemets simples ; `sslmode=disable` est correct car le socket
est local et l'Auth Proxy termine le TLS en amont.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Gotify_Common` établit l'environnement Gotify de base afin que l'application s'initialise
correctement au premier démarrage :

- **Base de données** — `GOTIFY_DATABASE_DIALECT = "postgres"` ; connexion assemblée à partir des
  variables injectées `DB_*` au moment de l'exécution.
- **Port** — `GOTIFY_SERVER_PORT = "80"` ; le conteneur écoute sur le port 80.
- **Administrateur par défaut** — `GOTIFY_DEFAULTUSER_NAME = "admin"` avec le
  `GOTIFY_DEFAULTUSER_PASS` généré, appliqué lors de la première initialisation uniquement.

Tout paramètre `GOTIFY_*` supplémentaire (période de ping du flux, limites de téléchargement, CORS, etc.)
peut être fourni via l'entrée `environment_variables` de la plateforme sans
modifier cette couche.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent **`/health`** — l'endpoint de santé public et non authentifié de Gotify,
qui renvoie `{"health":"green","database":"green"}` une fois que le serveur est
démarré et connecté à PostgreSQL. Une large fenêtre de démarrage (`initial_delay_seconds =
30`, `failure_threshold = 30`, `period_seconds = 10`) permet d'accueillir
l'auto-migration GORM qui s'exécute au premier démarrage sur une base de données fraîche.

- **Cloud Run** utilise des sondes HTTP de démarrage et de vivacité sur `/health`.
- **GKE** utilise des sondes HTTP de démarrage et de vivacité sur `/health` avec la même
  marge de tolérance.

L'API d'envoi REST (`/message`) et le WebSocket de réception (`/stream`) nécessitent tous deux un
jeton, ils ne sont donc pas utilisés pour les contrôles de santé.

---

## 7. Stockage objet {#7-object-storage}

Gotify stocke les messages, les applications et les jetons client dans PostgreSQL, par conséquent
**aucun bucket Cloud Storage n'est déclaré** ici (`storage_buckets` est vide). Le magasin
sur disque de Gotify pour les images d'application et les plugins téléchargés (`/app/data`) est conservé
par les variantes de la plateforme : un PVC de type bloc sur GKE et NFS sur Cloud Run, tous deux montés sur
`/app/data` par défaut.

---

Pour la configuration spécifique à Gotify et orientée utilisateur (variables par groupe, sorties et
comment explorer chaque service depuis la Console et la CLI), consultez les guides de la plateforme :
**[Gotify_GKE](Gotify_GKE.md)** et **[Gotify_CloudRun](Gotify_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Gotify on Google Cloud Run](Gotify_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Gotify on GKE Autopilot](Gotify_GKE.md) — cette configuration déployée sur GKE.
