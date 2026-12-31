---
title: "Unleash Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Unleash — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Unleash_Common.md @ 2ea88681 sha256:a699e2f2abdd -->

# Unleash Common — Configuration d'application partagée {#unleash-common--shared-application-configuration}

`Unleash_Common` est la **couche application partagée** pour Unleash. Elle n'est
pas déployée seule ; elle fournit plutôt la configuration spécifique à Unleash sur
laquelle s'appuient à la fois [Unleash_GKE](Unleash_GKE.md) et
[Unleash_CloudRun](Unleash_CloudRun.md), afin que les deux variantes de plateforme
se comportent de manière identique là où cela compte. Les utilisateurs finaux ne
configurent jamais directement cette couche — elle n'a pas d'entrées d'UI de
déploiement propres — mais comprendre ce qu'elle fournit explique les valeurs par
défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Unleash, consultez les
guides de plateforme ([Unleash_GKE](Unleash_GKE.md),
[Unleash_CloudRun](Unleash_CloudRun.md)) et les guides de socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Unleash_Common | Où cela apparaît |
|---|---|---|
| Identifiant de bootstrap | Génère un jeton d'API administrateur de bootstrap et le stocke dans **Secret Manager** | Injecté sous la forme `INIT_ADMIN_API_TOKENS` ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Encapsule l'image officielle `unleashorg/unleash-server` avec un script de point d'entrée personnalisé ; build via Cloud Build | Sortie `container_image` du déploiement de plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Chaîne de connexion | Compose `DATABASE_URL` au démarrage du conteneur à partir des variables `DB_*` injectées par la plateforme, avec SSL sécurisé par défaut sur TCP IP privé direct | §Application behaviour dans les guides de plateforme |
| Paramètres principaux | Définit l'environnement Unleash de base : port d'écoute 4242, gestion du TLS de la base de données | Application behaviour dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `/health` | §Observability dans les guides de plateforme |

---

## 2. Le jeton d'API administrateur de bootstrap dans Secret Manager {#2-the-bootstrap-admin-api-token-in-secret-manager}

Un unique jeton d'API administrateur de bootstrap est généré automatiquement et stocké
dans Secret Manager — il n'est jamais défini en texte clair :

- **`INIT_ADMIN_API_TOKENS`** — un jeton au format de jeton admin d'Unleash
  `*:*.<48-char-random>`, où le préfixe `*:*` accorde l'accès à **tous les projets et
  tous les environnements**. Unleash lit cette variable d'environnement au premier
  démarrage et injecte le jeton dans sa base de données afin que l'automatisation
  (pipelines CI, CLI, fournisseurs Terraform) puisse appeler l'API Admin d'Unleash
  immédiatement, sans qu'un humain n'ait besoin de se connecter à l'UI au préalable.
  Le secret se nomme `secret-<resource-prefix>-<app>-admin-token`.

Récupérez le jeton après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~admin-token"

# Read the token value:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Utilisez-le avec l'API Admin :

```bash
curl -s -H "Authorization: <token>" "$SERVICE_URL/api/admin/projects"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ;
le nom de son secret est indiqué dans les sorties du déploiement de la plateforme
(`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de
Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Unleash requiert **PostgreSQL 15** ; le moteur est figé et MySQL ou d'autres moteurs
ne sont pas pris en charge. Lors du premier déploiement, un job unique (`db-init`) s'exécute
en utilisant `postgres:15-alpine` et de manière idempotente :

1. Détecte le socket Unix Cloud SQL Auth Proxy et le mappe pour l'accès `psql`,
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour) le rôle de l'application avec le mot de passe généré,
4. Crée la base de données de l'application avec ce rôle comme propriétaire,
5. Accorde tous les privilèges sur la base de données à l'utilisateur de l'application,
6. Signale au Cloud SQL Auth Proxy de s'arrêter proprement.

Unleash applique ses **propres migrations de schéma** à chaque démarrage de
l'application — le job `db-init` provisionne uniquement la base de données vide et le
rôle ; il ne crée pas de tables. Le job peut être relancé en toute sécurité. Inspectez
la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur figurent dans les
sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée encapsule `unleashorg/unleash-server:<version>` avec un point
d'entrée shell léger (`unleash-entrypoint.sh`) qui s'exécute avant le démarrage du serveur Node.js.
Son rôle central est de composer l'unique chaîne de connexion `DATABASE_URL` qu'attend Unleash
à partir des variables distinctes `DB_*` injectées par la plateforme — Cloud Run
n'interpole pas `$(VAR)` dans les valeurs de variables d'environnement, l'URL est donc
assemblée au moment de l'exécution. Elle définit également `UNLEASH_URL` sur la propre adresse
du site, pour les liens dans les e-mails d'Unleash, à moins que vous n'en définissiez
une. Le point d'entrée bifurque selon l'hôte de base de données résolu :

- **Socket Unix** (`/cloudsql/<instance>`, Cloud Run natif Cloud SQL) : construit
  `postgres://user:pass@/db?host=/cloudsql/<instance>` — le chemin du socket ne peut pas
  apparaître dans l'autorité d'une URL, il est donc placé dans le paramètre de requête
  `host`. Le TLS ne s'applique pas à un socket local, donc `DATABASE_SSL` est désactivé.
- **Proxy de bouclage** (`127.0.0.1`, sidecar cloud-sql-proxy de GKE) : le sidecar a
  déjà terminé le TLS vers Cloud SQL, le saut vers le bouclage n'est donc pas chiffré
  et la vérification du certificat est désactivée.
- **IP privée directe** (solution de repli) : se connecte avec `?ssl=true` et
  conserve `DATABASE_SSL_REJECT_UNAUTHORIZED=true` — **sécurisé par défaut**. Un opérateur doit
  explicitement le surcharger pour désactiver la vérification des certificats.

Le mot de passe est encodé en URL avant d'être placé dans la DSN afin que les
caractères spéciaux (`@ : / ? # % & +`) présents dans le secret généré par la plateforme ne
puissent pas corrompre la chaîne de connexion. L'ARG de build de l'image est `UNLEASH_VERSION`
(et non le paramètre générique `APP_VERSION` que le socle injecte), et `latest` est ré-associé
à un tag épinglé (`7.6.5`) pour des builds reproductibles. Le point d'entrée localise
enfin et lance le serveur Unleash avec `exec node <entry>` comme PID 1.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Unleash_Common` établit l'environnement Unleash de base afin que l'application
démarre correctement lors du premier lancement :

- **Port d'écoute** — Unleash écoute sur le port **4242** (`container_port = 4242`).
- **URL de la base de données** — `DATABASE_URL` est composée au démarrage du conteneur (voir §4) ; elle n'est jamais stockée en texte clair dans l'état Terraform.
- **TLS de la base de données** — `DATABASE_SSL_REJECT_UNAUTHORIZED` est à `true` sur TCP IP privé direct (sécurisé par défaut) et à `false` uniquement sur les chemins socket / proxy de bouclage où le TLS est absent ou déjà terminé.
- **Jeton de bootstrap** — `INIT_ADMIN_API_TOKENS` est injecté depuis Secret Manager afin qu'un jeton d'API admin valide avec tous les accès existe dès le premier démarrage.

Le déploiement remplace le mot de passe publiquement connu `unleash4all` de l'utilisateur
`admin` par un mot de passe généré, conservé dans le secret nommé par la sortie
`admin_password_secret`. Un mot de passe que vous avez choisi vous-même n'est jamais modifié.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `/health` — l'endpoint de santé dédié et non authentifié
d'Unleash qui renvoie 200 uniquement une fois que le serveur est initialisé et
connecté à PostgreSQL. Une généreuse fenêtre de démarrage (`failure_threshold = 30`, `period_seconds = 10`)
accommode les migrations de schéma qui s'exécutent au premier démarrage sur une base
de données fraîche.

- **Cloud Run** utilise des sondes HTTP de démarrage et de vivacité ciblant `/health` avec un délai initial de 30 secondes et une fenêtre de démarrage de 30 essais.
- **GKE** utilise le même chemin `/health` pour les sondes de démarrage et de vivacité, avec la même marge pour les migrations du premier démarrage.

Les chemins des sondes doivent rester sur `/health` (public, non authentifié). Pointer une
sonde vers un chemin d'API Admin authentifié (`/api/admin/*`) renvoie 401/403 et la révision ou
le pod ne passe jamais à l'état Ready.

---

## 7. Stockage objet {#7-object-storage}

Unleash est **sans état** (stateless) — toutes les données de feature flags, de
bascules (toggles), de stratégies et d'audit résident dans PostgreSQL. `Unleash_Common` ne
déclare par conséquent **aucun** bucket Cloud Storage (`storage_buckets = []`) et n'active aucun NFS.
Il n'y a pas de stockage objet à gérer pour cette application.

---

Pour la configuration spécifique à Unleash et orientée utilisateur (variables par
groupe, sorties et méthode d'exploration de chaque service depuis la Console et la
CLI), consultez les guides de plateforme : **[Unleash_GKE](Unleash_GKE.md)** et
**[Unleash_CloudRun](Unleash_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Unleash sur Google Cloud Run](Unleash_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Unleash sur GKE Autopilot](Unleash_GKE.md) — cette configuration déployée sur GKE.
