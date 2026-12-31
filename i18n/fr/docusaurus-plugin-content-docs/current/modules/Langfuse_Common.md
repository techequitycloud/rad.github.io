---
title: "Langfuse Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Langfuse — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Langfuse_Common.md @ 2ea88681 sha256:9f0561bd479b -->

# Langfuse Common — Configuration d'application partagée {#langfuse-common--shared-application-configuration}

`Langfuse_Common` est la **couche application partagée** pour Langfuse. Elle n'est
pas déployée seule ; à la place, elle fournit la configuration spécifique à Langfuse sur laquelle
reposent à la fois [Langfuse_GKE](Langfuse_GKE.md) et
[Langfuse_CloudRun](Langfuse_CloudRun.md), afin que les deux variantes de plateforme
se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent
jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement — mais
comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut visibles dans la documentation
de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Langfuse, consultez les guides de
plateforme ([Langfuse_GKE](Langfuse_GKE.md),
[Langfuse_CloudRun](Langfuse_CloudRun.md)) et les guides de socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Langfuse_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `NEXTAUTH_SECRET` (50 caractères) et `SALT` (24 caractères), ainsi que le mot de passe de l'administrateur (24 caractères), et les stocke dans **Secret Manager** | Injectés automatiquement en tant que variables d'environnement secrètes ; récupérables via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe l'image officielle `langfuse/langfuse:2.95.11` (v2, Postgres uniquement) avec un point d'entrée cloud ; effectue le build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme le seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement (`db-init`) qui crée le rôle et la base de données et accorde les privilèges | Sortie `initialization_jobs` |
| Migrations de schémas | Délègue au démarrage propre de Langfuse, qui exécute `prisma migrate deploy` à chaque démarrage de conteneur | § Application Behaviour dans les guides de plateforme |
| Stockage objet | Déclare un bucket **Cloud Storage** | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement de base de Langfuse : télémétrie désactivée, inscriptions fermées sauf si `registration_open` est à true, un administrateur créé par Langfuse lors de son premier démarrage, port 3000 | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage / de vivacité (liveness) par défaut ciblant `/api/public/health` | § Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Trois secrets sont générés automatiquement et stockés dans Secret Manager. Ils ne sont jamais définis en
clair. Deux d'entre eux ne doivent jamais être modifiés après le premier déploiement :

- **`NEXTAUTH_SECRET`** — une chaîne aléatoire de 50 caractères, stockée sous
  `secret-<prefix>-langfuse-secret-key`. Signe les JWT de session NextAuth. Le faire pivoter
  après le premier démarrage invalide immédiatement toutes les sessions actives, obligeant tous les utilisateurs à se
  reconnecter.
- **`SALT`** — une chaîne aléatoire de 24 caractères, stockée sous
  `secret-<prefix>-langfuse-superuser-password`. Hache les clés d'API Langfuse avant qu'elles ne
  soient persistées. Le faire pivoter après le premier démarrage invalide définitivement chaque clé d'API existante ;
  les clients SDK utilisant ces clés reçoivent `401 Unauthorized` jusqu'à ce que de nouvelles clés soient générées.

Le nom du second secret est trompeur : il s'agit du sel pour les clés d'API, et non d'un mot de passe avec
lequel quiconque se connecte. Le nom est conservé car les sites existants possèdent ce secret.

Le troisième est le mot de passe de connexion de l'administrateur :

- **`LANGFUSE_INIT_USER_PASSWORD`** : une chaîne aléatoire de 24 caractères, stockée sous
  `secret-<prefix>-langfuse-admin-password` (sortie `admin_password_secret` des modules de
  plateforme). Langfuse le lit uniquement lors de la création du compte. Un mot de passe modifié ultérieurement dans
  Langfuse est conservé.

`NEXTAUTH_SECRET` et `SALT` sont **obligatoires**. Langfuse valide l'intégralité de son environnement avec zod au démarrage et
refuse de démarrer (`Invalid environment variables`) si l'un d'eux est absent — c'est la
cause la plus fréquente d'une révision Langfuse qui ne devient jamais Ready. Ils sont injectés
dans le conteneur de service en tant que variables d'environnement secrètes via la sortie `secret_ids` du module.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~secret-key OR name~superuser-password OR name~admin-password"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son
nom de secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Langfuse nécessite **PostgreSQL** ; ce module épingle **PostgreSQL 15**, le moteur est figé,
et MySQL ou d'autres moteurs ne sont pas pris en charge. Lors du premier déploiement, un job unique
(`db-init`) s'exécute en utilisant `postgres:15-alpine` et de manière idempotente :

1. Détecte le socket Unix Cloud SQL Auth Proxy (ou l'hôte IP privée) et le mappe pour
   l'accès `psql`,
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour) le rôle de l'application (`langfuse`) avec `LOGIN CREATEDB` et le
   mot de passe généré,
4. Crée la base de données de l'application (`langfuse`) si elle n'existe pas,
5. Accorde tous les privilèges sur la base de données et le schéma `public` (PostgreSQL 15 n'accorde
   plus `CREATE` sur `public` par défaut),
6. Signale au Cloud SQL Auth Proxy de s'arrêter proprement afin que le pod du job se termine.

**`db-init` crée uniquement le rôle et la base de données — jamais les tables.** Langfuse exécute ses propres
migrations de schémas (`prisma migrate deploy`) à chaque démarrage de conteneur, de sorte que le schéma est
créé et maintenu à jour par l'application elle-même. Il n'y a délibérément pas de job de migration séparé.
Le job `db-init` peut être relancé sans risque.

Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur figurent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un enrobage léger `FROM langfuse/langfuse:2.95.11` — la ligne **v2, Postgres uniquement**.
(Langfuse v3 nécessite en plus ClickHouse, Redis et S3 et est hors champ pour
ce module.) Le tag de base est contrôlé par l'ARG de build `LANGFUSE_VERSION`, qui est
spécifique à l'application — et délibérément **pas** le tag générique `APP_VERSION` que le socle injecte et
emporte — de sorte que `application_version = "latest"` se résout en `2.95.11` plutôt qu'en un tag inexistant.
L'enrobage ajoute un point d'entrée cloud (`entrypoint.sh`) qui s'exécute avant le démarrage
propre de Langfuse :

- **Compose `DATABASE_URL`** — Langfuse lit un fichier Prisma `DATABASE_URL` unique, et son
  mot de passe est une valeur Secret Manager d'exécution qui ne peut pas être interpolée dans une URL au moment
  du plan. Le point d'entrée construit l'URL à partir des variables `DB_*` injectées par le socle,
  en encodant le mot de passe dans l'URL et en bifurquant selon la forme de l'hôte :
  - Répertoire de socket Unix Cloud SQL (`/cloudsql/...`) → format de socket libpq
    (`...@localhost:5432/db?host=/cloudsql/...&sslmode=disable`),
  - Boucle locale (loopback) (`127.0.0.1`/`localhost`, le sidecar GKE Auth Proxy) → `sslmode=disable`,
  - TCP IP privée → `sslmode=require` (Cloud SQL rejette le TCP IP privée non chiffré).
- **Définit `NEXTAUTH_URL`, `PORT` (3000) et `HOSTNAME` (`0.0.0.0`)** — `NEXTAUTH_URL` est
  dérivé de l'URL du service Cloud Run / GKE injectée afin que les rappels NextAuth se résolvent
  correctement.
- **Désactive la télémétrie** (`TELEMETRY_ENABLED=false`).
- **Passe le relais au démarrage propre de Langfuse** — `exec /app/web/entrypoint.sh`, qui exécute
  `prisma migrate deploy` puis lance le serveur Next.js. `NEXTAUTH_SECRET` et
  `SALT` sont injectés en tant que variables d'environnement secrètes et consommés par ce démarrage.

Les éléments `entrypoint.sh` et `Dockerfile` sont intégrés dans l'image, les modifications nécessitent donc un rebuild ;
`db-init.sh` est monté au moment de l'apply et prend effet lors du nouvel apply sans nécessiter de rebuild.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Langfuse_Common` établit l'environnement de base de Langfuse afin que l'application démarre
correctement lors du premier lancement :

- **Port** — Langfuse (Next.js) écoute sur `3000`.
- **Télémétrie** — `TELEMETRY_ENABLED = "false"` (aucunes données d'utilisation anonymes envoyées au
  cloud Langfuse).
- **Inscription** : fermée par défaut. `registration_open = false` définit `AUTH_DISABLE_SIGNUP = "true"` ;
  `true` l'ouvre. Les comptes existants continuent de fonctionner dans les deux cas.
- **Administrateur** : les paramètres `LANGFUSE_INIT_*` font en sorte que Langfuse crée le compte dans
  `admin_email` (par défaut `admin@example.com`) et une organisation nommée Main lors de son démarrage. Un
  compte possédant déjà cette adresse conserve son mot de passe.
- **File d'attente et cache** — Langfuse v2 utilise une file d'attente et un cache adossés à PostgreSQL, aucun Redis n'est donc
  provisionné. `enable_redis` reste `false` à moins qu'un déploiement ne l'externalise explicitement.

Ajustements spécifiques à la plateforme gérés par le point d'entrée :

- **Cloud Run** définit `NEXTAUTH_URL` à partir de `CLOUDRUN_SERVICE_URL` injecté et utilise le
  chemin de socket Cloud SQL pour `DATABASE_URL`.
- **GKE** définit `NEXTAUTH_URL` à partir de l'URL de service injectée et utilise le sidecar Cloud SQL Auth Proxy
  sur `127.0.0.1` pour `DATABASE_URL` (SSL désactivé sur la boucle locale). Mettez à jour
  `NEXTAUTH_URL` vers le LoadBalancer externe ou l'URL de domaine personnalisé via `environment_variables`
  dès que l'adresse externe est connue.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

L'objet de sonde par défaut de cette couche cible `/api/public/health` — le point de terminaison de santé
non authentifié de Langfuse qui renvoie un 200 uniquement une fois que le serveur est entièrement
initialisé — et c'est ce que l'élément codé en dur `readiness_probe` utilise. Les deux variantes de
plateforme transmettent cependant leurs propres valeurs par défaut `startup_probe`/`liveness_probe`, qui utilisent
`/`, de sorte qu'un déploiement standard sonde `/`. Une large fenêtre de démarrage
permet d'accueillir les migrations Prisma qui s'exécutent au premier démarrage (et lors de toute mise à niveau de version).

- **Cloud Run** utilise des sondes HTTP sur `/` avec une large fenêtre de
  seuil d'échec pour que les migrations du premier démarrage se terminent avant que la révision ne soit marquée comme non saine.
- **GKE** utilise des sondes HTTP de démarrage/vivacité sur le même chemin ; le large seuil d'échec
  de la sonde de démarrage couvre les migrations du premier démarrage.

---

## 7. Stockage objet {#7-object-storage}

Un bucket **Cloud Storage** dédié est déclaré ici et provisionné par le socle,
qui accorde également l'accès au compte de service de la charge de travail. Langfuse v2 conserve toutes les données de trace et
d'observabilité dans PostgreSQL ; le bucket est disponible pour les exportations et les médias plutôt
que pour l'état principal. Langfuse ne possède pas de mode de stockage par système de fichiers, aucun partage NFS n'est donc utilisé. Listez-le
avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Langfuse et orientée utilisateur (variables par groupe, sorties et méthode
d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[Langfuse_GKE](Langfuse_GKE.md)** et **[Langfuse_CloudRun](Langfuse_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Langfuse on Google Cloud Run](Langfuse_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Langfuse on GKE Autopilot](Langfuse_GKE.md) — cette configuration déployée sur GKE.
