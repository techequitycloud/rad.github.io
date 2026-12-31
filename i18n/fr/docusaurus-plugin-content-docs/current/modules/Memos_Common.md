---
title: "Memos Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Memos — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Memos_Common.md @ 2ea88681 sha256:9d86a4a5bed2 -->

# Memos Common — Configuration d'application partagée {#memos-common--shared-application-configuration}

`Memos_Common` est la **couche application partagée** pour Memos. Elle n'est pas déployée
de manière autonome ; elle fournit plutôt la configuration spécifique à Memos sur
laquelle s'appuient à la fois [Memos_GKE](Memos_GKE.md) et
[Memos_CloudRun](Memos_CloudRun.md), afin que les deux variantes de plateforme
se comportent de manière identique là où c'est important. Les utilisateurs finaux ne
configurent jamais directement cette couche — elle ne possède aucune entrée d'interface
de déploiement — mais comprendre ce qu'elle fournit explique les valeurs par défaut que
vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Memos, consultez les guides
de plateforme ([Memos_GKE](Memos_GKE.md), [Memos_CloudRun](Memos_CloudRun.md)) et
les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Memos_Common | Où cela apparaît |
|---|---|---|
| Secrets | Un seul : le premier mot de passe généré de l'utilisateur `admin`. Memos ne possède pas de clé de chiffrement ni de secret JWT | Sortie `admin_password_secret_id` |
| Image de conteneur | Encapsule l'image officielle `ghcr.io/usememos/memos` avec un script de point d'entrée personnalisé ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme moteur pris en charge | §Base de données dans les guides de plateforme |
| Bootstrap de base de données | Définit les jobs d'installation : `db-init` (base de données, utilisateur et privilèges) et `create-admin` (premier administrateur) | Sortie `initialization_jobs` |
| Stockage objet | Aucun — aucun bucket GCS n'est déclaré pour les pièces jointes | Sortie `storage_buckets` (vide) |
| Paramètres principaux | Calcule `MEMOS_DSN`/`MEMOS_DRIVER` au démarrage du conteneur à partir des variables de plateforme `DB_*` ; définit le port 5230, mode prod | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `/` | §Observabilité dans les guides de plateforme |

---

## 2. Secrets — le premier mot de passe administrateur {#2-secrets--the-first-administrator-password}

`Memos_Common` génère un secret et le conserve dans Secret Manager. Il n'y a pas de clé de
chiffrement ni de secret de signature JWT :

- **Premier mot de passe administrateur.** Sur un nouveau Memos, le premier compte
  devient l'administrateur. Le job `create-admin` (§3) crée l'utilisateur `admin` avec le
  mot de passe généré avant que le site ne soit créé ou mis à jour. La sortie
  `admin_password_secret_id` nomme le secret ; les guides de plateforme le renvoient sous la
  forme `admin_password_secret`. Les sorties `secret_ids` et `secret_values`
  restent vides : le service en cours d'exécution n'a pas besoin de secret propre.
- **La signature de session est gérée de manière autonome.** Memos génère ses propres
  éléments internes de signature de session et les persiste dans sa propre base de données
  PostgreSQL au premier démarrage, et non dans Secret Manager.

Le mot de passe de la base de données est généré et géré séparément par le socle ;
le nom de son secret est indiqué dans les sorties du déploiement de la plateforme
(`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé et
le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Memos requiert **PostgreSQL** dans le câblage de ce module ; le moteur est fixe.
Lors du premier déploiement, un job ponctuel (`db-init`) s'exécute en utilisant
`postgres:15-alpine` et effectue de manière idempotente les actions suivantes :

1. Détecte le socket Unix de Cloud SQL Auth Proxy et le mappe pour l'accès `psql`,
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour) le rôle applicatif avec le mot de passe généré,
4. Crée (ou reconfigure) la base de données applicative avec ce rôle comme propriétaire,
5. Accorde tous les privilèges sur la base de données,
6. Signale à Cloud SQL Auth Proxy de s'arrêter proprement.

Memos applique ensuite son **propre schéma interne** via l'auto-migration GORM à chaque
démarrage de l'application — aucun job de migration séparé ne s'exécute au niveau de
la plateforme.

Après `db-init`, le job `create-admin` (`scripts/create-admin.sh`) s'exécute
dans l'image Memos, avant que le site ne soit créé ou mis à jour. Si la base de
données contient déjà des utilisateurs, il ne change rien. Sinon, il démarre Memos sur
une adresse que seul le job peut atteindre et crée l'utilisateur `admin` avec le mot de
passe provenant de Secret Manager. Toute réponse incertaine fait échouer le job, et
par conséquent le déploiement.

Les deux jobs peuvent être relancés en toute sécurité. Inspectez directement la base de
données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée encapsule `ghcr.io/usememos/memos:<version>` (basée sur Alpine, avec un
vrai shell) avec un package `python3` léger et un point d'entrée shell
(`memos-entrypoint.sh`) qui s'exécute avant que le binaire compilé ne démarre :

- **Calcule `MEMOS_DSN`.** Memos lit une seule URL de connexion combinée —
  contrairement à de nombreuses applications Go/GORM de ce catalogue qui acceptent des
  champs `host=`/`user=`/`pass=` distincts, Memos n'a pas une telle
  séparation. Le point d'entrée construit le DSN à partir des éléments
  `DB_HOST`/`DB_PORT`/`DB_USER`/`DB_NAME`/`DB_PASSWORD` de la
  plateforme, en se ramifiant selon la forme de `DB_HOST` :
  - **Cloud Run** (`DB_HOST` est un répertoire de sockets `/cloudsql/...`) : la forme de
    paramètre de requête de socket libpq `postgres://user:pass@/db?host=<dir>&sslmode=disable`
    — une autorité d'URL ne peut pas contenir les deux-points du chemin du socket.
  - **GKE** (`DB_HOST` est `127.0.0.1`, le sidecar cloud-sql-proxy) :
    TCP de bouclage simple, `sslmode=disable` (le proxy termine déjà le TLS).
  - **TCP IP privé direct** (tout autre hôte) : TCP réel avec `sslmode=require`
    — Cloud SQL rejette les connexions en IP privée non chiffrées.
- **Encode le mot de passe dans l'URL.** Le DSN étant une URL, le mot de passe
  passe par `python3 -c "import urllib.parse,os; print(urllib.parse.quote(...))"` avant d'être intégré — un mot de passe brut
  contenant `@`, `:`, `/` ou `%`
  pourrait autrement perturber l'analyse de l'URL.
- **Définit `MEMOS_DRIVER=postgres`, `MEMOS_MODE=prod`, `MEMOS_PORT=5230`.**
- **Chaîne vers le propre point d'entrée de l'image amont** (`/usr/local/memos/entrypoint.sh`),
  qui abandonne les privilèges au profit de l'utilisateur `nonroot` (uid 10001) avant
  d'exécuter le binaire compilé `memos` — préservant ainsi la posture de
  sécurité de l'image de base plutôt que de la remplacer entièrement.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Memos_Common` établit l'environnement Memos de référence afin que l'application
démarre correctement au premier lancement :

- **Port** — `MEMOS_PORT = "5230"`, la valeur par défaut native de Memos ; pas de réacheminement.
- **Mode** — `MEMOS_MODE = "prod"`.
- **Pilote (Driver)** — `MEMOS_DRIVER = "postgres"`, fixe.

Contrairement aux applications dotées d'un concept d'URL de frontend ou de callback
webhook, Memos ne nécessite aucune correction d'URL spécifique à la plateforme à
l'exécution — aucun chemin de redirection OAuth ou d'ingestion de webhook n'est
intégré dans la configuration par défaut de ce module.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `/` — la page de connexion/accueil publique de
Memos, accessible sans authentification. Memos ne documente pas de point de terminaison
dédié `/health` ou `/healthz`, de sorte que sonder la racine évite l'écueil
du point de terminaison protégé par authentification documenté pour d'autres
applications de ce catalogue (un chemin de santé authentifié renvoie 403 à une sonde non
authentifiée, et la révision/le pod ne devient jamais Ready même si l'application a
démarré correctement).

- **Cloud Run** utilise une sonde HTTP ciblant `/` avec un délai initial de
  30 secondes et un seuil d'échec généreux (30) pour tolérer la configuration du
  schéma au premier démarrage.
- **GKE** utilise la même cible de sonde HTTP et le même minutage.

---

## 7. Stockage objet {#7-object-storage}

Aucun bucket GCS n'est déclaré par cette couche. Les notes textuelles de Memos persistent
entièrement dans PostgreSQL ; le module ne câble pas le stockage des pièces jointes à
Cloud Storage. Consultez le tableau des écueils dans les guides de plateforme pour
connaître les conséquences du téléchargement de pièces jointes binaires sans ajouter
d'entrée `gcs_volumes`.

---

Pour la configuration spécifique à Memos et destinée à l'utilisateur (variables par groupe,
sorties et méthode d'exploration de chaque service depuis la Console et la CLI),
consultez les guides de plateforme : **[Memos_GKE](Memos_GKE.md)** et
**[Memos_CloudRun](Memos_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Memos sur Google Cloud Run](Memos_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Memos sur GKE Autopilot](Memos_GKE.md) — cette configuration déployée sur GKE.
