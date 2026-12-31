---
title: "Temporal Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Temporal — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Temporal_Common.md @ 2ea88681 sha256:c4f8750c5fe8 -->

# Temporal Common — Configuration d'application partagée {#temporal-common--shared-application-configuration}

`Temporal_Common` est la **couche de provisionnement de base de données partagée** pour Temporal. Elle n'est pas déployée seule ; elle fournit à la place les ressources Cloud SQL et les identifiants de base de données spécifiques à Temporal sur lesquels s'appuie [Temporal_GKE](Temporal_GKE.md), afin que le déploiement du serveur obtienne toujours des bases de données aux noms corrects et un secret de mot de passe cohérent. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas d'entrées d'UI de déploiement propres —, mais comprendre ce qu'elle fournit explique les noms des bases de données et des secrets que vous voyez dans les sorties de la plateforme.

Pour l'infrastructure qui exécute réellement Temporal, consultez le guide de plateforme ([Temporal_GKE](Temporal_GKE.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_Common](App_Common.md)).

> **GKE uniquement.** Il n'y a pas de variante `Temporal_CloudRun`. L'architecture de Temporal basée sur gRPC et le modèle d'exécution de workflows de longue durée ne sont pas compatibles avec le modèle sans état (stateless) et limité à la requête de Cloud Run.

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Temporal_Common | Où cela apparaît |
|---|---|---|
| Identifiant de base de données | Génère le mot de passe PostgreSQL de Temporal et le stocke dans **Secret Manager** | Récupération via Secret Manager (voir ci-dessous) |
| Base de données de persistance principale | Crée la base de données Cloud SQL qui stocke l'état des workflows, les files d'attente de tâches, les métadonnées d'espaces de noms, les minuteurs et les enregistrements d'activités | Sortie `temporal_db_name` |
| Base de données de visibilité | Crée la base de données Cloud SQL utilisée pour la recherche et le filtrage des workflows | Sortie `temporal_visibility_db_name` |
| Utilisateur PostgreSQL | Crée l'utilisateur de base de données partagé (les deux bases de données partagent un seul utilisateur) | Sortie `temporal_db_user` |
| Injection de secret | Expose `secret_ids = { POSTGRES_PWD = <secret-id> }` consommé par le pod du serveur Temporal | Injecté à l'exécution via le pilote CSI Secret Store |
| Buckets de stockage | Vide — Temporal ne requiert aucun bucket Cloud Storage | La sortie `storage_buckets` est toujours `[]` |

---

## 2. Identifiant de base de données dans Secret Manager {#2-database-credential-in-secret-manager}

Le mot de passe de la base de données Temporal est généré automatiquement (32 caractères alphanumériques) et stocké en tant que secret Secret Manager. Il n'est jamais défini en texte clair. Récupérez-le après le déploiement :

```bash
# The secret follows the deployment resource prefix; list and read it:
gcloud secrets list --project "$PROJECT" --filter="name~temporal-db-password"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le nom du secret est indiqué dans les sorties de déploiement de la plateforme sous la forme `temporal_db_password_secret_id`. Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et amorçage (bootstrap) {#3-database-engine-and-bootstrap}

Temporal requiert **PostgreSQL** ; MySQL n'est pas pris en charge. `Temporal_Common` cible l'instance Cloud SQL for PostgreSQL gérée par Services_GCP (découverte par étiquette d'instance ou substitution de nom explicite). À chaque déploiement, de manière idempotente, il :

1. Crée l'utilisateur PostgreSQL (partagé par les deux bases de données).
2. Crée la base de données de persistance principale.
3. Crée la base de données de visibilité (nommée `<prefix>_visibility`).

Une attente de 30 secondes garantit que la réplication globale de Secret Manager est terminée avant que les sorties de déploiement ne soient résolues.

L'image `temporalio/auto-setup` exécute ensuite toutes les migrations de schéma PostgreSQL automatiquement au premier démarrage — aucun job d'initialisation de schéma séparé n'est nécessaire.

Inspectez directement les bases de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
# List databases:
\l
# Inspect the Temporal schema:
\c <db-name>
\dt
```

Le nom de l'instance, les noms des bases de données et l'utilisateur figurent tous dans les sorties de déploiement de la plateforme.

---

## 4. Paramètres de base de données principaux {#4-core-database-settings}

`Temporal_Common` établit la topologie de base de données afin que le serveur se connecte correctement au premier démarrage :

- **Deux bases de données.** La base de données de persistance principale contient tout l'état d'exécution des workflows. La base de données de visibilité stocke les enregistrements d'exécutions en cours pour la recherche et le filtrage. Toutes deux partagent un utilisateur PostgreSQL unique par souci de simplicité.
- **Noms générés automatiquement.** Lorsque `temporal_database_name` et `temporal_visibility_database_name` sont laissés vides dans `Temporal_GKE`, les noms sont dérivés de `resource_prefix` du déploiement (`<prefix>` et `<prefix>_visibility`), les tirets étant remplacés par des underscores (requis pour les identifiants PostgreSQL valides). Cela évite les collisions lorsque plusieurs déploiements Temporal partagent une instance Cloud SQL.
- **Connexion IP privée directe.** Temporal se connecte à Cloud SQL via l'IP privée — pas de sidecar Auth Proxy. TLS est requis par Cloud SQL et est activé automatiquement dans la configuration du serveur.

---

## 5. Comportement du magasin de visibilité {#5-visibility-store-behaviour}

Le magasin de visibilité standard (PostgreSQL) prend en charge le filtrage de base des workflows par type de workflow, statut, heure de début/fin et ID de workflow. Lorsque `enable_elasticsearch = true` est défini dans `Temporal_GKE`, Elasticsearch prend le relais en tant que magasin de visibilité avancé, ajoutant la recherche en texte intégral et des attributs de recherche personnalisés. La base de données de visibilité PostgreSQL continue d'exister dans Cloud SQL mais n'est pas utilisée par Temporal lorsqu'Elasticsearch est actif.

---

## 6. Scripts {#6-scripts}

`Temporal_Common` fournit un répertoire `scripts/` contenant un seul fichier :

| Fichier | Objectif |
|---|---|
| `schema-init.sh` | Utilise `temporal-sql-tool` de `ghcr.io/temporalio/admin-tools` pour initialiser les deux schémas manuellement. Conservé pour les cas d'usage où la gestion externe des schémas est préférée. N'est relié à aucune entrée `initialization_jobs` dans le déploiement par défaut (`Temporal_GKE` définit `initialization_jobs = []`) — `temporalio/auto-setup` gère l'initialisation du schéma automatiquement au premier démarrage. |

`Temporal_GKE` définit `initialization_jobs = []` : l'utilisateur de base de données et les deux bases de données sont créés par les ressources `google_sql_user` et `google_sql_database` propres à `Temporal_Common` (§3).

---

Pour la configuration spécifique à Temporal et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez le guide de plateforme : **[Temporal_GKE](Temporal_GKE.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Temporal sur GKE Autopilot](Temporal_GKE.md) — cette configuration déployée sur GKE.
