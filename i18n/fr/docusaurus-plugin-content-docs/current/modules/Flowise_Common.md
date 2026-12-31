---
title: "Flowise Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Flowise — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Flowise_Common.md @ 2ea88681 sha256:8fd8f2a3a81a -->

# Flowise Common — Configuration d'application partagée {#flowise-common--shared-application-configuration}

`Flowise_Common` est la **couche application partagée** pour Flowise. Elle n'est pas déployée de
manière autonome ; elle fournit plutôt la configuration spécifique à Flowise sur
laquelle s'appuient à la fois [Flowise_GKE](Flowise_GKE.md) et
[Flowise_CloudRun](Flowise_CloudRun.md), afin que les deux variantes de plateforme
se comportent de manière identique là où c'est important. Les utilisateurs finaux
ne configurent jamais directement cette couche — elle ne possède pas ses propres
entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer
les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Flowise, consultez les
guides de plateforme ([Flowise_GKE](Flowise_GKE.md),
[Flowise_CloudRun](Flowise_CloudRun.md)) et les guides de socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Flowise_Common | Où cela apparaît |
|---|---|---|
| Premier compte | Génère le mot de passe du premier compte et le stocke dans **Secret Manager** ; le job `flowise-first-account` crée le compte avant que le site ne soit public, et le site refuse de démarrer s'il n'en a aucun | Récupération via Secret Manager (voir ci-dessous) |
| Clé de chiffrement des identifiants | Génère la clé avec laquelle Flowise chiffre les identifiants stockés et l'injecte sous forme de `FLOWISE_SECRETKEY_OVERWRITE`, afin que les identifiants enregistrés restent lisibles après le remplacement d'un conteneur | Secret Manager (`secret-<resource_prefix>-flowise-encryption-key`) |
| Image de conteneur | Éingle l'image de base `flowiseai/flowise` et le Dockerfile personnalisé qui l'étend avec `flowise-entrypoint.sh` | Sortie `container_image` du déploiement de plateforme |
| Moteur de base de données | Utilise par défaut **Cloud SQL for PostgreSQL 15** ; définit `DATABASE_TYPE=postgres` et `DATABASE_PORT=5432` | §Base de données dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement qui crée la base de données, l'utilisateur et accorde les privilèges en utilisant `postgres:15-alpine` | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket de téléchargements **Cloud Storage** (suffixe de nom `-uploads`) | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement Flowise de base : `FLOWISE_USERNAME`, `APIKEY_STORAGE_TYPE=db`, `STORAGE_TYPE=gcs`, `GCLOUD_PROJECT` | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit le comportement par défaut des sondes de démarrage et de vivacité ciblant `/api/v1/ping` | §Observabilité dans les guides de plateforme |

---

## 2. Identifiant administrateur dans Secret Manager {#2-admin-credential-in-secret-manager}

Le mot de passe de l'administrateur Flowise est généré automatiquement sous la
forme d'une chaîne aléatoire de 32 caractères et stocké en tant que secret Secret
Manager — il n'est jamais défini en clair. Récupérez-le après le déploiement :

```bash
# The secret name follows the deployment's resource prefix; list and read it:
gcloud secrets list --project "$PROJECT" --filter="name~password"
gcloud secrets versions access latest --secret=<admin-password-secret> --project "$PROJECT"
```

L'ID du secret est formaté comme suit : `secret-<resource_prefix>-flowise-password`. Le mot de
passe de la base de données est généré et géré séparément par le socle ; le nom
de son secret est indiqué dans les sorties de déploiement de la plateforme
(`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé
et de Workload Identity.

Un second secret, `secret-<resource_prefix>-flowise-encryption-key`, contient la clé que
Flowise utilise pour chiffrer les clés API et autres identifiants qu'il stocke.
Il est injecté sous la forme `FLOWISE_SECRETKEY_OVERWRITE` ; sans
lui, Flowise générerait une nouvelle clé à chaque remplacement de conteneur et
ne pourrait plus déchiffrer les identifiants enregistrés précédemment.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Flowise nécessite **PostgreSQL** ; le moteur par défaut est PostgreSQL 15. MySQL
n'est pas pris en charge. Lors du premier déploiement, un job ponctuel se connecte
à Cloud SQL via le proxy Auth et effectue de manière idempotente les actions suivantes :

1. crée la base de données Flowise (si elle est absente),
2. crée l'utilisateur de l'application avec le mot de passe généré,
3. accorde à l'utilisateur tous les privilèges sur cette base de données.

Le job exécute `create-db-and-user.sh` depuis le répertoire `scripts/`
du module en utilisant l'image `postgres:15-alpine`. Il peut être relancé en toute sécurité.
Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur se trouvent dans
les sorties de déploiement de la plateforme.

---

## 4. Paramètres principaux de l'application {#4-core-application-settings}

`Flowise_Common` établit l'environnement de base de Flowise afin que l'application
démarre correctement lors du premier lancement :

- **Identité administrateur** — le nom d'utilisateur administrateur initial (configurable
  comme `flowise_username` dans le module de plateforme, Groupe 3). Le mot de passe est généré
  automatiquement.
- **Raccordement à la base de données** — `DATABASE_TYPE=postgres` et
  `DATABASE_PORT=5432` sont toujours injectés. Les valeurs `DATABASE_HOST`,
  `DATABASE_USER`, `DATABASE_NAME` et `DATABASE_PASSWORD` **ne** sont
  **pas** définies en tant que variables d'environnement statiques ; elles sont
  plutôt mappées au démarrage du conteneur par `flowise-entrypoint.sh` à partir des
  variables injectées par la plateforme `DB_*`. Cela est nécessaire
  pour gérer l'ordre alphabétique des variables d'environnement de GKE, où
  Kubernetes ne résoudrait pas `$(DB_HOST)` à l'intérieur de `DATABASE_HOST`
  si `DATABASE_*` était déclaré avant `DB_*`.
- **Stockage de fichiers GCS** — `STORAGE_TYPE=gcs`, `APIKEY_STORAGE_TYPE=db` et
  `GCLOUD_PROJECT` sont toujours injectés. Flowise écrit tous les fichiers
  téléchargés par les utilisateurs dans le bucket GCS provisionné automatiquement
  dont le nom est transmis sous la forme `GOOGLE_CLOUD_STORAGE_BUCKET_NAME`. Ne remplacez pas
  `STORAGE_TYPE` — cela aurait pour effet de basculer vers un disque local
  éphémère et tous les téléchargements seraient perdus à chaque redémarrage ou
  nouvelle révision.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes par défaut ciblent l'endpoint de santé dédié de Flowise `/api/v1/ping`,
qui renvoie HTTP 200 lorsque l'application est prête et connectée à la base de
données. Un budget de démarrage généreux permet d'accommoder l'initialisation de
la base de données lors du premier lancement :

- **Sonde de démarrage (startup)** — HTTP GET `/api/v1/ping`, délai initial de
  30 secondes, période de 10 secondes, seuil d'échec de 30 (= budget total de 5 minutes).
- **Sonde de vivacité** — HTTP GET `/api/v1/ping`, délai initial de 15 secondes,
  période de 30 secondes, seuil d'échec de 3.

Les variantes GKE et Cloud Run utilisent toutes deux des sondes HTTP pour ces
endpoints. Contrairement à certaines applications PHP/Apache qui émettent des
redirections vers le trafic de vérification de santé, Flowise répond directement
sur `/api/v1/ping` sans redirection, de sorte que les sondes HTTP fonctionnent
sur les deux plateformes.

---

## 6. Stockage objet {#6-object-storage}

Un bucket de téléchargements **Cloud Storage** dédié (suffixe de nom `-uploads`)
est déclaré ici et provisionné par le socle, qui accorde également l'accès au
compte de service de la charge de travail. Flowise utilise ce bucket comme backend
de stockage de fichiers pour les documents, les images et les autres fichiers
téléchargés par les utilisateurs. Le nom du bucket est automatiquement injecté
sous la forme `GOOGLE_CLOUD_STORAGE_BUCKET_NAME`. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

Le bucket utilise `STORAGE_CLASS=STANDARD` dans la région de déploiement, avec
la prévention d'accès public définie sur `inherited`. Des buckets supplémentaires
peuvent être ajoutés via la variable `storage_buckets` dans le module de plateforme.

---

Pour la configuration spécifique à Flowise et destinée à l'utilisateur (variables par
groupe, sorties et explication de la manière d'explorer chaque service depuis la Console
et la CLI), consultez les guides de plateforme : **[Flowise_GKE](Flowise_GKE.md)**
et **[Flowise_CloudRun](Flowise_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Flowise sur Google Cloud Run](Flowise_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Flowise sur GKE Autopilot](Flowise_GKE.md) — cette configuration déployée sur GKE.
