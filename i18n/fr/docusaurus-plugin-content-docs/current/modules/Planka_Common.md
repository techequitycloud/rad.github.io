---
title: "Planka Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Planka — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Planka_Common.md @ 2ea88681 sha256:1225590da708 -->

<!-- translated-from: docs/modules/Planka_Common.md @ commit sha256:hash -->

# Planka Common — Configuration partagée de l'application {#planka-common--shared-application-configuration}

`Planka_Common` est la **couche application partagée** pour Planka. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Planka sur laquelle s'appuient à la fois [Planka_GKE](Planka_GKE.md) et [Planka_CloudRun](Planka_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Planka, consultez les guides de plateforme ([Planka_GKE](Planka_GKE.md), [Planka_CloudRun](Planka_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

Planka est une **application de tableau kanban** open source et auto-hébergée — tableaux de style Trello, listes, cartes, dates d'échéance, libellés et pièces jointes pour la gestion de projets d'équipe et personnels. Ce n'est pas un fournisseur d'identité ou un produit d'authentification.

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Planka_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Wrapper léger construit `FROM ghcr.io/plankanban/planka:<version>` (image officielle) via Cloud Build ; mis en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Point d'entrée cloud | `entrypoint.sh` compose `DATABASE_URL` à partir des variables injectées `DB_*` et dérive `BASE_URL` à partir de l'URL du service avant de passer le relais au propre `start.sh` de l'image | Comportement d'exécution sur les deux plateformes |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données et le rôle | Sortie `initialization_jobs` |
| Secrets de l'application | **Deux vrais secrets** — `SECRET_KEY` (signature de session / jeton) et `DEFAULT_ADMIN_PASSWORD` (initialise le compte administrateur initial) | Sortie `secret_ids` |
| Stockage objet | Déclare un compartiment **Cloud Storage** (`storage`) pour les pièces jointes, avatars et arrière-plans, et le monte sur `/app/data` via `gcs_volumes` | Sortie `storage_buckets` |
| Contrôles de santé | Fournit les sondes de démarrage / de vivacité par défaut ciblant `/` — la véritable cible de contrôle de santé non authentifiée de Planka | § Observability dans les guides de plateforme |

---

## 2. Secrets de l'application — réels et fonctionnels {#2-application-secrets--real-and-functional}

Contrairement au mécanisme présent dans certaines applications de ce catalogue qui s'avère être un échec inactif (voir l'historique `DEFAULT_PASSWORD` de `Mealie_Common`), les deux secrets de Planka sont confirmés comme actifs par rapport au code source réel de Planka :

- **`SECRET_KEY`** — une valeur aléatoire de 64 caractères. Requise au démarrage pour la signature de session/jeton (`server/.env.sample`). Sans elle, Planka ne démarre pas.
- **`DEFAULT_ADMIN_PASSWORD`** — une valeur aléatoire de 24 caractères. Initialise véritablement le compte administrateur initial lors du premier démarrage (base de données vide) (`server/db/seeds/default.js`), associé aux variables d'environnement en texte clair `DEFAULT_ADMIN_EMAIL` / `DEFAULT_ADMIN_NAME` / `DEFAULT_ADMIN_USERNAME` (valeurs par défaut : `admin@example.com` / `Admin` / `admin`).

`Planka_Common` crée lui-même les deux ressources `google_secret_manager_secret` (ainsi que les générateurs `random_password`, un délai de propagation `time_sleep` et le nettoyage des secrets orphelins) — contrairement à la plupart des modules Communs de ce catalogue, qui assemblent seulement un objet `config` et laissent le socle créer les secrets.

**Planka n'a pas d'invite forcée de réinitialisation de mot de passe à la première connexion.** Les opérateurs doivent se connecter et modifier rapidement le mot de passe administrateur initialisé via la propre interface utilisateur de Planka — considérez l'identifiant comme sensible dès le moment où la base de données s'initialise. Récupérez-le avec :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~planka"
gcloud secrets versions access latest --secret=<default_admin_password_secret> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle. Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity utilisés ailleurs dans le catalogue.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Planka nécessite **PostgreSQL** ; le moteur est fixé à `POSTGRES_15` — Knex (le générateur de requêtes de Planka) n'a aucun autre backend pris en charge. Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant `postgres:15-alpine` et de manière idempotente :

1. Résout l'hôte cible à partir de `DB_HOST` (en se repliant sur `DB_IP`, puis `127.0.0.1`) et attend que PostgreSQL accepte les connexions,
2. Crée (ou met à jour le mot de passe de) le rôle de l'application — **aucun privilège `CREATEROLE`/`CREATEDB` n'est nécessaire** : les propres « rôles » de Planka (administrateur, membre, membre du projet, etc.) sont des lignes RBAC au niveau de l'application dans ses propres tables, et non des rôles Postgres,
3. Crée la base de données de l'application si elle n'existe pas,
4. Accorde tous les privilèges sur la base de données et transfère la propriété du schéma `public` au rôle de l'application (Postgres 15 n'accorde plus `CREATE` sur `public` par défaut),
5. Signale au side-car Cloud SQL Auth Proxy de s'arrêter (`/quitquitquit`) afin que le pod du job GKE puisse se terminer.

Planka applique ensuite ses propres migrations Knex et son amorçage **à chaque démarrage** via le propre `start.sh` → `node db/init.js` de l'image officielle — de manière idempotente, de sorte que la plateforme n'exécute aucun job de migration séparé. Le job `db-init` peut être relancé en toute sécurité.

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

---

## 4. `DATABASE_URL` — deux chemins de connexion indépendants, nécessitant chacun une configuration SSL différente {#4-database_url--two-independent-connection-paths-each-needing-ssl-configured-differently}

Planka lit une variable d'environnement, `DATABASE_URL` — un DSN d'autorité d'URL (`postgresql://user:pass@host:port/db`). Mais Planka ouvre cette connexion à partir de **deux chemins de code indépendants**, chacun gérant le SSL d'une manière différente. Tracer cette chaîne de dépendances dans le code source réel de Planka — et non seulement dans son `.env.sample` — a été nécessaire pour que la connexion fonctionne, après l'échec de deux tentatives de déploiement en direct précédentes :

1. **L'interface de ligne de commande de migration** (`server/db/knexfile.js`, invoquée via `node db/init.js` à chaque démarrage) construit explicitement `ssl: buildSSLConfig()`, qui ne renvoie `{ rejectUnauthorized: false }` que lorsque la variable d'environnement `KNEX_REJECT_UNAUTHORIZED_SSL_CERTIFICATE` est la chaîne exacte `"false"`.
2. **L'ORM Sails du serveur en cours d'exécution** (`server/config/datastores.js`, via `sails-postgresql` → le `createManager()` de `machinepack-postgresql`) transmet `url: DATABASE_URL` sans autre configuration. `machinepack-postgresql` analyse cette URL en utilisant le **mode hérité** `url.parse()` de Node, qui extrait uniquement l'hôte/le port/l'utilisateur/le mot de passe/la base de données et **supprime silencieusement tous les paramètres de requête**, y compris tout `?sslmode=...`. Ainsi, un mode SSL intégré à l'URL ne fait rien pour ce chemin — il est rejeté avant même que `pg.Pool` ne soit construit. Sans aucune clé `ssl` explicite atteignant `pg.Pool`, le `node-postgres` brut se replie sur la lecture de la **variable d'environnement `PGSSLMODE`** elle-même (`readSSLConfigFromEnvironment` dans le `connection-parameters.js` de `pg`) : `disable` → pas de SSL ; `prefer`/`require`/`verify-ca`/`verify-full` → `ssl: true` (chiffrement **avec** la vérification par défaut du certificat TLS de Node — pas « chiffrer uniquement », contrairement à la sémantique classique de libpq) ; seul `no-verify` → `{ rejectUnauthorized: false }`.

Cloud SQL présente un certificat auto-signé par instance qui ne figure pas dans le bundle CA par défaut de Node, de sorte que tout ce qui n'est pas `PGSSLMODE=no-verify` échoue au démarrage avec `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, et le hook `orm` de Sails ne se charge jamais (`Failed to lift app: getConnection failed`) — le conteneur ne devient jamais sain et la sonde de démarrage expire.

**La correction**, mise en œuvre dans `entrypoint.sh` : pour les cas de connexion chiffrée (le chemin de socket Cloud SQL de Cloud Run se repliant sur TCP en IP privée, et toute autre connexion TCP en IP privée directe), définissez **à la fois** `PGSSLMODE=no-verify` (corrige le runtime de Sails — le chemin qui compte réellement pour l'application en direct) **et** `KNEX_REJECT_UNAUTHORIZED_SSL_CERTIFICATE=false` (corrige le chemin CLI de migration séparé). Pour le cas de bouclage GKE (`DB_HOST=127.0.0.1`, le side-car cloud-sql-proxy terminant lui-même le TLS), **aucune** variable n'est définie — le proxy dessert déjà du texte en clair localement, aucune configuration SSL n'est donc nécessaire.

Étant donné que le mot de passe de la base de données n'est disponible que comme valeur Secret Manager au moment de l'exécution (et non comme quelque chose pouvant être interpolé dans une URL au moment du plan), le point d'entrée cloud (`entrypoint.sh`) compose `DATABASE_URL` au démarrage du conteneur, en se ramifiant sur le `DB_HOST` résolu :

| Forme `DB_HOST` | Plateforme | Connexion utilisée | Variables d'env. SSL définies |
|---|---|---|---|
| `/…` (répertoire de socket Unix) | Cloud Run, `enable_cloudsql_volume=true` | Le chemin de socket est inutilisable par l'analyse d'URL des deux chemins de connexion ; se replie sur l'IP privée injectée (`DB_IP`) sur TCP | `PGSSLMODE=no-verify`, `KNEX_REJECT_UNAUTHORIZED_SSL_CERTIFICATE=false` |
| `127.0.0.1` / `localhost` | GKE (bouclage du side-car Cloud SQL Auth Proxy) | TCP en clair | Aucune variable définie — le proxy termine déjà le TLS vers Cloud SQL |
| une IP privée | L'une ou l'autre | TCP direct | Identique au cas du socket : `PGSSLMODE=no-verify`, `KNEX_REJECT_UNAUTHORIZED_SSL_CERTIFICATE=false` |

**N'ajoutez pas `?sslmode=...` (ou tout autre paramètre de requête) directement à `DATABASE_URL`.** Il est ignoré pour deux raisons différentes selon le chemin de code qui gère la connexion, il ne s'agit donc pas d'un comportement uniforme où « les paramètres de requête sont ignorés » : le **runtime Sails** l'ignore parce que le `url.parse()` hérité de `machinepack-postgresql` supprime tous les paramètres de requête avant que `pg.Pool` ne soit construit ; la **CLI de migration** l'ignore parce que Knex lui-même n'analyse pas du tout les paramètres de requête de sa chaîne de connexion (un comportement distinct, sans rapport, documenté par Knex). Deux bibliothèques différentes, deux raisons différentes — même résultat pratique : seules les variables d'environnement `PGSSLMODE`/`KNEX_REJECT_UNAUTHORIZED_SSL_CERTIFICATE` contrôlent réellement le comportement TLS. Le point d'entrée affiche une ligne `[cloud-entrypoint]` indiquant la branche empruntée — utile lors du diagnostic des problèmes de connexion.

Aucun problème d'encodage d'URL n'est spécifique à Planka au-delà de la règle standard pour tout DSN d'autorité d'URL : le point d'entrée encode en URL l'utilisateur et le mot de passe de la base de données en shell POSIX pur (l'image officielle est Node/Alpine avec `/bin/sh` mais sans `python3`).

---

## 5. Image de conteneur et point d'entrée {#5-container-image-and-entrypoint}

L'image personnalisée est un **wrapper léger construit `FROM
ghcr.io/plankanban/planka:<version>`** (l'image officielle du mainteneur — pas l'image communautaire `linuxserver/planka`) avec un point d'entrée cloud (`entrypoint.sh`) superposé. Le tag de l'image de base est piloté par un ARG de build `PLANKA_VERSION` spécifique à l'application — **non** le `APP_VERSION` générique, que le socle injecte dans `build_args` et qui écraserait autrement le tag `FROM`. L'image est construite via Cloud Build et mise en miroir dans Artifact Registry (`enable_image_mirroring = true`).

Le point d'entrée s'exécute avant le démarrage de Planka et :

- **Compose `DATABASE_URL`** tel que décrit au § 4.
- **Dérive `BASE_URL`** à partir des `CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL` injectés. Planka construit toutes les URL absolues — liens de pièces jointes, notifications par e-mail et URI de redirection OIDC si un SSO optionnel est configuré — à partir de `BASE_URL`, il doit donc correspondre à l'hôte visible par le navigateur. Les opérateurs peuvent remplacer `BASE_URL` pour un domaine personnalisé.
- **Trouve l'adresse du visiteur.** Planka limite les mauvaises connexions par adresse et la récupère à partir de `X-Forwarded-For`. Les modules GKE et Cloud Run définissent `TRUSTED_PROXY_HOPS`, le nombre d'entrées que Google ajoute à cet en-tête : 2 derrière un équilibreur de charge (passerelle GKE, ou Cloud Run avec Cloud Armor ou CDN), 1 sur Cloud Run sans, 0 derrière un LoadBalancer GKE simple. Le point d'entrée définit ensuite `TRUST_PROXY` et le `http.trustProxy` de Sails, de sorte qu'une adresse écrite par un visiteur dans l'en-tête soit ignorée. Avec un CDN d'une autre entreprise devant le site, ajoutez 1 dans `environment_variables`.
- **Ne définit pas `PORT`.** Cloud Run réserve la variable d'environnement `PORT` (il auto-injecte `PORT=1337`) et rejette toute valeur fournie par l'utilisateur ; Planka utilise par défaut 1337, ce qui correspond à `container_port` sur les deux plateformes.
- **Passe le relais** à la propre commande de démarrage de l'image (`./start.sh`, qui exécute `node db/init.js` pour les migrations/l'amorçage, puis démarre le serveur).

Le wrapper est un script POSIX-`sh` (l'image officielle est Node/Alpine sans `python3`), l'encodage en URL des identifiants de base de données est donc effectué en shell pur.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

La valeur par défaut interne de `Planka_Common` pour `startup_probe`/`liveness_probe` cible le **chemin racine `/`**, correspondant à la véritable cible de contrôle de santé non authentifiée de Planka — l'image officielle fournit `server/healthcheck.js`, qui effectue un GET HTTP simple vers `localhost:1337` sans **aucun chemin** et vérifie le code HTTP 200 :

- **Sonde de démarrage (startup probe)** — HTTP `GET /`, délai initial de 60 secondes, période de 15 secondes, seuil de 30 échecs (une large fenêtre de premier démarrage).
- **Sonde de vivacité (liveness probe)** — HTTP `GET /`, délai initial de 60 secondes, période de 30 secondes, seuil de 3 échecs.

**Remarque.** Les modules d'application (`Planka_CloudRun`/`Planka_GKE`) déclarent leurs *propres* variables `startup_probe`/`liveness_probe` et les transmettent aux entrées de ce module portant le même nom — ce qui remplace la valeur par défaut ci-dessus. Ces variables de module d'application ont désormais également pour valeur par défaut `path = "/"` (cette divergence, héritée de la source du clone Logto à partir de laquelle cet ensemble de modules a été échafaudé, a été corrigée), de sorte que les deux couches s'accordent sur la véritable cible de santé non authentifiée de Planka.

---

## 7. Stockage objet {#7-object-storage}

Un seul compartiment **Cloud Storage** (suffixe `storage`, classe `STANDARD`, prévention de l'accès public `enforced`, pas de versionage d'objets) est déclaré ici et provisionné par le socle, pour les pièces jointes d'éléments, les avatars et les images d'arrière-plan de cartes, et monté via GCS FUSE sur `/app/data` — le chemin de base des téléchargements de Planka, sous lequel vit chaque type de téléchargement — avec `uid=1000`/`gid=1000` afin que l'utilisateur non root de l'application puisse écrire. `enable_gcs_storage_volume = false` supprime le montage (`Planka_GKE` le fait lorsqu'un PVC de bloc est activé au même chemin). Les *données* des tableaux/cartes/listes ne sont pas affectées dans les deux cas — elles sont stockées dans PostgreSQL. Listez-les avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~planka"
```

---

Pour la configuration spécifique à Planka et orientée utilisateur (variables par groupe, sorties et comment explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Planka_GKE](Planka_GKE.md)** et **[Planka_CloudRun](Planka_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Planka sur Google Cloud Run](Planka_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Planka sur GKE Autopilot](Planka_GKE.md) — cette configuration déployée sur GKE.
