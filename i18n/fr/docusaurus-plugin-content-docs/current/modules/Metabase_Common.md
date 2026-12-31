---
title: "Metabase Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Metabase — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Metabase_Common.md @ 2ea88681 sha256:0cd64bcb2c6a -->

# Metabase Common — Configuration d'application partagée {#metabase-common--shared-application-configuration}

`Metabase_Common` est la **couche application partagée** pour Metabase. Elle n'est pas
déployée seule ; elle fournit plutôt la configuration spécifique à Metabase sur laquelle
s'appuient [Metabase_GKE](Metabase_GKE.md) et [Metabase_CloudRun](Metabase_CloudRun.md),
afin que les deux variantes de plateforme se comportent de manière identique là où cela importe.
Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres
entrées d'UI de déploiement — mais comprendre ce qu'elle fournit explique les valeurs par défaut
que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Metabase, consultez les guides
de plateforme ([Metabase_GKE](Metabase_GKE.md), [Metabase_CloudRun](Metabase_CloudRun.md))
et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Metabase_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Éingle l'image officielle `metabase/metabase` et construit une couche Cloud Build personnalisée avec le point d'entrée de la plateforme | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** comme le seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit les jobs de configuration : `db-init` (base de données et utilisateur) et `create-admin` (premier administrateur) | Sortie `initialization_jobs` |
| Secrets | Un seul : le premier mot de passe généré de `admin@example.com` | Sortie `admin_password_secret_id` |
| Variables d'environnement fixes | Définit `MB_JETTY_PORT = "3000"` et `JAVA_TIMEZONE = "UTC"` — celles-ci ne doivent pas être modifiées | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit le comportement par défaut des sondes de démarrage / de vivacité ciblant `/api/health` avec des délais généreux adaptés à la JVM | §Observability dans les guides de plateforme |
| Stockage objets | Renvoie une liste de buckets de stockage vide — Metabase stocke tout l'état dans PostgreSQL | Sortie `storage_buckets` (vide) |

---

## 2. Moteur de base de données et bootstrap {#2-database-engine-and-bootstrap}

Metabase nécessite **PostgreSQL 15** ; le moteur est fixe et MySQL n'est pas pris en charge.
Lors du premier déploiement, un job unique `db-init` s'exécute avant que la charge de travail
Metabase ne démarre. Il utilise `postgres:15-alpine` et se connecte à Cloud SQL via le socket Unix
Auth Proxy pour effectuer de manière idempotente les actions suivantes :

1. créer la base de données Metabase (si elle est absente),
2. créer l'utilisateur de l'application avec le mot de passe généré automatiquement,
3. accorder à l'utilisateur tous les privilèges sur cette base de données.

Le job s'exécute avec `execute_on_apply = true` (s'exécute pendant `tofu apply`), jusqu'à
3 tentatives, avec un délai d'expiration (timeout) de 600 secondes. Il peut être relancé en toute sécurité.
Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

Après `db-init`, le job `create-admin` (`scripts/create-admin.sh`) s'exécute dans
l'image Metabase, avant que le site ne soit créé ou mis à jour. Si la base de données possède déjà
des utilisateurs, il ne change rien. Sinon, il démarre Metabase sur une adresse que seul le job peut
atteindre et achève la configuration en tant que `admin@example.com` avec le mot de passe provenant de Secret
Manager. Toute réponse incertaine fait échouer le job, et avec lui le déploiement.

---

## 3. Paramètres de base de l'application {#3-core-application-settings}

`Metabase_Common` établit l'environnement de base de Metabase afin que l'application
démarre correctement lors du premier lancement :

- **`MB_JETTY_PORT = "3000"`** — Le serveur Jetty intégré de Metabase doit écouter
  sur le port 3000. Cette valeur est fixe pour correspondre à `container_port = 3000`. Tout remplacement via
  `environment_variables` dans le module de plateforme perturbe l'ensemble du routage et des
  contrôles de santé.
- **`JAVA_TIMEZONE = "UTC"`** — Le fuseau horaire de la JVM est fixé à UTC pour garantir
  un traitement cohérent des horodatages dans les tableaux de bord, les questions planifiées et les exports
  de rapports. Le modifier entraîne un décalage entre le filtrage par date et la planification de Metabase
  et le fuseau horaire de la base de données.
- Les variables d'environnement supplémentaires fournies via `environment_variables` dans le
  module de plateforme sont fusionnées au moment du déploiement. Utilisez-les pour les paramètres Metabase
  tels que `MB_EMBEDDING_ENABLED`, `MB_SITE_URL` ou les options de tas Java (heap).

---

## 4. Comportement des sondes de santé {#4-health-probe-behaviour}

Les sondes de démarrage et de vivacité ciblent toutes deux `/api/health` via HTTP. Cet endpoint
ne renvoie le code HTTP 200 qu'une fois que la JVM est entièrement initialisée et connectée à
PostgreSQL. Des délais initiaux généreux sont nécessaires car la JVM Metabase prend
60 à 120 secondes pour démarrer :

| Sonde | Type | Chemin | Délai initial | Période | Seuil d'échec | Tolérance totale |
|---|---|---|---|---|---|---|
| Démarrage (Startup) | HTTP | `/api/health` | 120s | 10s | 15 | ~270s |
| Vivacité (Liveness) | HTTP | `/api/health` | 120s | 30s | 3 | — |
| Disponibilité (Readiness) | HTTP | `/api/health` | 60s | 15s | 3 | — |

Les variantes GKE et Cloud Run utilisent toutes deux des sondes HTTP — les contrôles de santé de Cloud Run
atteignent directement le conteneur Metabase via HTTP/2 et ne rencontrent pas le comportement de
redirection qui nécessite une solution de contournement par sonde TCP dans les applications basées sur Apache.

Inspectez les événements des sondes sur GKE :
```bash
kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
```

---

## 5. Secrets — le mot de passe du premier administrateur {#5-secrets--the-first-administrator-password}

`Metabase_Common` génère un secret : le premier mot de passe de `admin@example.com`,
utilisé uniquement par le job `create-admin` (§2). La sortie `admin_password_secret_id` le nomme ;
les guides de plateforme le renvoient sous le nom `admin_password_secret`. Metabase gère sa
propre clé de chiffrement interne. Le **mot de passe de la base de données** est généré et géré par
le module socle.

Récupérez le nom du secret du mot de passe de la base de données depuis la sortie de déploiement de la plateforme
`database_password_secret`, puis accédez-y avec :

```bash
gcloud secrets versions access latest --secret=<database-password-secret> --project "$PROJECT"
```

---

## 6. Stockage objets {#6-object-storage}

`Metabase_Common` renvoie une liste de buckets de stockage vide. Metabase stocke tout
l'état de l'application — questions, tableaux de bord, collections, utilisateurs, autorisations — dans
PostgreSQL. Aucun bucket GCS n'est provisionné par défaut.

Si votre déploiement nécessite du stockage objets (par exemple, pour configurer
le stockage compatible S3 de l'édition Metabase Enterprise pour la mise en cache des résultats de requêtes,
ou pour stocker des artefacts de plugins personnalisés), ajoutez des buckets via la variable
`storage_buckets` dans le module de plateforme (`Metabase_CloudRun` ou `Metabase_GKE`) :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

## 7. Scripts {#7-scripts}

Le répertoire `scripts/` dans `Metabase_Common` contient :

| Fichier | Objectif |
|---|---|
| `Dockerfile` | Image Metabase personnalisée étendant `metabase/metabase` avec le script de point d'entrée de la plateforme. |
| `entrypoint.sh` | Point d'entrée de la plateforme qui injecte les détails de connexion Cloud-SQL-Proxy avant de passer la main au processus Metabase. |
| `db-init.sh` | Script de configuration PostgreSQL idempotent — crée la base de données et l'utilisateur de l'application et accorde les privilèges. Exécuté à l'aide de `postgres:15-alpine`. |

---

Pour la configuration spécifique à Metabase orientée utilisateur (variables par groupe, sorties,
et comment explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[Metabase_GKE](Metabase_GKE.md)** et **[Metabase_CloudRun](Metabase_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Metabase sur Google Cloud Run](Metabase_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Metabase sur GKE Autopilot](Metabase_GKE.md) — cette configuration déployée sur GKE.
