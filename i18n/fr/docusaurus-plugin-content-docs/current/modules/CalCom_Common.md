---
title: "CalCom Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module CalCom — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/CalCom_Common.md @ 2ea88681 sha256:913f25bdb983 -->

# CalCom Common — Configuration d'application partagée {#calcom-common--shared-application-configuration}

`CalCom_Common` est la **couche application partagée** pour Cal.com. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à Cal.com sur laquelle s'appuient à la fois [CalCom_GKE](CalCom_GKE.md) et [CalCom_CloudRun](CalCom_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède pas d'entrées d'UI de déploiement propres —, mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Cal.com est une plateforme de planification open source sous licence AGPL (l'alternative auto-hébergée à Calendly), construite avec **Next.js** et **Prisma** sur **PostgreSQL**. Pour l'infrastructure qui provisionne et exécute réellement Cal.com, consultez les guides de plateforme ([CalCom_GKE](CalCom_GKE.md), [CalCom_CloudRun](CalCom_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par CalCom_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `NEXTAUTH_SECRET` et `CALENDSO_ENCRYPTION_KEY` (chacun étant une chaîne aléatoire de 32 caractères) et les stocke dans **Secret Manager** | Injectés automatiquement en tant que variables d'environnement secrètes de conteneur ; récupérables via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enveloppe l'image officielle `calcom/cal.com` avec un point d'entrée personnalisé léger ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** (`POSTGRES_15`) comme base de données | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement (`db-init`) qui crée le rôle, la base de données et les droits | Sortie `initialization_jobs` |
| Migrations de schémas | Délègue la création du schéma au script de démarrage de l'image, qui exécute `prisma migrate deploy` à chaque démarrage | Comportement de l'application dans les guides de plateforme |
| Paramètres principaux | Assemble `DATABASE_URL`/`DATABASE_DIRECT_URL` à l'exécution et définit par défaut `NEXT_PUBLIC_WEBAPP_URL` / `NEXTAUTH_URL` sur l'URL du service public | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/` | §Observability dans les guides de plateforme |

Cal.com stocke toutes les données applicatives — utilisateurs, types d'événements, réservations et identifiants de calendrier/OAuth connectés — dans PostgreSQL, **aucun bucket GCS dédié aux imports n'est donc déclaré** (`storage_buckets` est vide).

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais définis en texte clair et ne doivent jamais être modifiés après le premier déploiement :

- **`CALENDSO_ENCRYPTION_KEY`** — une chaîne aléatoire de 32 caractères. Cal.com l'utilise pour chiffrer les données sensibles stockées, en particulier les jetons OAuth et les clés API pour les calendriers connectés et les intégrations d'applications. La faire pivoter après le premier démarrage rend tous les identifiants précédemment chiffrés indéchiffrables — chaque connexion de calendrier et intégration doit être réautorisée.
- **`NEXTAUTH_SECRET`** — une chaîne aléatoire de 32 caractères. Utilisée par NextAuth.js pour signer et chiffrer les jetons de session / JWT. La faire pivoter invalide immédiatement toutes les sessions actives, forçant chaque utilisateur à se reconnecter.

Tous deux sont consommés en tant que **variables d'environnement secrètes de conteneur** via la sortie `secret_ids` (que la variante relie à `module_secret_env_vars`).

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~nextauth-secret OR name~encryption-key"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Cal.com nécessite **PostgreSQL** (Prisma avec le client `pg`) ; cette couche fixe le moteur à **Cloud SQL for PostgreSQL 15**. Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant `postgres:15-alpine` et, de manière idempotente :

1. Résout l'hôte de la base de données — en privilégiant `DB_IP`, ou `127.0.0.1` lorsque le sidecar Cloud SQL Auth Proxy est utilisé (bouclage sans SSL),
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour le mot de passe du) rôle applicatif avec `LOGIN` et `CREATEDB`,
4. Crée (ou réattribue le propriétaire de) la base de données applicative,
5. Accorde tous les privilèges sur la base de données et le schéma `public` (PG15+),
6. Signale au Cloud SQL Auth Proxy de s'arrêter proprement (`POST /quitquitquit`).

Le job provisionne uniquement le rôle et la base de données vide ; **le schéma applicatif lui-même est créé par le propre `prisma migrate deploy` de Cal.com**, que le script de démarrage de l'image exécute à chaque démarrage du conteneur (voir §4). Les deux étapes sont idempotentes et peuvent être relancées en toute sécurité.

Le provisionnement d'extensions (`enable_postgres_extensions`) est disponible mais **désactivé par défaut** — le schéma de base de Cal.com ne nécessite pas d'extension réservée au superutilisateur.

Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur figurent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un **wrapper léger** autour de l'image officielle `calcom/cal.com:<version>`. Le tag de base dépend d'un ARG de build spécifique à l'application, **`CALCOM_VERSION`** — *et non* du générique `APP_VERSION` que le socle injecte et qui écraserait sinon la valeur par `latest`. Le wrapper ajoute `curl`/`bash`/`psql` au mieux (best-effort) et installe un petit point d'entrée shell (`docker-entrypoint.sh`) qui s'exécute avant le propre script de démarrage de l'image :

- **Assemble `DATABASE_URL` / `DATABASE_DIRECT_URL`** — construit la chaîne de connexion Prisma à partir des variables injectées par la plateforme `DB_*`, selon la manière dont Cloud SQL est fourni :
  - un chemin de répertoire de socket (`/cloudsql/...`, intégration native Cloud Run) → libpq `?host=<socket>&sslmode=disable`,
  - `127.0.0.1`/`localhost` (sidecar Auth Proxy GKE) → bouclage (loopback), `sslmode=disable`,
  - une IP privée réelle → `sslmode=require`.
  Le nom d'utilisateur et le mot de passe sont encodés en URL (via `node`).
- **Définit par défaut `NEXT_PUBLIC_WEBAPP_URL` / `NEXTAUTH_URL`** — lorsqu'ils sont encore à la valeur par défaut de l'image (`http://localhost:3000`), remplace les deux par l'URL de service injectée par la plateforme (`CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL`), de sorte que les rappels NextAuth et la base SPA utilisent toujours la véritable adresse publique.
- **Exécute le script de démarrage de l'image** (`/calcom/scripts/start.sh` via `CMD`), qui lance `prisma migrate deploy` puis démarre le serveur Next.js sur le port `${PORT:-3000}`.

`PORT` est une variable d'environnement Cloud Run réservée (la plateforme l'injecte automatiquement), la couche ne la définit donc jamais explicitement.

---

## 5. Paramètres principaux de l'application et gestion des URL {#5-core-application-settings-and-url-handling}

Cal.com **valide son URL publique au démarrage** et refuse de démarrer sur la valeur par défaut `http://localhost:3000` de l'image ("Invalid environment variables" → le serveur renvoie une erreur 500 et ne devient jamais Ready). Pour éviter cela, le module (via `webapp_url`) et le point d'entrée définissent par défaut `NEXT_PUBLIC_WEBAPP_URL` et `NEXTAUTH_URL` sur l'URL de service publique déterministe :

- **Cloud Run** — la variante calcule l'URL `run.app` prédite (`https://<service>-<projnum>.<region>.run.app`) au moment du plan et la transmet en tant que `webapp_url`. Cloud Run n'interpole pas `$(CLOUDRUN_SERVICE_URL)` dans une valeur d'environnement, une chaîne calculée est donc requise ; le point d'entrée la corrige en outre à l'exécution à partir de l'élément `CLOUDRUN_SERVICE_URL` injecté.
- **GKE** — le point d'entrée définit les URL à partir de `GKE_SERVICE_URL` à l'exécution. Définissez `webapp_url` sur l'adresse LoadBalancer externe ou un domaine personnalisé une fois connus.

Épinglez `webapp_url` sur un domaine personnalisé (par ex. `https://scheduling.example.com`) avant de partager les liens de réservation — la valeur est intégrée dans chaque URL de réservation / OAuth générée.

Redis est **optionnel et désactivé par défaut** (`enable_redis = false`). Lorsqu'il est activé, il fait office de backend de cache / de limitation de débit (rate-limit) pour Cal.com ; sans `redis_host` défini, le module utilise l'IP de la VM du serveur NFS (ce qui nécessite `enable_nfs = true`).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut sont des **HTTP GET `/`** — le front-end Next.js de Cal.com y répond une fois que le serveur a démarré et s'est connecté à PostgreSQL. La sonde de démarrage utilise une fenêtre généreuse (délai initial de 30 secondes, période de 15 secondes, jusqu'à 30 échecs — soit environ 8 minutes) pour absorber le job de premier démarrage `prisma migrate deploy`, qui peut prendre plusieurs minutes sur une instance Cloud SQL fraîchement créée.

---

## 7. Stockage objets {#7-object-storage}

Cal.com conserve tout l'état dans PostgreSQL et ne nécessite aucun bucket d'import dédié, **`CalCom_Common` ne déclare donc aucun bucket GCS** (`storage_buckets` est vide). `enable_nfs` prend par défaut la valeur `true` pour fournir un volume persistant partagé optionnel (et pour héberger Redis colocalisé lorsqu'il est activé) ; il n'est pas requis pour la fonctionnalité principale de planification.

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Cal.com et destinée à l'utilisateur (variables par groupe, sorties et guide d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[CalCom_GKE](CalCom_GKE.md)** et **[CalCom_CloudRun](CalCom_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Cal.com sur Google Cloud Run](CalCom_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Cal.com sur GKE Autopilot](CalCom_GKE.md) — cette configuration déployée sur GKE.
