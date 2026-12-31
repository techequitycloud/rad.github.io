---
title: "Matomo Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Matomo — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Matomo_Common.md @ 2ea88681 sha256:244d324c5aad -->

# Matomo Common — Configuration partagée de l'application {#matomo-common--shared-application-configuration}

`Matomo_Common` est la **couche application partagée** pour Matomo. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Matomo sur laquelle s'appuient [Matomo_GKE](Matomo_GKE.md) et [Matomo_CloudRun](Matomo_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède pas ses propres entrées d'interface de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Matomo, consultez les guides de plateforme ([Matomo_GKE](Matomo_GKE.md), [Matomo_CloudRun](Matomo_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Matomo_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | S'appuie sur l'image officielle `matomo` (tag provenant de `application_version`, par défaut `6-apache`) et ajoute le script de démarrage | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** comme le seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job `db-init` (base de données et utilisateur) et le job `matomo-setup` (installation et mises à jour) | Sortie `initialization_jobs` |
| Environnement principal | Définit `MATOMO_DATABASE_ADAPTER = "mysql"` et `MATOMO_DATABASE_TABLES_PREFIX = "matomo_"` | Variables d'environnement du conteneur en cours d'exécution |
| Stockage objets | Déclare le bucket **Cloud Storage** `matomo-data` | Sortie `storage_buckets` |
| Secrets | Mot de passe du premier propriétaire et clé de la copie de configuration chiffrée | Secret Manager |
| Tests de santé | Transmet la configuration de la sonde de démarrage/vivacité de la variante (par défaut : démarrage TCP avec un seuil de 40 échecs ; vivacité HTTP `/` avec un délai initial de 300 s) | §Observability dans les guides de plateforme |

---

## 2. Image de conteneur {#2-container-image}

`scripts/Dockerfile` ajoute quatre fichiers à l'image officielle `matomo:<application_version>` :

| Fichier | Ce qu'il fait |
|---|---|
| `rad-entrypoint.sh` | Applique les paramètres PHP, exécute `rad-setup.php`, puis démarre Apache. Avec l'argument `setup`, il prépare uniquement le site ; le job `matomo-setup` l'utilise. |
| `rad-setup.php` | Décide à partir de la base de données et du disque partagé s'il faut installer, mettre à jour, restaurer la configuration ou s'arrêter. Il ne supprime jamais une table. |
| `rad-install.php` | Crée les tables, le premier propriétaire et le premier site web avec les classes propres à Matomo. |
| `rad-guard.php` | S'exécute avant chaque requête web et renvoie 503 tant que `config.ini.php` est absent ou incomplet, de sorte que l'installateur web ne s'ouvre jamais. |

Un seul conteneur fonctionne sur un site à la fois ; un verrou MySQL fait patienter les autres.

```bash
# Confirm the deployed image
gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" \
  --format='value(spec.template.spec.containers[0].image)'
```

---

## 3. Configuration de la base de données et variables d'environnement {#3-database-configuration-and-environment-variables}

Le script de démarrage écrit ces paramètres dans `config.ini.php`, et y met à jour l'adresse et le mot de passe lorsqu'ils changent :

| Variable d'env | Source |
|---|---|
| `MATOMO_DATABASE_HOST` | Injecté par le socle — l'**IP privée** Cloud SQL pour une connexion TCP sur Cloud Run (`enable_cloudsql_volume = false`) ; le proxy loopback sur GKE |
| `MATOMO_DATABASE_USERNAME` / `MATOMO_DATABASE_DBNAME` | Noms d'utilisateur et de base de données à la portée du déploiement, injectés par le socle |
| `MATOMO_DATABASE_PASSWORD` | Référence Secret Manager injectée par le socle (`app_secrets`) |
| `MATOMO_DATABASE_ADAPTER` | `mysql` — défini ici |
| `MATOMO_DATABASE_TABLES_PREFIX` | `matomo_` — défini ici |

Le mapping hôte/utilisateur/nom/mot de passe est câblé dans l'élément `main.tf` du module Application via le mécanisme `db_*_env_var_name` du socle — `Matomo_Common` évite délibérément de les coder en dur, prévenant ainsi toute incompatibilité de préfixe avec les noms propres au déploiement.

```bash
# Inspect the injected database env vars on the deployed revision
gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" \
  --format="json(spec.template.spec.containers[0].env)" | grep -i MATOMO_DATABASE
```

---

## 4. Bootstrap de la base de données — le job `db-init` {#4-database-bootstrap--the-db-init-job}

Lorsque la variante appelante ne transmet aucun `initialization_jobs`, `Matomo_Common` fournit un job `db-init` par défaut (image `mysql:8.0-debian`, `execute_on_apply = true`, 3 essais) exécutant `scripts/db-init.sh`, qui de manière idempotente :

1. Se connecte en tant qu'utilisateur root MySQL — en privilégiant le **socket Unix** du proxy d'authentification Cloud SQL lorsqu'il est monté (en attendant jusqu'à 30 s qu'il apparaisse), sinon en recourant au **TCP via l'IP privée** (`DB_IP`), en ajoutant `--get-server-public-key` pour l'échange de clés RSA `caching_sha2_password` de MySQL 8 sur TCP en clair.
2. Crée l'utilisateur de l'application (`CREATE USER IF NOT EXISTS` + `ALTER USER` pour converger vers le mot de passe).
3. Crée la base de données (`CREATE DATABASE IF NOT EXISTS`) et accorde à l'utilisateur tous les privilèges sur celle-ci.
4. **Vérifie que l'utilisateur de l'application peut se connecter** — faisant échouer bruyamment le job en cas de problème d'identifiants ou de privilèges, et préchauffant le cache d'authentification `caching_sha2_password` côté serveur pour que le client PHP de Matomo utilise le chemin d'authentification rapide.
5. Arrête proprement le sidecar du proxy Cloud SQL (`POST /quitquitquit`, repli sur SIGKILL) afin que le job se termine proprement sur GKE.

Le job crée uniquement la base de données vide. Le job `matomo-setup` s'exécute ensuite, avec l'image propre au module et le disque partagé, et installe ou met à jour Matomo.

```bash
gcloud run jobs executions list --project "$PROJECT" --region "$REGION" \
  --filter="metadata.name~matomo"
```

---

## 5. Secrets {#5-secrets}

| Secret | Variable d'env | Utilisation |
|---|---|---|
| `…-admin-password` | `MATOMO_ADMIN_PASSWORD` | Mot de passe du premier propriétaire. Utilisé uniquement lorsque Matomo est installé dans une base de données vide. |
| `…-config-key` | `MATOMO_CONFIG_KEY` | Chiffre la copie de `config.ini.php` dans la base de données. Sans cela, une configuration perdue ne peut pas être restaurée à partir de la copie. |

Le mot de passe de la base de données est géré par le socle et injecté sous la forme `MATOMO_DATABASE_PASSWORD`.

```bash
gcloud secrets list --project "$PROJECT" --filter="name~matomo"
```

---

## 6. Stockage objets {#6-object-storage}

Un bucket **Cloud Storage** `matomo-data` dédié (situé dans une région, avec suppression forcée) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Combiné au volume Filestore (NFS) qui conserve `/var/www/html`, cela offre à Matomo un stockage durable pour les exportations et les données auxiliaires.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~matomo-data"
```

---

Pour la configuration spécifique à Matomo et destinée à l'utilisateur (variables par groupe, sorties et méthodes d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme :
**[Matomo_GKE](Matomo_GKE.md)** et **[Matomo_CloudRun](Matomo_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Matomo sur Google Cloud Run](Matomo_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Matomo sur GKE Autopilot](Matomo_GKE.md) — cette configuration déployée sur GKE.
