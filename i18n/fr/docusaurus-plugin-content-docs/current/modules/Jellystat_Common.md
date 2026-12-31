---
title: "Jellystat Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Jellystat — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Jellystat_Common.md @ 2ea88681 sha256:0fe1133e4408 -->

# Jellystat Common — Configuration d'application partagée {#jellystat-common--shared-application-configuration}

`Jellystat_Common` est la **couche application partagée** pour Jellystat. Elle n'est
pas déployée seule ; elle fournit plutôt la configuration spécifique
à Jellystat sur laquelle s'appuient [Jellystat_GKE](Jellystat_GKE.md) et
[Jellystat_CloudRun](Jellystat_CloudRun.md), afin que les deux variantes
de plateforme se comportent de manière identique là où c'est important. Les utilisateurs
finaux ne configurent jamais directement cette couche (elle ne possède aucune
entrée d'UI de déploiement propre), mais comprendre ce qu'elle fournit explique
les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Jellystat, consultez
les guides de plateforme ([Jellystat_GKE](Jellystat_GKE.md),
[Jellystat_CloudRun](Jellystat_CloudRun.md)) et les guides du socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Jellystat_Common | Où cela apparaît |
|---|---|---|
| Secret cryptographique | Génère `JWT_SECRET` (alphanumérique de 50 caractères) et le stocke dans **Secret Manager** | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Mot de passe d'installation | Génère un mot de passe et le stocke dans **Secret Manager** ; le navigateur le demande tant que Jellystat n'est pas configuré | Sortie `setup_password_secret` |
| Image de conteneur | Référence l'image préconstruite officielle `cyfershepard/jellystat` — aucun build personnalisé | Sortie `container_image` du déploiement de plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme le seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage objet | Déclare un petit compartiment (bucket) **Cloud Storage** `backups` | Sortie `storage_buckets` |
| Paramètres principaux | Fixe `container_port = 3000` (le port d'écoute codé en dur de Jellystat) | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `/auth/isConfigured` | § Observabilité dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager :

- **`JWT_SECRET`** — une chaîne aléatoire alphanumérique de 50 caractères. Utilisée par
  Jellystat pour signer ses propres jetons de session/authentification (reprend le modèle
  utilisé pour le `SECRET_KEY` de Django). La faire pivoter invalide
  toutes les sessions utilisateur actives (les utilisateurs doivent se
  reconnecter) mais n'entraîne aucune perte de données.
- **`RAD_SETUP_PASSWORD`** — le mot de passe d'installation (nom d'utilisateur `setup`). Il est
  demandé tant que Jellystat ne dispose pas d'un compte et d'un serveur multimédia
  connecté, et n'est plus utilisé ensuite.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~jellystat"

# Read the secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ;
le nom de son secret est indiqué dans les sorties du déploiement de la plateforme
(`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret
partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données, variables d'environnement non standard et bootstrap {#3-database-engine-non-standard-env-vars-and-bootstrap}

Jellystat nécessite **PostgreSQL 15** ; le moteur est fixe et MySQL ou d'autres
moteurs ne sont pas pris en charge. Jellystat lit également des noms de variables
d'environnement **non standard** pour sa connexion à la base de données — c'est le fait
le plus important concernant le câblage de ce module :

| Nom standard (toujours injecté) | Alias spécifique à Jellystat (également injecté) |
|---|---|
| `DB_HOST` | `POSTGRES_IP` |
| `DB_PORT` | `POSTGRES_PORT` |
| `DB_USER` | `POSTGRES_USER` |
| `DB_NAME` | `POSTGRES_DATABASE` |
| `DB_PASSWORD` | `POSTGRES_PASSWORD` |

Confirmé par la communauté : `POSTGRES_DB` ne fonctionne **pas** pour Jellystat — il
doit s'agir de `POSTGRES_DATABASE`. Le mappage des alias est codé en dur directement dans le
fichier `main.tf` (`db_host_env_var_name = "POSTGRES_IP"`, etc.) de chaque module
d'application plutôt que d'être exposé en tant que variable gérée par l'opérateur,
car il s'agit d'une caractéristique fixe de l'application et non de quelque chose
qu'un opérateur devrait avoir besoin de modifier.

Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant
`postgres:15-alpine` et effectue de manière idempotente les actions suivantes :

1. Détecte le socket Unix Cloud SQL Auth Proxy (Cloud Run) ou la boucle locale
   (loopback) du sidecar (GKE) et le mappe pour un accès `psql`,
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour) le rôle de l'application avec le mot de passe généré,
4. Crée (ou reconfigure) la base de données de l'application avec ce rôle comme
   propriétaire,
5. Accorde tous les privilèges sur la base de données et le schéma public,
6. Signale à Cloud SQL Auth Proxy de s'arrêter proprement (graceful shutdown).

Contrairement au modèle de clonage de source de Django sur lequel ce module a été échafaudé,
**aucun job de migration séparé n'est défini** — Jellystat applique ses propres
migrations de schéma automatiquement au démarrage, de sorte qu'une étape `db-migrate`
serait redondante.

Il est possible de relancer le job en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur figurent dans les
sorties du déploiement de la plateforme.

---

## 4. Image de conteneur {#4-container-image}

`Jellystat_Common` fait référence directement à l'image officielle de Docker Hub
(`container_image = "cyfershepard/jellystat"`, `image_source = "prebuilt"`,
`container_build_config.enabled = false`) — pas de Dockerfile, pas de build personnalisé,
pas de wrapper de point d'entrée (entrypoint). `scripts/setup-gate.mjs`, qui demande le mot de passe
d'installation, est chargé dans l'image inchangée via la variable d'environnement
`NODE_OPTIONS` ; une valeur `NODE_OPTIONS` provenant de `environment_variables` est
conservée et y est ajoutée. `container_port = 3000` correspond au port d'écoute codé en dur
de Jellystat (non configurable via une variable d'environnement, conformément au
problème amont n° 314).

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Jellystat_Common` établit la base de référence afin que l'application démarre
correctement lors du premier lancement :

- **Type de base de données** — `database_type = "POSTGRES_15"` (fixe).
- **Port** — `container_port = 3000` (fixe, correspond à la valeur codée en dur de
  l'application).
- **Pas d'intégration Redis.** Jellystat ne prend pas nativement en charge Redis ;
  les variables `enable_redis`/`redis_host`/`redis_port` n'existent
  qu'en tant que miroirs inertes du socle sur les modules d'application.
- **Pas de variable d'appairage Jellyfin.** Il n'y a aucune variable d'environnement,
  aucun secret et aucun champ de configuration nulle part dans cette couche pour
  l'URL ou la clé API du serveur Jellyfin compagnon — cet appairage s'effectue
  entièrement via l'interface web de Jellystat après le premier démarrage (consultez
  la section sur le comportement de l'application dans les guides de plateforme).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `/auth/isConfigured` — un point de terminaison public
et non authentifié qui renvoie 200 dès que le serveur Jellystat est opérationnel,
sans nécessiter de connexion.

- **Cloud Run** utilise des sondes HTTP ciblant `/auth/isConfigured`.
- **GKE** utilise des sondes HTTP ciblant `/auth/isConfigured` pour les contrôles
  de démarrage et de vivacité.

---

## 7. Stockage objet {#7-object-storage}

Un petit compartiment (bucket) **Cloud Storage** `backups` optionnel est déclaré ici
et provisionné par le socle pour la fonctionnalité d'archivage d'exportation/sauvegarde
de base de données propre à Jellystat. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Jellystat et orientée utilisateur (variables par groupe,
sorties, et comment explorer chaque service depuis la console et la CLI), consultez les
guides de plateforme : **[Jellystat_GKE](Jellystat_GKE.md)** et
**[Jellystat_CloudRun](Jellystat_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Jellystat sur Google Cloud Run](Jellystat_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Jellystat sur GKE Autopilot](Jellystat_GKE.md) — cette configuration déployée sur GKE.
