---
title: "Chibisafe Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Chibisafe — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Chibisafe_Common.md @ 2ea88681 sha256:df00f42abbda -->

# Chibisafe Common — Configuration d'application partagée {#chibisafe-common--shared-application-configuration}

`Chibisafe_Common` est la **couche application partagée** pour Chibisafe. Elle n'est pas déployée de manière autonome ; à la place, elle fournit la configuration spécifique à Chibisafe sur laquelle s'appuient à la fois [Chibisafe_GKE](Chibisafe_GKE.md) et [Chibisafe_CloudRun](Chibisafe_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est important — même image personnalisée, même point d'entrée, même modèle fixe « sans base de données », même compartiment de stockage provisionné automatiquement. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut et les spécificités observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Chibisafe, consultez les guides de plateforme ([Chibisafe_GKE](Chibisafe_GKE.md), [Chibisafe_CloudRun](Chibisafe_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Chibisafe_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques / d'identification | Génère une `ADMIN_PASSWORD` aléatoire de 24 caractères dans **Secret Manager** lorsque `enable_api_key = true` (par défaut `true` dans les deux modules de plateforme, `false` dans cette couche) | Injecté automatiquement lorsqu'il est activé ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Combine les trois conteneurs d'amont — le backend `chibisafe/chibisafe-server` (image de base), le front-end `chibisafe/chibisafe` Next.js et un proxy inverse Caddy — en **une seule image personnalisée** dotée d'un point d'entrée de relocalisation et de supervision ; compilation via Cloud Build à l'aide d'un argument de build `CHIBISAFE_VERSION` spécifique à l'application | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe `database_type = "NONE"` — Chibisafe n'a **aucune dépendance Cloud SQL** ; l'état réside entièrement dans SQLite sur le volume monté | §Database dans les guides de plateforme (toutes les variables `database_*`/`db_*` sont inertes) |
| Bootstrap de base de données | Aucun — aucun job `db-init` n'est injecté ; `initialization_jobs` n'est accepté que pour les jobs personnalisés fournis par l'utilisateur | Sortie `initialization_jobs` (vide sauf si fourni par l'utilisateur) |
| Stockage objet | Déclare le compartiment Cloud Storage `storage` toujours présent qui prend en charge le montage `/data` unique | Sortie `storage_buckets` |
| Paramètres de base | Définit l'environnement Chibisafe de référence : `NODE_ENV=production` ; omet délibérément `PORT` (les variables `HOST`/`PORT` par processus sont définies par le point d'entrée) ; le port de conteneur `8000` est le proxy Caddy (interface web sur `/`, API sous `/api`, référence OpenAPI sur `/docs`, fichiers téléversés par nom) | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Déclare les sondes de démarrage/de vivacité par défaut au niveau de Common (`path = "/api/health"`, via le proxy) — les deux variantes de plateforme déclarent leurs propres variables `startup_probe`/`liveness_probe` avec le même chemin, et ce sont celles-ci qui sont déployées | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Contrairement aux applications qui nécessitent une clé de chiffrement ou un secret de signature JWT, le propre backend de Chibisafe gère sa session et la gestion de ses identifiants en interne ; `Chibisafe_Common` propose une valeur générée :

- **`ADMIN_PASSWORD`** (suffixe du nom de secret `api-key`) — une chaîne alphanumérique aléatoire de 24 caractères (`random_password.api_key`, `special = false`), créée lorsque `enable_api_key = true` (la valeur par défaut dans `Chibisafe_CloudRun` et `Chibisafe_GKE`). Le backend chibisafe-server l'utilise comme mot de passe du compte propriétaire `admin` lors de la création initiale de ce compte. Avec `enable_api_key = false`, le compte utilise le mot de passe amont bien connu `admin`. La valeur est transmise uniquement au processus backend ; le point d'entrée la supprime de l'environnement du front-end et de Caddy. Il s'agit d'un **premier** mot de passe : la rotation ultérieure du secret ne modifie pas le compte. C'est un mot de passe aléatoire simple, pas une clé cryptographique ; rien ici dont la rotation corromprait les données stockées (contrairement aux applications qui détiennent une clé de chiffrement au niveau de l'application).
- **Sites existants.** À chaque démarrage de conteneur, avant que quoi que ce soit n'écoute, `scripts/known-password.cjs` vérifie le compte `admin`. Tant que le mot de passe bien connu `admin` fonctionne encore, il est remplacé par `ADMIN_PASSWORD`. Un mot de passe choisi par le propriétaire n'est jamais modifié. Si la vérification échoue, le conteneur s'arrête avec une erreur.
- Le module exécute également `cleanup_orphaned_secrets` sur le même ID de secret avant de le créer, et subordonne les sorties du secret lui-même à un délai d'attente (settling time) de 30 secondes `time_sleep` afin que les ressources dépendantes (l'injection de variables d'environnement secrètes de la plateforme) ne se concurrencent pas lors de la propagation du secret.

Récupérer le secret après le déploiement (présent uniquement si `enable_api_key = true`) :

```bash
# List the secret for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~chibisafe AND name~api-key"

# Read the current value:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Chibisafe n'a pas de base de données, il n'y a donc pas de mot de passe de base de données géré séparément à croiser ici (contrairement aux applications documentées sous [App_Common](App_Common.md) qui s'appuient sur le modèle de secret de base de données partagé du socle).

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Chibisafe ne nécessite **aucune base de données externe**. `Chibisafe_Common` intègre en dur `database_type = "NONE"` (ainsi que `db_name = ""`, `db_user = ""` et `enable_cloudsql_volume = false`) directement dans sa sortie `config` — celles-ci ne sont transmises depuis aucune variable, de sorte qu'aucune configuration par un opérateur ne peut activer une instance Cloud SQL pour cette application. Aucun job `db-init` n'est jamais injecté ; `initialization_jobs` transmet simplement tous les jobs personnalisés fournis par l'appelant (utiles uniquement pour un chargement de données sur mesure, jamais pour la configuration du schéma).

Tout l'état de Chibisafe — le ou les fichiers de base de données SQLite, les fichiers téléversés et les journaux (logs) — réside sur un montage persistant unique à l'emplacement `/data` (un volume GCS Fuse sur Cloud Run, un PersistentVolumeClaim par blocs sur GKE). Il n'y a aucun client `psql`/`mysql` pour s'y connecter ; inspectez plutôt les données directement :

```bash
# Cloud Run (GCS Fuse-backed bucket):
gcloud storage ls gs://<data-bucket>/database gs://<data-bucket>/uploads gs://<data-bucket>/logs

# GKE (block PVC):
kubectl exec -n "$NAMESPACE" <pod-name> -- ls -la /data/database /data/uploads /data/logs
```

Le nom du compartiment ou du PVC se trouve dans les sorties de déploiement de la plateforme (`storage_buckets` sur Cloud Run, le PVC répertorié sous `kubectl get pvc` sur GKE).

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'amont livre Chibisafe sous forme de trois conteneurs (backend, front-end Next.js, proxy inverse Caddy). Les socles RAD déployant un conteneur par service et les conteneurs d'accompagnement (sidecars) d'App_CloudRun n'ayant pas de pipeline de build, l'image personnalisée (`modules/Chibisafe_Common/scripts/Dockerfile`) embarque **la pile complète** :

| Chemin dans l'image | Contenu |
|---|---|
| `/app` | `chibisafe/chibisafe-server:<CHIBISAFE_VERSION>` — le backend, utilisé comme image de base (possède la base de données SQLite et les téléversements) ; son `CMD` d'amont est conservé |
| `/opt/chibisafe-web` | `chibisafe/chibisafe:<CHIBISAFE_VERSION>` — le front-end autonome Next.js (`server.js`, `.next/`, `public/`, `node_modules/`) ; l'amont publie les deux tags ensemble, un seul ARG épingle donc les deux |
| `/usr/bin/caddy` | Binaire Caddy statique, Caddy `2.11.4` |
| `/etc/caddy/Caddyfile` | Routage, adapté du fichier `Caddyfile` d'amont (`scripts/Caddyfile`) |

`tini` est le PID 1 : il récupère les processus orphelins et transmet le signal `SIGTERM` de la plateforme à l'ensemble du groupe de processus du point d'entrée.

Le build lit son propre ARG `CHIBISAFE_VERSION` plutôt que l'argument générique `APP_VERSION` injecté par le socle (qui forcerait autrement `application_version = "latest"` sur un tag d'image qui n'existe pas) ; le fichier `Chibisafe_Common` de `main.tf` associe `application_version == "latest"` à la valeur par défaut épinglée `v6.7.0` au moment du build.

Le point d'entrée (`entrypoint.sh`) a deux responsabilités. La première est de **relocaliser l'état mutable du backend sur le montage persistant unique de la plateforme** (identique à la version précédente centrée uniquement sur le backend) :

- L'image d'amont conserve trois répertoires frères sous son WORKDIR (`/app`) : `/app/database` (SQLite), `/app/uploads` (fichiers/miniatures) et `/app/logs`. La plateforme fournit au conteneur un volume persistant monté à l'emplacement `/data` (`CHIBISAFE_DATA_ROOT`, par défaut `/data`).
- Pour chacun des trois répertoires, le point d'entrée crée le sous-répertoire correspondant sous `/data`, migre tout contenu initialisé par l'image vers celui-ci lors du premier démarrage (uniquement si la destination est vide et que la source contient des données), supprime le répertoire d'origine dans l'image et le remplace par un lien symbolique pointant vers `/data`. Les répertoires déjà dotés d'un lien symbolique ne sont pas modifiés, ce qui rend cette opération idempotente lors des redémarrages.
- Il n'y a **aucune traduction de variable d'environnement `DB_*`** ni **aucune correction d'URL** dans ce point d'entrée (contrairement aux applications dotées d'un backend Cloud SQL ou d'une URL de service prédite à corriger) — `database_type = "NONE"` signifie qu'il n'y a rien à référencer par un alias, et Chibisafe n'a pas d'URL de webhook/OAuth sortante nécessitant une correction à l'exécution (runtime).

La seconde est d'**exécuter et superviser trois processus** :

| Processus | Écoute sur | Rôle / Service |
|---|---|---|
| Caddy | `0.0.0.0:${PORT:-8000}` — le port du conteneur, le seul écouteur vers lequel la plateforme achemine le trafic | Toutes les requêtes ; routage ci-dessous |
| Backend — l'image `CMD` (`yarn workspace @chibisafe/backend start`, qui exécute `prisma migrate deploy` en premier) | `127.0.0.1:18000`, bouclage (loopback) uniquement | `/api/*`, `/docs*` |
| Front-end — `node server.js` dans `/opt/chibisafe-web` | `127.0.0.1:18001`, bouclage (loopback) uniquement | L'interface web |

- **Échec rapide (Fail-fast).** Si **l'un** des trois s'arrête, le point d'entrée arrête les deux autres et le conteneur s'arrête avec le statut 1, afin que Cloud Run / GKE le redémarre. Cette approche a été préférée à supervisord, qui redémarre (ou finit par abandonner) un programme mort à l'intérieur d'un conteneur qui a toujours l'air sain — un front-end mort renverrait des erreurs sur `/` derrière une sonde `/api/health` au vert.
- **Protection des ports.** Un port de conteneur de `18000` ou `18001` entre en collision avec un port interne ; le point d'entrée journalise une erreur fatale et le conteneur refuse de démarrer.
- **Routage** (Caddyfile amont `v6.7.0`, dans l'ordre de l'amont) :
  1. tout chemin nommant un fichier sous le répertoire des téléversements (`/data/uploads`) est servi directement par Caddy — le backend ne sert pas les téléversements en production ;
  2. `/api/*` → backend (l'API REST) ;
  3. `/docs*` → backend (la référence OpenAPI Scalar) ;
  4. tout le reste → front-end (l'interface web sur `/`, par ex. `/dashboard`, `/login`).
- **Écarts par rapport au Caddyfile d'amont.** L'en-tête `Host` du client est **préservé** (l'amont le réécrit), de sorte que les liens de fichiers générés par le backend à partir de `Host` sont corrects sans qu'il soit nécessaire de configurer « Serve uploads from ». `X-Forwarded-For`/`X-Real-IP` sont **définis sur l'adresse IP client résolue de Caddy** plutôt que transférés depuis le client (seuls les équilibreurs de charge de Google, l'adresse de l'équilibreur de charge propre au site et l'adresse interne de Cloud Run sont approuvés, jamais les plages privées ; sélection stricte la plus à droite), car le backend fait confiance à l'entrée `X-Forwarded-For` la plus à gauche et la limitation de débit (rate limiting) ainsi que les bannissements s'y fient. HTTP en clair uniquement — TLS se termine sur le frontal de Cloud Run / l'équilibreur de charge GKE.
- **Front-end → backend.** Le rendu côté serveur (SSR) appelle directement le backend sur `BASE_API_URL=http://127.0.0.1:18000`, défini par le point d'entrée — rien ne repose sur l'interpolation par Cloud Run de `$(VAR)`, ce qu'il ne fait pas. Le navigateur appelle la même origine `/api`.

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

`Chibisafe_Common` établit une référence minimale afin que la pile écoute correctement sur les deux plateformes :

- **`NODE_ENV = "production"`** est toujours défini (fusionné avec et inscriptible par `var.environment_variables`). `HOST = "0.0.0.0"` n'est **plus** défini à l'échelle du conteneur : `HOST`/`HOSTNAME`/`PORT` pour les deux processus Node sont définis processus par processus par le point d'entrée (bouclage, ports internes fixes), car une valeur globale au conteneur serait lue par les deux en même temps.
- **`PORT` n'est délibérément jamais injecté.** Cloud Run réserve le nom de variable d'environnement `PORT` et le définit automatiquement à partir de `container_port` ; l' définir explicitement ici renverrait une erreur 400 sur l'appel de création de service Cloud Run. GKE ne réserve pas `PORT` ; le proxy Caddy écoute sur `${PORT:-8000}`, et `8000` y vaut `container_port`.
- **Le port du conteneur `8000`** est le proxy Caddy. C'est le même port que celui utilisé par la version précédente centrée uniquement sur le backend (pour le backend), de sorte qu'une mise à jour (UPDATE) d'un déploiement existant conserve son port.
- **`enable_postgres_extensions = false`**, **`postgres_extensions = []`**, **`additional_services = []`** — tous codés en dur ; il n'y a pas de service secondaire ou d'extension de base de données à configurer.

Les ajustements spécifiques à la plateforme sont effectués par les modules *variants*, et non par `Chibisafe_Common` lui-même, mais ils importent pour comprendre la configuration partagée :

- **Cloud Run** fusionne sa propre variable `var.container_port` dans la configuration de sortie de `Chibisafe_Common` (`chibisafe.tf`), de sorte que la modification de cette variable modifie effectivement le port routé. La variable équivalente de GKE n'est **pas** transmise — le port du conteneur y est fixé à la valeur `8000` de Common.
- **La source du montage `/data` diffère.** Les deux variantes transmettent directement leur propre variable `gcs_volumes`, mais `enable_gcs_storage_volume` (qui contrôle si le compartiment toujours créé `storage` est réellement monté sur `/data` via GCS Fuse) est calculé différemment : Cloud Run conserve la valeur par défaut de Common (`true` — GCS Fuse est la seule option de stockage de Cloud Run), tandis que GKE la définit sur `!stateful_pvc_enabled` (par défaut `false`, puisque `stateful_pvc_enabled = true` par défaut sur GKE) de sorte que le PVC par blocs du StatefulSet — et non le compartiment GCS — occupe `/data`, évitant ainsi un double montage.
- **`enable_redis` et `enable_cloudsql_volume` sont décidés au-dessus de cette couche.** `Chibisafe_Common` ne déclare aucun variable `enable_redis` ; le module `main.tf` propre à chaque variante intègre en dur `enable_redis = false` dans son appel au module de socle, quelle que soit la valeur d'une variable mise en miroir. `enable_cloudsql_volume = false` **est** défini à l'intérieur de `Chibisafe_Common` lui-même (codé en dur dans la sortie `config`, §3) — chaque variante en hérite inconditionnellement.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

`Chibisafe_Common` déclare ses propres variables `startup_probe`/`liveness_probe` avec une valeur par défaut de `path = "/api/health"`. Les deux variantes de plateforme déclarent leurs propres variables `startup_probe`/`liveness_probe` (même chemin) et transmettent leurs propres valeurs directement dans les entrées de ce module (`main.tf`), de sorte que la valeur choisie par la variante est celle qui atteint le conteneur.

**Pourquoi `/api/health`.** La sonde passe **par le proxy Caddy** jusqu'au backend, de sorte qu'un code 200 prouve que les deux fonctionnent. La route renvoie un littéral `200 {"status":"yes"}` sans authentification, ce que kubelet accepte, tout comme le test de santé de la passerelle GKE (qui nécessite exactement un code 200). `/` n'est pas utilisé bien qu'il serve désormais l'interface web : son code d'état relève du choix du front-end, et non d'un signal de santé. Un front-end qui meurt est tout de même détecté, car il entraîne la chute de tout le conteneur (§4).

- **Chibisafe_CloudRun** définit par défaut ses variables `startup_probe`/`liveness_probe` sur **`path = "/api/health"`**.
- **Chibisafe_GKE** fait de même et transmet les deux à `App_GKE` (`main.tf`) ; la sonde de vivacité `HealthCheckPolicy` de la passerelle reflète la sonde de santé.

Les deux variantes embarquent également des variables `health_check_config`/`startup_probe_config` (déclarées uniquement pour la mise en miroir des variables du socle), qui ont désormais pour valeur par défaut `path = "/api/health"` également. Elles sont **remplacées** — les socles récupèrent les sondes à partir de la configuration du module construite à partir de `startup_probe`/`liveness_probe` — elles n'ont donc aucun effet sur la sonde déployée ; modifiez plutôt `startup_probe`/`liveness_probe`.

**Statut :** l'image de la pile complète n'a pas encore été compilée ni déployée ; la disposition des processus, le routage et le comportement des sondes décrits ici proviennent du module source et de la version `v6.7.0` de l'amont, et non d'un déploiement en direct.

---

## 7. Stockage objet {#7-object-storage}

Un compartiment **Cloud Storage** unique et toujours présent (`name_suffix = "storage"`) est déclaré ici et provisionné par le socle :

- `storage_class = "STANDARD"`, `force_destroy = true`, `versioning_enabled =
  false`, `public_access_prevention = "enforced"`.
- `location` est laissé vide afin que le socle le résolve via `coalesce(bucket.location, local.region)` — l'épingler ici pourrait forcer le remplacement du compartiment (à l'emplacement immuable) lors d'un nouvel apply ultérieur dans une région différente.
- Ce compartiment sert de magasin de stockage sous-jacent pour l'ensemble du montage `/data` décrit dans les sections §3/§4/§5. Le fait qu'il soit réellement *monté* (plutôt que simplement provisionné) dépend de la plateforme : toujours monté sur Cloud Run, monté sur GKE uniquement lorsque le PVC par blocs du StatefulSet est désactivé.
- Des volumes supplémentaires peuvent être superposés via `var.gcs_volumes`, concaténés avec le volume toujours présent `/data` dans `main.tf`.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~chibisafe"
```

---

Pour la configuration spécifique à Chibisafe et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Chibisafe_GKE](Chibisafe_GKE.md)** et **[Chibisafe_CloudRun](Chibisafe_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Chibisafe sur Google Cloud Run](Chibisafe_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Chibisafe sur GKE Autopilot](Chibisafe_GKE.md) — cette configuration déployée sur GKE.
