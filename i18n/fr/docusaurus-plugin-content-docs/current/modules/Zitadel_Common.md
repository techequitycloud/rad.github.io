---
title: "Zitadel Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Zitadel — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Zitadel_Common.md @ 2ea88681 sha256:204625317b79 -->

# Zitadel Common — Configuration partagée de l'application {#zitadel-common--shared-application-configuration}

`Zitadel_Common` est la **couche application partagée** pour Zitadel. Elle n'est pas déployée
de manière autonome ; elle fournit plutôt la configuration spécifique à Zitadel sur laquelle
s'appuient à la fois [Zitadel_GKE](Zitadel_GKE.md) et [Zitadel_CloudRun](Zitadel_CloudRun.md),
afin que les deux variantes de plateforme se comportent de manière identique là où cela compte.
Les utilisateurs finaux ne configurent jamais cette couche directement — elle n'a pas
d'entrées d'UI de déploiement propres —, mais comprendre ce qu'elle fournit explique
les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Zitadel, consultez les guides
de plateforme ([Zitadel_GKE](Zitadel_GKE.md), [Zitadel_CloudRun](Zitadel_CloudRun.md)) et
les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Zitadel_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `ZITADEL_MASTERKEY` (exactement 32 octets) et le mot de passe administrateur initial, et les stocke dans **Secret Manager** | Injecté automatiquement sur le conteneur de service ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Construit un wrapper léger **FROM `ghcr.io/zitadel/zitadel`** avec un point d'entrée cloud, via Cloud Build ; mis en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme le seul moteur pris en charge (`database_type = POSTGRES_15`) | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données et le rôle avec `CREATEDB`/`CREATEROLE` et accorde les privilèges sur le schéma | Sortie `initialization_jobs` |
| Stockage objet | Déclare un bucket **Cloud Storage** (suffixe `storage`) | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement Zitadel de base : domaine externe/mode TLS, port, organisation de la première instance + bootstrap de l'admin humain | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de démarrage / de vivacité / de disponibilité (readiness) par défaut ciblant `/debug/healthz` | §Observability dans les guides de plateforme |

Zitadel stocke **l'intégralité** de son état (organisations, utilisateurs, projets, applications,
sessions, clés) dans PostgreSQL. Il n'y a pas de Redis, pas de file d'attente et pas de persistance
basée sur des fichiers pour les données de l'application, de sorte que cette couche ne câble aucun cache
et aucun montage NFS.

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager. Ils sont nommés
`secret-<resource_prefix>-zitadel-masterkey` et
`secret-<resource_prefix>-zitadel-admin-password`.

- **`ZITADEL_MASTERKEY`** — une chaîne alphanumérique aléatoire
  de 32 caractères (exactement 32 octets). Zitadel l'utilise pour chiffrer les données sensibles
  **au repos** dans PostgreSQL (secrets clients, matériel de clés, codes à usage unique).
  Il est transmis au binaire avec `--masterkeyFromEnv` et **doit faire exactement 32 octets et être stable
  d'un redémarrage à l'autre**. Le faire pivoter après le premier démarrage rend toutes les données
  précédemment chiffrées illisibles — traitez-le comme immuable.
- **`ZITADEL_FIRSTINSTANCE_ORG_HUMAN_PASSWORD`** — un mot de passe aléatoire de 20 caractères
  (majuscules + minuscules + chiffres + symboles, en utilisant l'ensemble sécurisé URL/CLI `!@#%^*-_=+`).
  Zitadel initialise l'administrateur humain de la première organisation avec ce mot de passe
  lors du premier démarrage, afin que l'instance ait un propriétaire connu. `PASSWORDCHANGEREQUIRED` est défini à
  `false`, vous permettant ainsi de vous connecter directement avec le
  créditiel généré.

Récupérez les secrets après le déploiement :

```bash
# List this deployment's Zitadel secrets (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~zitadel-masterkey OR name~zitadel-admin-password"

# Read the initial admin password to log in the first time:
gcloud secrets versions access latest \
  --secret="secret-<resource_prefix>-zitadel-admin-password" --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son
secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Zitadel nécessite **PostgreSQL** (v13, v14 ou v15) ; le moteur par défaut et recommandé
est **PostgreSQL 15**, et MySQL n'est pas pris en charge (une règle de validation au moment du plan
rejette tout non-Postgres `database_type`). Lors du premier déploiement, un job unique
(`db-init`) s'exécute en utilisant `postgres:15-alpine` et effectue de manière idempotente les actions suivantes :

1. Résout l'hôte Cloud SQL — un répertoire de sockets Unix (Cloud Run), `127.0.0.1`
   (sidecar GKE Auth Proxy) ou une IP privée — et attend que PostgreSQL accepte les connexions,
2. Crée (ou réconcilie via `ALTER ROLE`) le rôle de l'application avec **`LOGIN`,
   `CREATEDB` et `CREATEROLE`** — ces droits élevés sont requis car Zitadel
   exécute sa propre phase de configuration en tant qu'utilisateur "admin" de Postgres et crée/gère
   ses propres objets de schéma et rôles,
3. Crée la base de données de l'application si elle n'existe pas,
4. Accorde tous les privilèges sur la base de données et accorde/chown le schéma `public` au
   rôle de l'application (PostgreSQL 15 n'accorde plus `CREATE` sur `public` par défaut),
5. Signale au sidecar Cloud SQL Auth Proxy de s'arrêter (`/quitquitquit`) afin que le pod du job
   GKE puisse se terminer.

Le job peut être relancé en toute sécurité. **Zitadel exécute lui-même la création réelle du schéma
et les migrations** — `db-init` prépare uniquement la base de données vide et un rôle suffisamment
privilégié ; voir §5. Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties
de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée cloud {#4-container-image-and-cloud-entrypoint}

L'image amont `ghcr.io/zitadel/zitadel` est **basée sur scratch** — uniquement le binaire
Go statique et les certificats CA, sans `/bin/sh`, `/etc/passwd` ni `/etc/group`.
Le module construit un wrapper léger qui greffe un `busybox` statique dans l'image
afin qu'un point d'entrée shell puisse s'exécuter (conformément à la convention scratch/distroless du dépôt) :

- Le tag de base provient d'un **ARG de build spécifique à l'application `ZITADEL_VERSION`**
  (et non du générique `APP_VERSION`, que le socle injecte et écrase à `latest` — un tag
  que Zitadel ne publie pas toujours). `Zitadel_Common` associe `application_version = "latest"`
  à un tag épinglé connu pour bien fonctionner : `v4.23.2` pour un nouveau site, la dernière
  version de sa propre version majeure pour un site existant (`version.tf`).
- L'image contient également Zitadel 3.4 et `psql`. À son démarrage, le point d'entrée
  demande à la base de données si elle est toujours en version 2 (ou une ancienne version 3).
  Ce n'est qu'alors qu'il exécute `zitadel setup` de la version 3.4 avant que la version 4 ne démarre,
  la seule méthode prise en charge par le créateur ; la version 4 seule s'arrête avec `type eventstore.command2[] does not exist`.
  Si la base de données ne répond pas, Zitadel ne démarre pas.
- Un seul conteneur à la fois modifie la base de données, sous un verrou PostgreSQL qui se termine avec le
  conteneur. Zitadel attend indéfiniment s'il a été tué pendant une étape de base de données
  (`migration already started, will check again in 5 seconds`) ; ici, le démarrage suivant efface cette étape
  (`zitadel setup cleanup`) et la répète. Un site épinglé à la version 2 ou 3 démarre comme avant.
- Une **première installation** interrompue en cours de route peut rester inachevée (`already exists` dans les
  logs à chaque démarrage) : certaines des premières étapes de Zitadel ne peuvent pas être répétées.
  Un tel site n'a jamais été utilisé ; supprimez-le et déployez-le à nouveau. Les étapes d'une mise à jour
  depuis la version 2 peuvent toutes être répétées.
- Il n'y a pas de retour en arrière possible depuis la version 4 : un site épinglé à la version 2 ou 3 refuse
  de démarrer sur une base de données modifiée par la version 4, et indique la solution (la version 4 à nouveau,
  ou une sauvegarde datant d'avant la mise à jour). Tant qu'une mise à jour n'a pas réussi, l'ancienne version
  continues de desservir le site.
- Le point d'entrée est installé avec `COPY --chmod` (pas de `RUN`, qui nécessiterait
  `/etc/group`) et invoqué via le busybox greffé `sh`.
- Le paramètre `CMD` de l'image est `["/app/zitadel", "start-from-init", "--masterkeyFromEnv"]` — il
  ne code **pas** `--tlsMode` en dur. Zitadel traite cet indicateur CLI (pas seulement la
  variable d'environnement `ZITADEL_EXTERNALSECURE`) comme faisant autorité pour savoir s'il est accessible via
  HTTPS, de sorte que l'indicateur est intentionnellement omis de `CMD` et ajouté dynamiquement
  par le point d'entrée à la place (voir ci-dessous) — un `--tlsMode external` codé en dur s'auto-déclarerait
  toujours en HTTPS même sur un déploiement HTTP simple (GKE sans domaine personnalisé), intégrant
  silencieusement des URL `https://` inaccessibles dans les éléments `environment.json` de la Console.

Le point d'entrée cloud (`entrypoint.sh`) s'exécute avant le binaire et, en utilisant une expansion
de paramètre POSIX pure (pas de `sed` — busybox n'a pas de lien symbolique `sed` dans le PATH) :

- **Mappe `DB_*` sur la variable d'environnement discrète `ZITADEL_DATABASE_POSTGRES_*` de Zitadel** — Zitadel
  lit des variables Postgres distinctes, et non un unique `DATABASE_URL`. Le mode SSL
  est ramifié selon l'hôte : un **répertoire de sockets** `/…` → `disable` ;
  un **proxy de boucle locale** `127.0.0.1`/`localhost` → `disable` ;
  sinon une **IP privée** → `require` (Cloud SQL rejette les TCP non chiffrés sur IP privée).
  Le même rôle est utilisé à la fois comme connexion `USER` et `ADMIN` de Zitadel
  (db-init lui a accordé `CREATEDB`/`CREATEROLE`).
- **Dérive `ZITADEL_EXTERNALDOMAIN`** — supprime le schéma et le chemin de l'élément injecté
  `CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL` pour obtenir l'hôte nu. Les opérateurs peuvent
  remplacer `ZITADEL_EXTERNALDOMAIN` pour un domaine personnalisé.
- **Définit `ZITADEL_PORT` à partir de `$PORT`** — Cloud Run réserve et injecte `PORT`
  (= `container_port`) ; le point d'entrée le lit (en se repliant sur `8080` sur GKE où
  `PORT` n'est pas défini) pour que le binaire écoute sur le bon port.
- **Calcule `--tlsMode` à partir de `ZITADEL_EXTERNALSECURE`** (`external` lorsque `"true"`,
  `disabled` sinon) et exécute `zitadel init` et `zitadel setup`, puis exécute `zitadel start --masterkeyFromEnv --tlsMode <mode>`
  en tant que PID 1 — c'est le mécanisme qui permet à l'indicateur de suivre la variable d'environnement au lieu
  d'être fixé par le paramètre `CMD` de l'image.

---

## 5. Paramètres principaux de l'application et comportement au premier lancement {#5-core-application-settings-and-first-run-behaviour}

`Zitadel_Common` établit l'environnement Zitadel de base afin que la plateforme démarre
correctement et dispose d'un propriétaire connu lors du premier démarrage :

- **`start-from-init`** — Zitadel exécute sa **propre configuration + ses migrations
  de schéma (idempotentes)** avant de commencer à desservir le trafic. Il n'y a pas de job de migration
  séparé ; la base de données vide provenant de `db-init` est peuplée par Zitadel lui-même
  lors du premier démarrage.
- **Accès externe** — `ZITADEL_EXTERNALSECURE = "true"`, `ZITADEL_EXTERNALPORT = "443"`,
  `ZITADEL_TLS_ENABLED = "false"` : Zitadel dessert du HTTP/2 en clair en interne et fait confiance
  au LoadBalancer Cloud Run / GKE amont pour terminer le TLS sur `:443`.
- **Port** — le conteneur écoute sur le port **8080** et dessert à la fois les API gRPC et REST
  ainsi que l'interface utilisateur de la Console via HTTP/2.
- **Bootstrap de la première instance** — lors du premier démarrage, Zitadel crée l'organisation initiale
  (`ZITADEL_FIRSTINSTANCE_ORG_NAME`, par défaut `ZITADEL`) et un administrateur humain
  (`ZITADEL_FIRSTINSTANCE_ORG_HUMAN_USERNAME`, par défaut `zitadel-admin`) dont le mot de passe
  est la valeur Secret Manager générée. `PASSWORDCHANGEREQUIRED = "false"` vous permet de vous connecter
  immédiatement avec le créditiel généré.

À la fois `ZITADEL_MASTERKEY` et le mot de passe administrateur sont exposés via la sortie `secret_ids`
afin que la variante les câble sur le conteneur de **service** (le démarrage à partir de l'initialisation
les consomme là, et non dans un job séparé).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage, de vivacité et de disponibilité (readiness) par défaut ciblent **`/debug/healthz`** — un point
de terminaison non authentifié qui renvoie `200` une fois que le serveur HTTP Zitadel est opérationnel.
Une fenêtre de démarrage généreuse prend en compte la configuration et les migrations que Zitadel exécute
lors du premier démarrage :

- **Sonde de démarrage (Startup)** — HTTP `/debug/healthz`, délai initial de 60 secondes, période de 15 secondes,
  30 échecs autorisés (~7,5 minutes après le délai) — suffisamment de temps pour la configuration au premier
  démarrage sur une instance Cloud SQL fraîche.
- **Sonde de vivacité (Liveness)** — HTTP `/debug/healthz`, délai initial de 60 secondes, période de 30 secondes.
- **Sonde de disponibilité (Readiness)** — HTTP `/debug/healthz`, délai initial de 30 secondes, période de 10 secondes.

Étant donné que les sondes accèdent à un chemin public non authentifié, elles réussissent dès que le serveur
lie son port — elles ne nécessitent pas d'authentification sur la Console.

---

## 7. Stockage objet {#7-object-storage}

Un unique bucket **Cloud Storage** (déclaré avec le suffixe de nom `storage`, la classe
`STANDARD`, et la prévention de l'accès public activée) est provisionné par le socle,
qui accorde également l'accès au compte de service de la charge de travail. Zitadel conserve son état principal
dans PostgreSQL ; le bucket est disponible pour l'utilisation de l'opérateur (par exemple, pour des exportations
ou du stockage d'actifs). Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Zitadel et orientée utilisateur (variables par groupe, sorties et
façon d'explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[Zitadel_GKE](Zitadel_GKE.md)** et **[Zitadel_CloudRun](Zitadel_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Zitadel sur Google Cloud Run](Zitadel_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Zitadel sur GKE Autopilot](Zitadel_GKE.md) — cette configuration déployée sur GKE.
