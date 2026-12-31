---
title: "Docuseal Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Docuseal — paramètres de la couche application utilisés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Docuseal_Common.md @ 2ea88681 sha256:8a12b8c370dc -->

# Docuseal Common — Configuration partagée de l'application {#docuseal-common--shared-application-configuration}

`Docuseal_Common` est la **couche application partagée** pour DocuSeal. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à DocuSeal sur laquelle s'appuient à la fois [Docuseal_GKE](Docuseal_GKE.md) et [Docuseal_CloudRun](Docuseal_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

DocuSeal est une plateforme de signature de documents open source (une alternative auto-hébergée à DocuSign) construite sur **Ruby on Rails** et servie par **Puma**. L'image en amont `docuseal/docuseal` sert l'ensemble de l'application sur le **port 3000** et exécute ses migrations ActiveRecord au démarrage, de sorte qu'un seul conteneur suffit — il n'y a pas de service de worker ou de migration séparé. La file d'attente pour les e-mails et les webhooks (Sidekiq) s'exécute dans le même conteneur.

Pour l'infrastructure qui provisionne et exécute réellement DocuSeal, consultez les guides de plateforme ([Docuseal_GKE](Docuseal_GKE.md), [Docuseal_CloudRun](Docuseal_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Docuseal_Common | Où cela apparaît |
|---|---|---|
| Secret cryptographique | Génère un secret Rails `SECRET_KEY_BASE` stable (64 caractères) et le stocke dans **Secret Manager** | Injecté automatiquement en tant que variable d'environnement secrète ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Construit un **wrapper personnalisé léger** `FROM docuseal/docuseal:<version>` doté d'un entrypoint cloud ; mis en miroir dans Artifact Registry via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job du premier apply (`db-init`) qui crée le rôle, la base de données et les privilèges | Sortie `initialization_jobs` |
| Documents persistants | Déclare `WORKDIR = /data/docuseal` pour les documents/pièces jointes téléversés, pris en charge par NFS (Cloud Run) ou un PVC de type bloc (GKE) | §Persistence dans les guides de plateforme |
| Stockage objets | Déclare un bucket **Cloud Storage** (suffixe `storage`) | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement de base de DocuSeal : port 3000, journalisation sur la sortie standard (stdout), répertoire de travail persistant | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit les sondes par défaut de démarrage, de vivacité et de disponibilité (readiness) ciblant `/up` | §Observability dans les guides de plateforme |

---

## 2. Secret cryptographique dans Secret Manager {#2-cryptographic-secret-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini en texte clair et ne doit jamais être modifié après le premier déploiement :

- **`SECRET_KEY_BASE`** — une chaîne aléatoire de 64 caractères générée une seule fois et stockée sous la forme `secret-<resource_prefix>-<app>-secret-key-base`. Rails l'utilise pour signer et vérifier tous les cookies de session ainsi que d'autres valeurs signées ou chiffrées. Si cette valeur n'est pas définie, DocuSeal génère une clé éphémère à chaque démarrage, ce qui invalide toutes les sessions actives à chaque redémarrage ; fixer une valeur durable dans Secret Manager permet de conserver la validité des sessions signées et des cookies d'un redémarrage ou d'une révision à l'autre. La faire pivoter après le premier démarrage déconnecte tous les utilisateurs et invalide tout jeton signé en cours de validité.

Récupérez le secret après le déploiement :

```bash
# List the secret for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~secret-key-base"

# Read the secret value:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour en savoir plus sur le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

DocuSeal requiert **PostgreSQL 15** (`database_type = "POSTGRES_15"`) ; le moteur est figé et MySQL ou d'autres moteurs ne sont pas pris en charge. DocuSeal lit un unique `DATABASE_URL`, que l'entrypoint cloud compose au moment de l'exécution à partir des variables `DB_*` injectées par le socle (voir la section 4).

Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant `postgres:15-alpine` et effectue de manière idempotente les actions suivantes :

1. Attend que PostgreSQL soit joignable,
2. Crée (ou reconfigure) le rôle applicatif `docuseal` avec `LOGIN CREATEDB` et le mot de passe généré,
3. Crée la base de données `docuseal` si elle n'existe pas déjà (possédée par `postgres`, car la connexion `postgres` de Cloud SQL ne peut pas s'approprier (`SET ROLE`) des rôles applicatifs),
4. Accorde au rôle applicatif tous les privilèges sur la base de données et — étant donné que PostgreSQL 15 n'accorde plus automatiquement `CREATE` sur `public` — attribue `GRANT ALL ON
   SCHEMA public` et réaffecte la propriété de `public` au rôle de l'application afin que ses migrations puissent créer des tables,
5. Signal au sidecar Cloud SQL Auth Proxy de s'arrêter pour que le pod du job GKE se termine.

Il n'y a **pas de job de migration séparé** — DocuSeal exécute ses propres migrations ActiveRecord automatiquement au démarrage en tant que rôle applicatif. Le job `db-init` peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

L'image personnalisée est un **wrapper léger** `FROM docuseal/docuseal:<version>` (construit via Cloud Build et mis en miroir dans Artifact Registry). Il intègre un entrypoint cloud POSIX-`sh` qui s'exécute avant le démarrage de Puma, puis exécute via `exec` la commande Puma propre à l'image au format brut (`/app/bin/bundle exec puma -C /app/config/puma.rb`) :

- **Compose `DATABASE_URL`** à partir des variables `DB_*` injectées par le socle. L'analyseur d'URI de Ruby **ne peut pas** analyser le DSN de socket Unix de Cloud SQL (les deux-points du chemin du socket perturbent l'analyse d'URL), le module se déploie donc avec `enable_cloudsql_volume = false` et l'entrypoint se ramifie sur `DB_HOST` :
  - `127.0.0.1` / `localhost` (boucle locale (loopback) du sidecar GKE Auth Proxy) → TCP en clair, pas de SSL (le proxy termine le TLS vers Cloud SQL),
  - sinon, une IP privée (Cloud Run) → TCP avec `?sslmode=require` (Cloud SQL rejette le TCP en IP privée non chiffré).
  Les composants des identifiants sont encodés en URL avec Ruby avant d'être insérés dans l'URL.
- **Construit via un ARG de build spécifique à l'application.** Le Dockerfile utilise `ARG DOCUSEAL_VERSION` (et non le générique `APP_VERSION`, que le socle injecte et qui écraserait autrement la valeur par `latest`). `latest` correspond à la version testée `3.4.4`, et toute version explicite est transmise telle quelle.
- **Prépare le répertoire de travail persistant** — `WORKDIR = /data/docuseal` pour les documents/pièces jointes téléversés, créé au démarrage et pris en charge par NFS (Cloud Run) ou un PVC (GKE).

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Docuseal_Common` établit l'environnement de base de DocuSeal afin que l'application démarre correctement lors du premier lancement :

- **Port** — `container_port = 3000`. DocuSeal est servi via Puma sur le port 3000. `PORT` n'est **pas** défini ici : Cloud Run réserve et injecte automatiquement `PORT` (et rejette une valeur fournie par l'utilisateur), et sur GKE, Puma revient à sa configuration par défaut 3000 — ce qui correspond à `container_port`, de sorte que laisser `PORT` non défini fonctionne sur les deux plateformes.
- **Journalisation (Logging)** — `RAILS_LOG_TO_STDOUT = "true"` pour que Cloud Logging capture les journaux Rails.
- **Répertoire de travail** — `WORKDIR = "/data/docuseal"`, le volume persistant où les documents et pièces jointes téléversés sont écrits.
- **Pas de Redis** — DocuSeal n'a pas besoin d'un service Redis externe (`VALKEY_URL` vide), aucun point de terminaison Redis n'est donc injecté et `enable_redis` prend la valeur par défaut `false`.
- **Secret d'environnement** — `SECRET_KEY_BASE` est injecté depuis Secret Manager (voir la section 2).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut de démarrage, de vivacité (liveness) et de disponibilité (readiness) ciblent toutes **`/up`** — le point de terminaison de santé intégré de Rails, qui renvoie un code `200` non authentifié une fois que le processus Rails est opérationnel. Une fenêtre de démarrage généreuse (délai initial de 60 secondes, 30 échecs sur une période de 15 secondes) permet de tolérer les migrations ActiveRecord qui s'exécutent au premier démarrage.

Étant donné que les sondes s'exécutent sans authentification (le frontal Cloud Run / le kubelet GKE), elles doivent interroger `/up` plutôt que n'importe quelle page DocuSeal authentifiée, sous peine de voir la révision ou le pod ne jamais passer à l'état Prêt (Ready).

---

## 7. Persistance et stockage objets {#7-persistence-and-object-storage}

DocuSeal stocke les documents et pièces jointes téléversés sur le **système de fichiers local** sous `/data/docuseal`, il a donc besoin d'un volume persistant plutôt que d'un stockage objets :

- **Cloud Run** associe `/data/docuseal` au volume **NFS** partagé (`enable_nfs = true`, `nfs_mount_path = /data/docuseal`).
- **GKE** l'associe par défaut à **NFS**, ou à un **PVC de type bloc** par pod lorsque `stateful_pvc_enabled = true` est activé (ce qui sélectionne automatiquement un StatefulSet) monté sur `/data/docuseal`.

`Docuseal_Common` déclare en outre un bucket **Cloud Storage** (suffixe de nom `storage`, classe STANDARD, `public_access_prevention = enforced`) que le socle provisionne et auquel il donne accès à la charge de travail ; le stockage de documents de DocuSeal utilise par défaut le volume persistant ci-dessus plutôt que ce bucket. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à DocuSeal et orientée utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Docuseal_GKE](Docuseal_GKE.md)** et **[Docuseal_CloudRun](Docuseal_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Docuseal sur Google Cloud Run](Docuseal_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Docuseal sur GKE Autopilot](Docuseal_GKE.md) — cette configuration déployée sur GKE.
