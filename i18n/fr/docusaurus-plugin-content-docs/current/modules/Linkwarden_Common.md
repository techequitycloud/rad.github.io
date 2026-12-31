---
title: "Linkwarden Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Linkwarden — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Linkwarden_Common.md @ 2ea88681 sha256:ca684c1ebdb5 -->

# Linkwarden Common — Configuration d'application partagée {#linkwarden-common--shared-application-configuration}

`Linkwarden_Common` est la **couche application partagée** pour Linkwarden. Elle n'est
pas déployée seule ; elle fournit à la place la configuration
spécifique à Linkwarden sur laquelle s'appuient à la fois [Linkwarden_GKE](Linkwarden_GKE.md) et
[Linkwarden_CloudRun](Linkwarden_CloudRun.md), afin que les deux variantes de plateforme
se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent
jamais directement cette couche — elle ne possède aucune entrée d'UI de déploiement — mais comprendre
ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Linkwarden, consultez les guides
de plateforme ([Linkwarden_GKE](Linkwarden_GKE.md),
[Linkwarden_CloudRun](Linkwarden_CloudRun.md)) et les guides du socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Linkwarden_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `NEXTAUTH_SECRET` (50 caractères) et le stocke dans **Secret Manager** | Injecté automatiquement en tant que variable d'environnement secrète ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe l'image officielle `ghcr.io/linkwarden/linkwarden` avec un entrypoint cloud ; build via Cloud Build | Sortie `container_image` du déploiement de plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job du premier apply (`db-init`) qui crée le rôle, la base de données et accorde les privilèges | Sortie `initialization_jobs` |
| Migrations de schéma | Délègue au propre `CMD` de l'image, qui exécute `prisma migrate deploy` à chaque démarrage de conteneur | § Application Behaviour dans les guides de plateforme |
| Stockage objet | Déclare un bucket **Cloud Storage**, monté par les modules Application à l'emplacement `/data/data` (chemin résolu `STORAGE_FOLDER` de Linkwarden) | Sortie `storage_buckets` |
| Paramètres de base | Configure l'environnement Linkwarden de base : télémétrie désactivée, taille du lot d'archivage, activation du navigateur | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la sonde par défaut ciblant `/` (pas de point de terminaison de santé dédié confirmé) | § Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est
jamais défini en clair et ne doit jamais être modifié après le premier déploiement :

- **`NEXTAUTH_SECRET`** — une chaîne aléatoire de 50 caractères
  (`secret-<prefix>-linkwarden-nextauth-secret`). Signe les JWT
  de session Next.js. Une rotation de ce secret après le premier démarrage invalide immédiatement
  toutes les sessions actives, forçant tous les utilisateurs à se reconnecter.

**Le premier compte est créé avant que le site ne soit public.** Sur un site sans aucun compte, le script de
démarrage crée l'administrateur `admin_username` (par défaut `siteadmin`) avec le mot de passe généré
provenant du secret Secret Manager se terminant par `-admin-password`. Les comptes existants ne sont jamais modifiés ;
s'ils ne peuvent pas être lus, le serveur web ne démarre pas. L'inscription est fermée sur un nouveau site ; un
site existant conserve son paramètre. L'entrée `registration` détermine le comportement : `auto`, `open` ou `closed`. L'administrateur
ajoute des personnes dans la gestion des utilisateurs.

Récupérez le secret après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~nextauth-secret"

# Read the secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ;
le nom de son secret est indiqué dans les sorties du déploiement de la plateforme
(`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé
et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Linkwarden nécessite **PostgreSQL** (ce module fixe **PostgreSQL 15**) ; le
moteur est figé et MySQL ou d'autres moteurs ne sont pas pris en charge — le schéma Prisma
de Linkwarden intègre en dur `provider = "postgresql"`. Lors du premier déploiement,
un job unique (`db-init`) s'exécute en utilisant `postgres:15-alpine` et de manière idempotente :

1. Détecte le socket Unix du proxy d'authentification Cloud SQL (ou l'hôte en IP privée) et l'associe
   pour l'accès `psql`,
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour) le rôle applicatif (`linkwarden`) avec
   `LOGIN CREATEDB` et le mot de passe généré,
4. Crée la base de données applicative (`linkwarden`) si elle n'existe pas,
5. Accorde tous les privilèges sur la base de données et le schéma `public` (PostgreSQL
   15 n'accorde plus `CREATE` sur `public` par défaut),
6. Signale au proxy d'authentification Cloud SQL de s'arrêter proprement afin que le pod du job se termine.

`db-init` crée uniquement le rôle et la base de données — il ne crée **pas** les tables.
Linkwarden exécute ses propres migrations de schéma (`prisma migrate deploy`) à chaque
démarrage de conteneur (faisant partie du propre `CMD` de l'image de base), de sorte que le
schéma est créé et maintenu à jour par l'application elle-même, et non par un job de migration
séparé. Le job peut être relancé sans risque.

Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur figurent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

L'image personnalisée est un enrobage léger `FROM ghcr.io/linkwarden/linkwarden:<tag>`.
Le tag de base est contrôlé par l'argument de build `LINKWARDEN_VERSION`, qui est
spécifique à l'application (**et non** le `APP_VERSION` générique que le socle injecte) —
Linkwarden publie véritablement un tag `latest` en amont, aucun repli sur une version épinglée
n'est donc nécessaire. L'enrobage ajoute un entrypoint cloud (`entrypoint.sh`) qui
s'exécute avant le démarrage propre de l'image de base :

- **Compose `DATABASE_URL`** — Le client Prisma de Linkwarden lit un unique
  DSN d'autorité d'URL, et le mot de passe de la base de données est une valeur Secret Manager d'exécution
  qui ne peut pas être interpolée dans une URL au moment du plan. Le chemin d'un répertoire de socket Unix
  Cloud SQL contient des deux-points qui cassent l'analyse de l'autorité de l'URL, l'entrypoint ne le place donc
  délibérément jamais dans l'URL — il se connecte toujours via l'adresse `DB_IP` injectée, en se ramifiant
  uniquement selon que cet hôte résolu est une boucle locale (loopback) :
  - `127.0.0.1`/`localhost` (le sidecar du proxy d'authentification GKE) → `sslmode=disable`,
  - toute autre adresse (l'IP privée réelle de Cloud SQL, sur Cloud Run) →
    `sslmode=require` (Cloud SQL rejette le TCP en IP privée non chiffré).
- **Définit `BASE_URL`** sur l'adresse propre du site, pour les liens dans les e-mails de Linkwarden. Une valeur
  personnelle dans `environment_variables` a la priorité.
- **Dérive `NEXTAUTH_URL`** — ajoute le suffixe `/api/v1/auth` requis
  au `CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL` déjà résolu que
  le socle injecte au démarrage du conteneur (jamais un modèle `$(VAR)` littéral,
  que Cloud Run transmet sans l'étendre).
- **Définit `PORT` (3000, si non défini) et `HOSTNAME` (`0.0.0.0`)**.
- **Transmet le relais au CMD propre de l'image de base** — `prisma migrate deploy`
  suivi de `concurrently` exécutant à la fois le serveur web Next.js
  (`next start`) et le worker d'archivage en arrière-plan (`worker.ts`) côte à côte
  dans le même conteneur. Ce CMD est redéclaré mot pour mot dans le Dockerfile, car la déclaration d'un
  `ENTRYPOINT` personnalisé supprime le `CMD` hérité de l'image de base
  (confirmé via `docker inspect`).

Étant donné que l'entrypoint et le Dockerfile sont intégrés dans l'image, toute modification de ceux-ci
nécessite un nouveau build de l'image ; le script `db-init` est monté au moment du apply
et prend effet dès le apply suivant sans nécessiter de nouveau build.

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

`Linkwarden_Common` établit l'environnement Linkwarden de base afin que
l'application démarre correctement lors du premier lancement :

- **Port** — Linkwarden (Next.js) écoute sur `3000` ; `EXPOSE 3000` dans
  l'image.
- **Télémétrie** — `NEXT_TELEMETRY_DISABLED = "1"`.
- **Worker d'archivage** — le worker en arrière-plan (exécuté via `concurrently`
  aux côtés du serveur web) interroge directement PostgreSQL et traite les liens en file d'attente
  par lots (`ARCHIVE_TAKE_COUNT`, par défaut `5`) — il n'y a pas de dépendance externe à une file d'attente
  ou à Redis.
- **Chrome sans interface graphique (Headless Chrome)** — inclus dans l'image (Playwright,
  `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`) pour l'archivage de captures d'écran, PDF et pages monolithiques, s'exécutant
  DANS le même processus que le serveur web. `DISABLE_BROWSER`
  peut être défini pour ignorer toutes les tâches d'archivage dépendant du navigateur en tant que solution de repli
  si Chrome sans interface graphique se comporte mal dans un runtime cloisonné (sandboxé).

Ajustements spécifiques à la plateforme gérés par l'entrypoint :

- **Cloud Run** — `DATABASE_URL` se connecte via `DB_IP` (l'IP privée
  réelle de Cloud SQL) avec `sslmode=require` ; `NEXTAUTH_URL` est dérivé de
  `CLOUDRUN_SERVICE_URL`.
- **GKE** — `DATABASE_URL` se connecte via le sidecar du proxy d'authentification Cloud SQL sur
  `127.0.0.1` avec `sslmode=disable` ; `NEXTAUTH_URL` est dérivé de
  `GKE_SERVICE_URL`.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Linkwarden ne possède pas de point de terminaison de test de santé dédié confirmé, de sorte que les sondes par défaut
ciblent `/` avec une généreuse période de démarrage pour accommoder le démarrage à froid de Next.js
ainsi que l'initialisation de Chrome sans interface graphique / Playwright lors de la première requête.

- **Cloud Run** utilise une sonde HTTP ciblant `/` avec une longue fenêtre
  de seuil d'échec.
- **GKE** utilise des sondes de démarrage / de vivacité HTTP ciblant le même chemin ; le seuil
  d'échec étendu de la sonde de démarrage couvre les migrations Prisma du premier démarrage ainsi que l'initialisation de Chrome.

---

## 7. Stockage objet {#7-object-storage}

Un bucket **Cloud Storage** dédié est déclaré ici et provisionné par le
socle, qui accorde également l'accès au compte de service de la charge de travail. Les modules Application
(`Linkwarden_CloudRun`/`Linkwarden_GKE`) le montent en tant que volume GCS
Fuse à l'emplacement `/data/data` par défaut — le chemin vers lequel le propre code de stockage
de Linkwarden résout `STORAGE_FOLDER` (vérifié par rapport à la sortie compilée de l'image construite :
`path.join(process.cwd(), "../..", STORAGE_FOLDER)`, vers lequel
les processus web et worker résolvent tous deux la même racine `/data` bien qu'ils s'exécutent
à partir de répertoires de travail différents). Listez le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Linkwarden destinée à l'utilisateur (variables par groupe, sorties et méthode pour explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Linkwarden_GKE](Linkwarden_GKE.md)** et
**[Linkwarden_CloudRun](Linkwarden_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Linkwarden sur Google Cloud Run](Linkwarden_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Linkwarden sur GKE Autopilot](Linkwarden_GKE.md) — cette configuration déployée sur GKE.
