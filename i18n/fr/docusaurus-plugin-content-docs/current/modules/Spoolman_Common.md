---
title: "Spoolman Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Spoolman — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Spoolman_Common.md @ 2ea88681 sha256:f6e5497b1c0a -->

# Spoolman Common — Configuration d'application partagée {#spoolman-common--shared-application-configuration}

`Spoolman_Common` est la **couche d'application partagée** pour Spoolman. Elle n'est pas déployée seule ; à la place, elle fournit la configuration spécifique à Spoolman sur laquelle s'appuient à la fois [Spoolman_GKE](Spoolman_GKE.md) et [Spoolman_CloudRun](Spoolman_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface utilisateur de déploiement propre — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Spoolman, consultez les guides de plateforme ([Spoolman_GKE](Spoolman_GKE.md), [Spoolman_CloudRun](Spoolman_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Spoolman_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | `ghcr.io/donkie/spoolman` — image officielle préconstruite, aucun build personnalisé | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** comme seul moteur pris en charge | §Base de données dans les guides de plateforme |
| Bootstrap de base de données | Aucun requis — le socle crée automatiquement le rôle et la base de données, et Spoolman effectue ses propres migrations au démarrage | Aucun `initialization_jobs` déclaré |
| Stockage objet | Aucun — Spoolman conserve tout son état dans Cloud SQL | Sortie `storage_buckets` (toujours `[]`) |
| Paramètres principaux | Définit `SPOOLMAN_DB_TYPE=postgres` et une issue de secours (escape hatch) `SPOOLMAN_DB_QUERY` vide | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `/api/health` | §Observabilité dans les guides de plateforme |

---

## 2. Aucun secret cryptographique {#2-no-cryptographic-secrets}

Contrairement à la plupart des modules d'application de ce catalogue, `Spoolman_Common` ne génère **aucun** secret Secret Manager spécifique à l'application. Spoolman ne possède aucune authentification propre à amorcer — il n'y a pas de compte administrateur, de clé d'API ou de clé de chiffrement à générer et à stocker. Le seul identifiant existant est le mot de passe de la base de données, qui est généré et géré entièrement par le socle (`App_CloudRun` / `App_GKE`), et non par cette couche.

```bash
# Confirm no app-specific secrets exist beyond the DB password:
gcloud secrets list --project "$PROJECT" --filter="name~spoolman"
```

Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Spoolman requiert **PostgreSQL 15** dans ce module ; le moteur est figé. Aucun job d'initialisation n'est déclaré — le socle crée automatiquement le rôle Postgres et la base de données pour `database_type = "POSTGRES_15"`, et Spoolman applique ses propres migrations de schéma Alembic automatiquement à **chaque** démarrage du conteneur (y compris le premier). C'est une simplification délibérée par rapport à la plupart des modules Common de ce catalogue, qui nécessitent un job `db-init` pour la création de rôles ou de bases de données, les attributions de privilèges ou l'installation d'extensions — Spoolman n'a besoin de rien de tout cela.

Le raccordement de la connexion mérite une mention spécifique : la couche SQLAlchemy de Spoolman construit son URL de base de données via `URL.create()` — un objet structuré avec des champs `host`/`port`/`username`/`password`/`database`/`query` distincts, et non une chaîne de connexion concaténée. C'est important car le chemin du répertoire de socket Unix du Cloud SQL Auth Proxy (`/cloudsql/<project>:<region>:<instance>`) contient des deux-points dans le nom de connexion de l'instance, ce qui perturbe l'analyse naïve des chaînes d'URL dans d'autres frameworks (une classe de bugs récurrents documentée dans ce catalogue — voir Vikunja et Logto). Spoolman y est totalement insensible : le chemin de la socket passe directement sous forme de champ structuré `host` sans aucune analyse. Cloud Run (socket Unix) et GKE (boucle locale/loopback du sidecar cloud-sql-proxy) se connectent donc tous deux sans configuration TLS/`sslmode` requise.

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs figurent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur {#4-container-image}

`Spoolman_Common` définit `image_source = "prebuilt"` et `container_image =
"ghcr.io/donkie/spoolman"` — aucune étape Cloud Build ne s'exécute. Il s'agit d'une véritable image amont préconstruite ; il n'y a aucun Dockerfile, script de point d'entrée (entrypoint) ou épinglage de version par build-arg dans ce module. Spoolman écoute sur le port `8000`.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Spoolman_Common` établit l'environnement minimal requis pour que Spoolman se connecte correctement à Postgres :

- **`SPOOLMAN_DB_TYPE = "postgres"`** — toujours injecté. Sans cela, Spoolman bascule silencieusement sur sa valeur par défaut intégrée (un fichier SQLite local au conteneur qui est effacé à chaque redémarrage) **sans le moindre message d'erreur**. Ne l'omettez jamais.
- **`SPOOLMAN_DB_QUERY = ""`** — une issue de secours (escape hatch) vide pour des paramètres de requête DSN supplémentaires (par ex. `sslmode=require`). Laissée vide car les deux plates-formes se connectent via une socket locale ou un bouclage (loopback) sans TLS requis ; ne la renseignez que si un déploiement en direct doit forcer une connexion TCP.

Les variables d'environnement `SPOOLMAN_DB_HOST` / `SPOOLMAN_DB_PORT` / `SPOOLMAN_DB_USERNAME` / `SPOOLMAN_DB_PASSWORD` / `SPOOLMAN_DB_NAME` ne sont **pas** définies par cette couche Common — elles sont directement associées (alias) au standard du socle `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` via les variables `db_*_env_var_name` déclarées dans `Spoolman_CloudRun` et `Spoolman_GKE`.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `/api/health` — un point de terminaison public et non authentifié qui renvoie un statut JSON 200/OK une fois que le serveur est entièrement initialisé et connecté à PostgreSQL.

- **Cloud Run** utilise des sondes HTTP ciblant `/api/health` avec un délai initial de 10 secondes.
- **GKE** utilise la même cible de sonde HTTP et les mêmes minutages.

---

## 7. Stockage objet {#7-object-storage}

Aucun bucket GCS n'est déclaré — `storage_buckets` renvoie toujours une liste vide. Spoolman conserve tout son état (bobines, filaments, fabricants, historique d'utilisation) dans Cloud SQL PostgreSQL ; il n'y a rien à persister sur un volume séparé.

---

Pour la configuration spécifique à Spoolman et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Spoolman_GKE](Spoolman_GKE.md)** et **[Spoolman_CloudRun](Spoolman_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Spoolman sur Google Cloud Run](Spoolman_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Spoolman sur GKE Autopilot](Spoolman_GKE.md) — cette configuration déployée sur GKE.
