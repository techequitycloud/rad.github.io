---
title: "Medusa Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Medusa — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Medusa_Common.md @ 2ea88681 sha256:51319bc10ce6 -->

# Medusa Common — Configuration d'application partagée {#medusa-common--shared-application-configuration}

`Medusa_Common` est la **couche d'application partagée** pour Medusa. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Medusa sur laquelle s'appuient à la fois [Medusa_GKE](Medusa_GKE.md) et [Medusa_CloudRun](Medusa_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Étant donné que Medusa ne dispose d'**aucun image Docker officielle**, cette couche gère également la recette de build à partir des sources — une responsabilité que la plupart des modules `*_Common` de ce catalogue ne portent pas, puisqu'ils encapsulent généralement une image amont préconstruite à la place. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Medusa, consultez les guides de plateforme ([Medusa_GKE](Medusa_GKE.md), [Medusa_CloudRun](Medusa_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Medusa_Common | Où cela apparaît |
|---|---|---|
| Build d'image à partir des sources | Gère le Dockerfile multi-stage qui clone `medusajs/dtc-starter` et exécute `medusa build` — il n'y a pas d'image amont à encapsuler | Sortie `container_image` ; `container_build_config` |
| Secrets cryptographiques | Génère `JWT_SECRET`, `COOKIE_SECRET` (tous deux obligatoires en production), et un mot de passe administrateur initialisé, le tout dans **Secret Manager** | Injectés automatiquement ; récupération via Secret Manager (voir ci-dessous) |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de base de données + chaîne d'initialisation en 4 étapes | Définit `db-init` → `medusa-migrate` → `medusa-verify` → `medusa-admin-create`, chacune dépendant de la précédente | Sortie `initialization_jobs` |
| Stockage objet | Déclare toujours un bucket GCS et le monte sur `/server/static`, où Medusa conserve les fichiers importés. Lorsque `enable_gcs_storage = true`, crée également un compte de service dédié ainsi qu'une clé HMAC et définit les variables `S3_*` ; l'image construite ne les utilise pas, de sorte que Medusa n'est pas basculé vers S3 | Sorties `storage_buckets` / `storage_sa_email` ; `config.gcs_volumes` |
| Paramètres principaux | Définit `MEDUSA_WORKER_MODE = "shared"`, `STORAGE_PROVIDER`, et de manière conditionnelle `REDIS_URL` / `S3_*` | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/health` | §Observability dans les guides de plateforme |

---

## 2. Le build à partir des sources {#2-the-from-source-build}

Medusa ne publie aucune image Docker officielle. `Medusa_Common` définit `image_source =
"custom"` et pointe Cloud Build vers un Dockerfile situé dans `scripts/` avec l'argument de build `MEDUSA_STARTER_REF` — le commit du modèle de monorepo `medusajs/dtc-starter` à compiler. Seul `apps/backend` (le serveur Medusa + l'interface d'administration intégrée, même processus et même port) est compilé ; `apps/storefront`, une application vitrine Next.js distincte, est explicitement hors du périmètre de ce module.

Le build utilise un Dockerfile en deux étapes :

1. **Builder** (`node:22-alpine` + git/python3/make/g++ + `pnpm@10`) : clone `dtc-starter` à l'emplacement `$MEDUSA_STARTER_REF`, `pnpm install --frozen-lockfile` à la racine du monorepo, puis `pnpm build` à l'intérieur de `apps/backend`. Cela produit une application autonome **autocontenue** à l'emplacement `.medusa/server`, dotée de sa propre `package.json`.
2. `.medusa/server` est copié vers `/server-build` — un répertoire vierge sans `pnpm-workspace.yaml` ancêtre — avant que `pnpm install --prod` ne s'y exécute.
3. **Runtime** (`node:22-alpine`, `NODE_ENV=production`) : copie le résultat du build installé ainsi que `entrypoint.sh`, et expose le port 9000.

### Pourquoi l'étape de copie vers `/server-build` existe {#why-the-copy-to-server-build-step-exists}

`.medusa/server` est produit *à l'intérieur* de `/build`, qui — en tant que racine du monorepo cloné — est lui-même une racine d'espace de travail pnpm (il possède un `pnpm-workspace.yaml`). pnpm détecte automatiquement les racines d'espaces de travail en remontant l'arborescence des répertoires ; par conséquent, un run de `pnpm install --prod` naïf exécuté directement à l'intérieur de `.medusa/server` alors qu'il est toujours imbriqué sous `/build` traite silencieusement le résultat du build autonome comme faisant partie de l'espace de travail *externe* (les logs de build affichent `"Scope: all 3
workspace projects"` et une invite "reinstall from scratch?" répondant automatiquement par l'oui) et **n'écrit aucun `node_modules` du tout**. L'image d'exécution résultante ne contenait aucun `node_modules` et aucun binaire CLI `medusa` — ce qui a été confirmé localement via `docker run` : `sh: medusa: not found`. La copie vers un répertoire ne comportant aucun `pnpm-workspace.yaml` ancêtre force une véritable installation autonome. Ce problème a été entièrement détecté grâce à des tests Docker locaux avant qu'aucun déploiement cloud ne soit tenté, et constitue une leçon durable pour tout futur Dockerfile construit à partir des sources sur un monorepo à espace de travail pnpm/npm.

`application_version` ne sélectionne **pas** ce qui est compilé — le Dockerfile n'a aucun `ARG` qui le consomme. Seul `MEDUSA_STARTER_REF` (un commit fixe) contrôle quelle branche est clonée, de sorte que chaque build récupère ce qui est actuel sur cette branche ; un build entièrement épinglé et reproductible nécessite de surcharger `container_build_config.build_args` avec un tag ou un commit spécifique.

---

## 3. Secrets cryptographiques dans Secret Manager {#3-cryptographic-secrets-in-secret-manager}

Trois secrets sont générés automatiquement et stockés dans Secret Manager :

- **`JWT_SECRET`** — une chaîne alphanumérique aléatoire de 32 caractères. Obligatoire en production ; Medusa génère une erreur au démarrage s'il n'est pas défini.
- **`COOKIE_SECRET`** — une chaîne alphanumérique aléatoire de 32 caractères, de la même classe obligatoire que `JWT_SECRET`.
- **Mot de passe administrateur** — une chaîne alphanumérique aléatoire de 20 caractères, consommée directement par le job d'initialisation `medusa-admin-create` (il n'est pas injecté en tant que variable d'environnement d'exécution dans le conteneur principal). Récupérez-le avec :

```bash
gcloud secrets versions access latest --secret=<admin-password-secret-id> --project "$PROJECT"
```

L'ID du secret apparaît via la sortie `admin_password_secret_id` de `Medusa_Common` (et est accessible indirectement via le déploiement de la plateforme). Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~jwt-secret OR name~cookie-secret OR name~admin-password"
```

---

## 4. Moteur de base de données et chaîne d'initialisation en quatre étapes {#4-database-engine-and-the-four-stage-initialization-chain}

Medusa nécessite **PostgreSQL 15** ; le moteur est fixe et aucun autre moteur n'est pris en charge. Contrairement aux modules où l'application migre son propre schéma au démarrage, les migrations de Medusa sont délibérément tenues à l'écart du chemin de démarrage du conteneur principal — quatre jobs séquentiels s'exécutent à la place, chacun dépendant du précédent :

1. **`db-init`** (`postgres:15-alpine`) — attend la base de données, crée le rôle d'application (`LOGIN`, `CREATEDB`) et la base de données possédée par ce rôle, accorde les privilèges sur la base de données et le schéma `public`, et installe au mieux les extensions `uuid-ossp` et `postgis` (`postgis` est ignorée avec un avertissement si elle n'est pas disponible). Signal au proxy d'authentification Cloud SQL (Cloud SQL Auth Proxy) de s'arrêter à la fin.
2. **`medusa-migrate`** — exécute `npx medusa db:migrate` directement via la CLI, sur l'image Medusa déjà construite (2 vCPU / 2 Gio, délai d'attente de 30 minutes, 3 essais). **Ce job exécutait à l'origine `npm run predeploy`**, suivant la convention mentionnée dans la propre documentation de déploiement de Medusa — mais le `package.json` compilé du modèle `dtc-starter` définit uniquement les scripts `build`, `start`, `dev`, `lint` et `test:*` ; il n'y a pas de script `predeploy`. `npm run predeploy` a échoué `Missing
   script: predeploy`, ce qui n'a pu être découvert qu'au moyen d'une exécution réelle de Cloud Build combinée à un job Cloud Run/GKE (les tests locaux avec de fausses informations d'identification de base de données n'allaient jamais jusque-là). Le problème a été corrigé en invoquant directement la CLI `medusa`.
3. **`medusa-verify`** (`postgres:15-alpine`) — un job de garde. Un échec de job d'initialisation ne fait **pas** échouer le apply du module de lui-même dans ce socle, de sorte qu'un `medusa-migrate` exécuté en concurrence ou ayant échoué pourrait autrement laisser un service d'apparence saine pointant vers une base de données **vide**. `medusa-verify` se connecte après `medusa-migrate`, compte les tables dans le schéma `public`, et **fait échouer le apply** (de manière bruyante, et non silencieuse) s'il n'en trouve aucune. Vérifié en direct en production : `"public schema has 146
   table(s)"` enregistré dans les logs lors d'un déploiement réussi.
4. **`medusa-admin-create`** — exécute `npx medusa user -e <email> -p <password>` sur l'image construite pour créer la première connexion administrateur, en utilisant le secret de mot de passe administrateur généré automatiquement et `var.admin_email` (par défaut `admin@example.com`). Vérifié en direct : `"User created successfully."` enregistré dans les logs.

Ces quatre jobs peuvent être relancés en toute sécurité ; inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

---

## 5. `entrypoint.sh` {#5-entrypointsh}

Le fichier `ENTRYPOINT` de l'image d'exécution s'exécute avant que `exec "$@"` ne passe la main à `CMD` (ou au `args` d'un job d'initialisation) :

- **Construit `DATABASE_URL`** à partir des éléments `DB_HOST` / `DB_IP` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` / `DB_PORT` injectés par la plateforme. Un `DB_HOST` sur socket Unix (`enable_cloudsql_volume = true`, Cloud Run) bascule vers TCP via `DB_IP` avec `sslmode=require`, étant donné que le client Postgres de Medusa requiert un DSN avec autorité URL et que les deux-points d'un chemin de socket cassent l'analyse syntaxique de l'URL. Sur GKE, un `DB_HOST` de type `127.0.0.1`/`localhost` (le sidecar Cloud SQL Auth Proxy) utilise `sslmode=disable` puisque le proxy termine déjà le TLS.
- **Construit `REDIS_URL`** à partir de `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` lorsqu'il n'est pas déjà défini par la configuration propre à `Medusa_Common` — c'est le chemin emprunté lorsque `redis_host` a été laissé vide et que la plateforme a injecté l'IP de la machine virtuelle NFS en tant que `REDIS_HOST`.
- **Définit `MEDUSA_BACKEND_URL`** à partir de `CLOUDRUN_SERVICE_URL` (Cloud Run) ou `GKE_SERVICE_URL` (GKE) s'il n'est pas déjà configuré.
- **Définit `MEDUSA_WORKER_MODE=shared`** comme valeur par défaut finale.

---

## 6. Paramètres principaux de l'application {#6-core-application-settings}

- **`MEDUSA_WORKER_MODE = "shared"`** (fixe) — une seule instance gère à la fois les requêtes API et les jobs d'arrière-plan, abonnés et workflows de Medusa. La topologie serveur/worker séparée officiellement recommandée par Medusa ne s'articule pas proprement avec un service Cloud Run ou GKE unique, de sorte que ce module exécute toujours les deux dans un seul processus.
- **`STORAGE_PROVIDER`** — `"s3"` lorsque `enable_gcs_storage = true`, sinon `"local"`. L'image construite ne lit pas cette variable. Quelle que soit la valeur, les fichiers importés sont écrits dans `/server/static`, où le bucket de stockage est monté par défaut, de sorte qu'ils survivent à un redémarrage.
- **Redis est requis en production.** Medusa consigne dans les logs `"redisUrl not found. A fake
  redis instance will be used."` et démarre tout de même si Redis est inaccessible — il s'agit d'un comportement de repli pour le développement et les tests, et non d'un mode de production pris en charge ; il n'existe aucune dégradation gracieuse documentée pour un déploiement de longue durée sans Redis.

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les sondes par défaut ciblent `/health` — un point de terminaison sans authentification. La valeur par défaut au niveau `Medusa_Common` est un délai initial de 60 secondes avec un seuil de 20 échecs ; `Medusa_CloudRun` et `Medusa_GKE` remplacent tous deux cette valeur par un délai initial de 120 secondes avec un seuil de 40 échecs (soit environ 12 minutes au total), ce qui constitue la valeur par défaut effective que voient les opérateurs. Vérifié en direct : `curl /health` renvoie `OK` (200), et le serveur en cours d'exécution consigne `"Server is ready on port: 9000"` dans ses logs.

---

## 8. Stockage objet {#8-object-storage}

Un bucket **Cloud Storage** dédié (`gcs-<service_name>-storage`, avec CORS activé pour `GET`/`PUT`/`POST`/`DELETE`/`HEAD`) est toujours déclaré ici et provisionné par le socle, quelle que soit la valeur de `enable_gcs_storage`. Par défaut, il est monté sur `/server/static`, le dossier où Medusa écrit les images de produits et autres fichiers importés, sur Cloud Run et sur GKE. Les propres `gcs_volumes` du propriétaire sont ajoutés à ce point de montage. Il est omis uniquement lorsqu'un autre élément occupe déjà `/server/static` : une entrée `gcs_volumes` du propriétaire avec ce `mount_path`, le disque partagé (`enable_nfs` avec `nfs_mount_path` à ce chemin), ou sur GKE un disque persistant (`stateful_pvc_enabled` avec `stateful_pvc_mount_path` à ce chemin). Les fichiers importés résident alors sur ce point de montage à la place. Les modules de plateforme transmettent ces chemins sous forme de `other_mount_paths`. Cette règle a été vérifiée dans un plan, et non sur un site en cours d'exécution.

Deux modifications dans l'image accompagnent ce point de montage :

- Les images importées obtiennent la propre adresse du site. Auparavant, Medusa attribuait à chaque image importée l'adresse `http://localhost:9000/static/...`, qu'aucun visiteur ne peut ouvrir.
- Les fichiers privés (exportations de commandes et de clients, fichiers d'importation de produits) ne sont plus écrits dans le dossier statique public. Ils vont dans `/server/private` à l'intérieur du conteneur et sont temporaires.

Testé sur de vrais sites le 25 décembre 2026, sur Cloud Run et sur GKE, avec le point de montage par défaut : une image importée possédait l'adresse du site et était toujours présente, identique, après un redémarrage et après un second apply.

**Sites existants :** les fichiers importés avant la mise à jour se trouvaient à l'intérieur du conteneur et sont perdus lorsque la mise à jour le remplace. Rien ne les copie. Les propriétaires doivent les télécharger au préalable.

**Limites connues :** une exportation ne peut pas être téléchargée depuis les pages d'administration pour le moment.

`enable_gcs_storage = true` ne bascule pas Medusa vers S3. Il définit uniquement `STORAGE_PROVIDER = "s3"` ainsi que les variables `S3_*`, et crée un compte de service dédié ainsi qu'une paire de clés d'accès HMAC (clé d'accès / clé secrète), stockées sous forme de secrets `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`. L'image construite ne les utilise pas : son `medusa-config.ts` enregistre uniquement le fournisseur de fichiers local (lu dans le code et le starter épinglé, non testé). Les fichiers importés vont dans `/server/static` dans les deux cas.

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Medusa et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Medusa_GKE](Medusa_GKE.md)** et **[Medusa_CloudRun](Medusa_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Medusa sur Google Cloud Run](Medusa_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Medusa sur GKE Autopilot](Medusa_GKE.md) — cette configuration déployée sur GKE.
