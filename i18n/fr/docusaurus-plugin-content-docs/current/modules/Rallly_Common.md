---
title: "Rallly Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Rallly — les paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Rallly_Common.md @ 2ea88681 sha256:b01aa9821acd -->

# Rallly Common — Configuration partagée de l'application {#rallly-common--shared-application-configuration}

`Rallly_Common` est la **couche application partagée** pour Rallly. Elle n'est pas déployée de manière isolée ; elle fournit plutôt la configuration spécifique à Rallly sur laquelle s'appuient à la fois [Rallly_GKE](Rallly_GKE.md) et [Rallly_CloudRun](Rallly_CloudRun.md), afin que les deux variantes de la plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'UI de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Rallly, consultez les guides de plateforme ([Rallly_GKE](Rallly_GKE.md), [Rallly_CloudRun](Rallly_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Rallly_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `SECRET_PASSWORD` (32 caractères) et `NEXTAUTH_SECRET` (32 caractères), ainsi qu'un `SMTP_PWD` optionnel, et les stocke dans **Secret Manager** | Injecté automatiquement sous forme de variables d'environnement secrètes via la sortie `secret_ids` |
| Image de conteneur | Enrobe l'image officielle `lukevella/rallly` avec un point d'entrée cloud léger ; effectue le build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données, le rôle et les privilèges, ainsi que le job `rallly-first-admin` qui crée l'administrateur sur un site sans compte | Sortie `initialization_jobs` |
| Valeurs par défaut des variables d'environnement principales | Définit `NEXT_PUBLIC_BASE_URL` / `NEXTAUTH_URL` (URL de base publique), les paramètres de messagerie `NOREPLY_EMAIL` / `SUPPORT_EMAIL` / `SMTP_*` et `REGISTRATION_ENABLED` / `INITIAL_ADMIN_EMAIL` | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit le test de démarrage / de vivacité par défaut ciblant `/api/status` | §Observability dans les guides de plateforme |

Rallly stocke **l'intégralité** de son état dans PostgreSQL — il ne déclare **aucun stockage d'objets** (aucun bucket de données GCS) et **aucune dépendance NFS/Redis**. Ces intégrations sont désactivées par défaut dans les deux variantes.

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Deux secrets sont générés automatiquement lors du premier déploiement et stockés dans Secret Manager ; un troisième n'est créé que lorsque SMTP est configuré. Ils ne sont jamais définis en clair et sont injectés en tant que variables d'environnement secrètes par le biais de la sortie `secret_ids` :

- **`SECRET_PASSWORD`** — une chaîne aléatoire de 32 caractères (Rallly exige ≥ 32 caractères). Le secret de chiffrement des données et de session de Rallly ; utilisé pour chiffrer les valeurs stockées sensibles. Le faire pivoter après le premier démarrage invalide les données précédemment chiffrées ainsi que les sessions actives — traitez-le comme immuable.
- **`NEXTAUTH_SECRET`** — une chaîne aléatoire de 32 caractères. Signe tous les tokens de session NextAuth.js et les liens de connexion par e-mail. Le faire pivoter invalide immédiatement chaque session active ainsi que tout lien de connexion/vérification en cours, forçant les utilisateurs à demander un nouvel e-mail de connexion.
- **`SMTP_PWD`** — créé uniquement lorsque `smtp_password` est défini. Contient le mot de passe d'authentification SMTP. Si `smtp_host` est fourni, il est stocké tel quel ; sinon, une valeur générée automatiquement est stockée (utile uniquement si elle est associée à un relais correspondant).

Les noms des ressources de secret suivent le modèle `secret-<resource-prefix>-rallly-secret-password`, `secret-<resource-prefix>-rallly-nextauth-secret` et `secret-<resource-prefix>-rallly-smtp-password`.

Récupérez-les après le déploiement :

```bash
# List Rallly secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~rallly"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Rallly requiert **PostgreSQL 15** (`database_type = POSTGRES_15`) ; le moteur est figé et MySQL ou d'autres moteurs ne sont pas pris en charge. Lors du premier déploiement, un job unique (`db-init`) s'exécute à l'aide de `postgres:15-alpine` et réalise de manière idempotente les actions suivantes :

1. Route vers le proxy d'authentification Cloud SQL — lorsque `DB_SSL = false` et `DB_HOST` ne correspondent pas à un chemin de socket, il force `DB_HOST = 127.0.0.1` afin que `psql` atteigne le sidecar proxy,
2. Attend que PostgreSQL accepte les connexions,
3. Crée (ou met à jour le mot de passe du) rôle applicatif et lui octroie `CREATEDB`,
4. Crée (ou réattribue la propriété de) la base de données applicative à ce rôle,
5. Accorde tous les privilèges sur la base de données et le schéma `public` (PG15+),
6. Signale au proxy d'authentification Cloud SQL de s'arrêter proprement (`POST /quitquitquit`).

Le job est configuré avec `max_retries = 3` et `execute_on_apply = true`, et peut être réexécuté sans risque. Notez que le **schéma applicatif** de Rallly est créé séparément — le propre `./docker-start.sh` du conteneur exécute `prisma migrate deploy` à chaque démarrage (voir la section §4), de sorte que `db-init` provisionne uniquement la base de données vide et le rôle.

Un second job, `rallly-first-admin`, s'exécute après `db-init` et avant que le site ne soit créé ou mis à jour. Il utilise l'image Rallly, applique les migrations et ajoute l'administrateur (`admin_email`) si le site ne possède aucun compte. Sur un site qui possède déjà un compte, il ne modifie rien.

Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données (`rallly`) et de l'utilisateur (`rallly`) figurent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un enrobage léger `FROM lukevella/rallly:${RALLLY_VERSION}` (une image basée sur Debian `node:24-slim`). Un argument de build spécifique à l'application `RALLLY_VERSION` est utilisé délibérément — le socle injecte `APP_VERSION = application_version` et écraserait autrement le tag avec `latest`. L'image s'exécute en tant qu'utilisateur non-root `nextjs` et expose le port **3000**.

Le point d'entrée (entrypoint) de l'enrobage `cloud-entrypoint.sh` s'exécute avant le propre démarrage de Rallly et effectue les opérations suivantes :

- **Compose `DATABASE_URL`** à partir des variables `DB_*` injectées par la plateforme au format d'URL Prisma, en bifurquant sur l'hôte résolu selon la règle socket Cloud SQL vs TCP :
  - un **répertoire de sockets Unix** (`/cloudsql/...`, Cloud Run Auth Proxy) → `postgresql://…@localhost:5432/<db>?host=<socket>&sslmode=disable`,
  - une **boucle locale (loopback)** (`127.0.0.1`, sidecar proxy GKE) → `postgresql://…@127.0.0.1:5432/<db>?sslmode=disable`,
  - une **vraie IP privée** → `postgresql://…@<ip>:5432/<db>?sslmode=require`.
  Le mot de passe est encodé en URL à l'aide du binaire `node` déjà présent dans l'image.
- **Définit l'URL de base publique** — privilégie une valeur explicite `NEXT_PUBLIC_BASE_URL` ; adopte sinon les valeurs `CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL` injectées par la plateforme, et définit toujours `NEXTAUTH_URL` pour correspondre.
- **Lie le serveur** — `PORT = 3000`, `HOSTNAME = 0.0.0.0`.
- **Délègue au propre `./docker-start.sh` de Rallly**, qui exécute `prisma migrate deploy` (en appliquant le schéma de l'application et d'éventuelles migrations) puis lance le serveur Next.js.

Les migrations s'exécutant dans le script de démarrage de l'application, la mise à niveau de la version de l'application applique automatiquement les modifications de schéma au prochain démarrage — aucun job de migration séparé n'est requis.

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

`Rallly_Common` établit l'environnement de base de Rallly afin que l'application démarre correctement lors de sa première initialisation :

- **URL de base publique** — `NEXT_PUBLIC_BASE_URL` et `NEXTAUTH_URL` sont définies à partir de l'entrée `base_url`, avec l'URL de service déterministe comme valeur par défaut lorsqu'elle est vide. Rallly construit tous les liens d'invitation et de connexion à partir de cette valeur et rejette la valeur par défaut de l'image (`localhost`) pour un usage réel, de sorte que la variante de plateforme transmet toujours une URL utilisable.
- **Identité d'e-mail** — `NOREPLY_EMAIL` et `SUPPORT_EMAIL` ont pour valeur par défaut `noreply@rallly.local` (remplaçable via `mail_from`).
- **SMTP** — lorsque `smtp_host` est défini, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` et `SMTP_SECURE` sont injectés en tant que variables d'environnement en clair et `SMTP_PWD` en tant que secret. Rallly utilise une **authentification sans mot de passe basée sur les e-mails** (fournisseur d'e-mail NextAuth) : les utilisateurs se connectent en recevant un lien ou un code de vérification, de sorte qu'une configuration SMTP fonctionnelle est pratiquement indispensable pour que quiconque puisse se connecter.
- **Inscription** : fermée par défaut. `registration_open = false` définit `REGISTRATION_ENABLED = "false"` ; `true` l'ouvre. Les comptes existants continuent de fonctionner, et les invités répondent aux sondages sans avoir de compte.
- **Administrateur** : `admin_email` (par défaut `admin@example.com`) doit correspondre à une adresse à laquelle le propriétaire a accès, car le code de connexion y est envoyé.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut ciblent **`/api/status`** — l'endpoint de statut public et non authentifié de Rallly qui répond une fois que le serveur Next.js est opérationnel. La sonde de démarrage accorde une marge généreuse (délai initial de 30 secondes, 20 tentatives à des intervalles de 15 secondes) pour s'adapter à l'étape `prisma migrate deploy` qui s'exécute au premier démarrage avant que le serveur ne commence à répondre aux requêtes.

---

## 7. Modèle de stockage {#7-storage-model}

Rallly est **sans état sur disque** — les sondages, participants, votes, commentaires et comptes utilisateurs résident tous dans PostgreSQL. `Rallly_Common` déclare par conséquent **aucun bucket de données GCS**, laisse **NFS désactivé** (`enable_nfs = false`) et n'utilise **aucun Redis** (`enable_redis = false` est câblé en dur dans les deux variantes de plateforme). Il n'y a aucun stockage d'objets à inspecter pour cette application.

---

Pour la configuration spécifique à Rallly destinée à l'utilisatrice ou à l'utilisateur (variables par groupe, sorties, et méthode pour explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Rallly_GKE](Rallly_GKE.md)** et **[Rallly_CloudRun](Rallly_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Rallly sur Google Cloud Run](Rallly_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Rallly sur GKE Autopilot](Rallly_GKE.md) — cette configuration déployée sur GKE.
