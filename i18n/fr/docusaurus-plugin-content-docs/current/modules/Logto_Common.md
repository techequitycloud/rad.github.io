---
title: "Logto Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Logto — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Logto_Common.md @ 2ea88681 sha256:0c2033f6f6a3 -->

# Logto Common — Configuration d'application partagée {#logto-common--shared-application-configuration}

`Logto_Common` est la **couche application partagée** pour Logto. Elle n'est pas déployée de
manière autonome ; elle fournit plutôt la configuration spécifique à Logto sur
laquelle s'appuient à la fois [Logto_GKE](Logto_GKE.md) et [Logto_CloudRun](Logto_CloudRun.md),
afin que les deux variantes de plateforme se comportent de manière identique là
où cela compte. Les utilisateurs finaux ne configurent jamais cette couche
directement (elle n'a pas ses propres entrées d'UI de déploiement), mais comprendre
ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la
documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Logto, consultez les guides
de plateforme ([Logto_GKE](Logto_GKE.md), [Logto_CloudRun](Logto_CloudRun.md)) et les
guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Logto_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Wrapper léger construit `FROM svhd/logto:<version>` (noyau communautaire + console d'administration) via Cloud Build ; mis en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Point d'entrée cloud | `entrypoint.sh` compose `DB_URL` à partir des variables `DB_*` injectées et dérive `ENDPOINT` de l'URL du service avant de passer le relais à la commande de démarrage avec initialisation (seed-then-start) de l'image | Comportement d'exécution sur les deux plateformes |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données et le rôle avec `CREATEDB CREATEROLE` et accorde la propriété du schéma | Sortie `initialization_jobs` |
| Secrets d'application | **Aucun** — Logto génère et stocke ses clés de signature OIDC dans la base de données (initialisées au premier démarrage), de sorte qu'aucun secret d'application externe n'est créé | La sortie `secret_ids` est vide `{}` |
| Stockage objet | Déclare un bucket **Cloud Storage** (`storage`) | Sortie `storage_buckets` |
| Paramètres principaux | Définit `TRUST_PROXY_HEADER = "1"` et dérive `ENDPOINT` de l'URL de service injectée | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes par défaut de démarrage / de vivacité / de disponibilité (readiness) ciblant `/api/status` | §Observability dans les guides de plateforme |

---

## 2. Secrets d'application — il n'y en a aucun à gérer {#2-application-secrets--there-are-none-to-manage}

Contrairement à la plupart des produits d'identité, Logto ne nécessite **aucun secret
d'application externe**. Ses clés de signature privée OIDC sont générées par
l'étape `db seed` au premier démarrage et stockées **à l'intérieur de la base de données
PostgreSQL**. Par conséquent :

- `Logto_Common` ne crée **aucun** ressource `random_password` et expose une table de correspondances
  `secret_ids = {}` **vide**. Il n'y a pas de clé de chiffrement ou de secret JWT à protéger ou à
  faire pivoter.
- Le seul secret en jeu est le **mot de passe de la base de données**, qui est généré et
  géré par le socle (son nom Secret Manager est indiqué comme `database_password_secret`
  dans les sorties de la plateforme).

Puisque les clés de signature résident dans la base de données, cette dernière est
l'unique gardienne du matériel cryptographique de Logto : protéger et sauvegarder
Cloud SQL, c'est protéger les clés d'identité de Logto. Récupérez le secret du mot de
passe de la base de données avec :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~logto"
gcloud secrets versions access latest --secret=<database_password_secret> --project "$PROJECT"
```

Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Logto nécessite **PostgreSQL** (le module fixe `POSTGRES_15`) ; MySQL et les
autres moteurs sont rejetés par une règle de validation au moment du plan. Lors du
premier déploiement, un job unique (`db-init`) s'exécute en utilisant `postgres:15-alpine` et de
manière idempotente :

1. Se connecte en tant que superutilisateur Cloud SQL (`postgres`) — via la socket du proxy
   d'authentification / la boucle locale sur GKE, ou l'IP privée sur Cloud Run,
2. Attend que PostgreSQL accepte les connexions,
3. Crée (ou reconfigure) le rôle de l'application **avec `LOGIN CREATEDB CREATEROLE`** —
   `CREATEROLE` est obligatoire car le propre `db seed` de Logto crée des rôles
   Postgres par client pour l'isolation des clients par sécurité au niveau des lignes
   (RLS) ; sans cela, l'initialisation échoue avec `permission denied to create role` (SQLSTATE 42501),
4. Crée la base de données de l'application si elle n'existe pas,
5. Accorde tous les privilèges sur la base de données et le schéma `public`, et transfère
   la propriété du schéma `public` au rôle de l'application (Postgres 15 n'accorde
   plus automatiquement `CREATE` sur `public`),
6. Signale au conteneur secondaire (sidecar) Cloud SQL Auth Proxy de s'arrêter
   (`/quitquitquit`) afin que le pod du Job GKE puisse se terminer.

Logto **initialise ensuite son propre schéma et ses clés de signature OIDC au
démarrage** via `npm run cli db seed -- --swe` (`--swe` = seed-when-empty — idempotent ; il
n'écrit que lorsque la base de données ne contient aucune table Logto). Le job
`db-init` peut être relancé en toute sécurité. Inspectez directement la base de
données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données (`logto`) et de l'utilisateur
(`logto`) se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un **wrapper léger construit `FROM svhd/logto:<version>`** (l'image
communautaire Logto regroupant le noyau + la console d'administration) avec un point
d'entrée cloud (`entrypoint.sh`) superposé. Le tag de l'image de base est piloté par un ARG de build
`LOGTO_VERSION` spécifique à l'application — et **non** par le `APP_VERSION` générique, que le
socle injecte dans `build_args` et qui écraserait sinon le tag `FROM`. L'image
est construite via Cloud Build et mise en miroir dans Artifact Registry (`enable_image_mirroring = true`).

Le point d'entrée s'exécute avant le démarrage de Logto et :

- **Compose `DB_URL`** à partir des variables `DB_*` injectées par le socle.
  Le pilote de Logto (`@silverhand/slonik`) analyse `DB_URL` avec l'API WHATWG `new URL()`,
  ce qui **rejette le format de socket Unix libpq** (hôte d'autorité vide →
  `Invalid URL`). Logto est donc une application DSN à autorité d'URL qui **ne
  peut pas utiliser la socket Cloud SQL** — le point d'entrée se ramifie selon
  `DB_HOST` :
  - un répertoire de sockets `/…` (Cloud Run) → connexion via l'IP privée
    injectée (`DB_IP`) avec `sslmode=no-verify` (chiffrée ; la vérification de
    l'AC est ignorée pour le saut de base de données uniquement, car Cloud SQL présente
    un certificat auto-signé absent du bundle d'AC de Node) ;
  - `127.0.0.1` / `localhost` (sidecar GKE Auth Proxy) → TCP en clair, sans SSL (le
    proxy termine le TLS) ;
  - une IP privée → TCP avec `sslmode=no-verify`.
- **Dérive `ENDPOINT`** à partir de `CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL` injectés.
  Logto construit son émetteur OIDC et toutes les URL absolues à partir de `ENDPOINT`,
  il doit donc correspondre à l'hôte vu par le navigateur. Les opérateurs peuvent
  remplacer `ENDPOINT` pour un domaine personnalisé.
- **Définit `ADMIN_ENDPOINT` à `http://localhost:3002`**, l'adresse à laquelle le propriétaire
  ouvre la console via un tunnel.
- **Charge `console-host.cjs` dans Node.** Logto décide par le nom dans une requête si
  elle est destinée à la console, également sur son port public. Le hook fait en sorte
  que le port public réponde par une erreur 404 à une requête nommant l'adresse de la
  console.
- **Définit `TRUST_PROXY_HEADER = "1"`** pour que Logto honore les en-têtes `X-Forwarded-*`
  derrière le frontal HTTPS Cloud Run / GKE.
- **Passe le relais** à la propre commande de démarrage de l'image
  (`npm run cli db seed -- --swe && npm start`).

Le wrapper est un script POSIX `sh` (la base `svhd/logto` est Node/Alpine sans
`python3`), de sorte que l'encodage URL des identifiants de base de données est
effectué en shell pur.

---

## 5. Paramètres d'application principaux et ports {#5-core-application-settings-and-ports}

`Logto_Common` établit l'environnement de base afin que Logto démarre correctement :

- **Ports.** Le noyau Logto (l'API / point de terminaison OIDC) écoute sur le port **3001**
  et constitue le port publié sur les deux plateformes (`container_port = 3001`). La **console
  d'administration écoute sur le port 3002** et n'est **pas publiée** — voir la note
  ci-dessous.
- **`PORT` n'est jamais défini.** Cloud Run réserve la variable d'environnement
  `PORT` (il injecte automatiquement `PORT=3001`) et rejette toute valeur fournie par
  l'utilisateur ; le noyau Logto utilise par défaut le port 3001, ce qui correspond à
  `container_port`.
- **Pas de Redis.** Logto utilise PostgreSQL pour toute la persistance, de sorte que
  `enable_redis` prend par défaut la valeur `false` et aucun `REDIS_URL` n'est injecté.
- **`TRUST_PROXY_HEADER = "1"`** et `ENDPOINT` sont dérivés au moment de l'exécution
  (voir la §4).

> **La console d'administration est privée.** La première personne qui l'ouvre
> devient l'administrateur, elle n'est donc jamais publiée. Sur Cloud Run, c'est un
> service privé à part entière (`<service-name>-console`), ouvert avec `gcloud run services proxy` ; sur
> GKE, on y accède avec `kubectl port-forward`. Consultez les guides de plateforme.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent **`/api/status`** — un point de terminaison non authentifié
sur le noyau Logto qui renvoie `200` une fois le serveur opérationnel. Une
fenêtre de démarrage généreuse s'adapte à l'initialisation unique du schéma et des clés
OIDC qui s'exécute au premier démarrage.

- **Sonde de démarrage (Startup)** — HTTP `GET /api/status`, délai initial de 60 secondes,
  période de 15 secondes, seuil de 30 échecs (une large fenêtre de premier démarrage
  pour l'étape d'initialisation).
- **Sonde de vivacité (Liveness)** — HTTP `GET /api/status`, période de 30 secondes.
- **Sonde de disponibilité (Readiness)** — HTTP `GET /api/status`, délai initial de 30 secondes,
  période de 10 secondes.

Ces trois sondes sont des codes 200 non authentifiés, de sorte qu'elles ne déclenchent
jamais le mécanisme de contrôle d'accès qui protège les routes de modification
`/api/*`.

---

## 7. Stockage objet {#7-object-storage}

Un unique bucket **Cloud Storage** (suffixe `storage`, classe `STANDARD`, prévention de
l'accès public `enforced`, sans versioning d'objets) est déclaré ici et provisionné par
le socle, qui accorde l'accès au compte de service de la charge de travail. Logto
conserve tout l'état principal dans PostgreSQL, ce qui fait que ce bucket est
disponible pour des ressources facultatives plutôt que de constituer un stockage
d'exécution obligatoire. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Logto et orientée utilisateur (variables par groupe,
sorties et méthode d'exploration de chaque service depuis la console et la CLI),
consultez les guides de plateforme :
**[Logto_GKE](Logto_GKE.md)** et **[Logto_CloudRun](Logto_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Logto sur Google Cloud Run](Logto_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Logto sur GKE Autopilot](Logto_GKE.md) — cette configuration déployée sur GKE.
