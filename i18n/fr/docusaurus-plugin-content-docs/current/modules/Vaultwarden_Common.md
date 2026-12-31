---
title: "Vaultwarden Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Vaultwarden — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Vaultwarden_Common.md @ 2ea88681 sha256:c3edcf93ea65 -->

# Vaultwarden Common — Configuration d'application partagée {#vaultwarden-common--shared-application-configuration}

`Vaultwarden_Common` est la **couche application partagée** de Vaultwarden. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Vaultwarden sur laquelle s'appuient à la fois [Vaultwarden_GKE](Vaultwarden_GKE.md) et [Vaultwarden_CloudRun](Vaultwarden_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface de déploiement qui lui soit propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Vaultwarden, consultez les guides de plateforme ([Vaultwarden_GKE](Vaultwarden_GKE.md), [Vaultwarden_CloudRun](Vaultwarden_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Vaultwarden_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Éingle `vaultwarden/server` et le Dockerfile qui l'encapsule ; construit une image personnalisée via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Détecte si le moteur sélectionné est PostgreSQL ou MySQL et sélectionne l'image de job `db-init` correspondante | Sortie `initialization_jobs` |
| Amorçage de la base de données | Définit le job de premier apply qui crée la base de données, l'utilisateur et les privilèges — idempotent, compatible avec PostgreSQL 15 et MySQL 8.0 | Sortie `initialization_jobs` |
| Stockage objets | Déclare le bucket **Cloud Storage** `vaultwarden-attachments` | Sortie `storage_buckets` |
| Paramètres de base | Transmet le port du conteneur, les limites de ressources, le nombre d'instances et les variables d'environnement au socle | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/alive` | Observabilité dans les guides de plateforme |
| Aucun secret d'application | Ne crée aucun secret Secret Manager — Vaultwarden gère son propre jeton d'administration et ses clés RSA dans le volume `/data` | Mentionné dans la section Sécurité des guides de plateforme |

---

## 2. Détection du moteur de base de données et amorçage {#2-database-engine-detection-and-bootstrap}

Le **job d'amorçage** `db-init` de `Vaultwarden_Common` prend en charge à la fois PostgreSQL 15 (par défaut) et MySQL 8.0 — le moteur est détecté à partir de la variable `database_type` transmise par le module de plateforme :

| `database_type` | Image du job d'init | `db-init.sh` `DB_ENGINE` |
|---|---|---|
| `POSTGRES_15` (ou toute valeur autre que MySQL) | `postgres:15-alpine` | `postgres` |
| `MYSQL_8_0` (ou toute valeur commençant par `MYSQL`) | `mysql:8.0-debian` | `mysql` |

Le script de démarrage obtient le même résultat via `VAULTWARDEN_DB_ENGINE` et construit une adresse `postgresql://` ou `mysql://` à partir des valeurs `DB_*` injectées. Avec MySQL sur Cloud Run, il utilise l'adresse IP privée (`DB_IP`) et non le socket Cloud SQL.

Lors du premier déploiement, le job `db-init` s'exécute automatiquement et de manière idempotente :

1. Crée la base de données Vaultwarden (si elle est absente).
2. Crée l'utilisateur de l'application avec le mot de passe généré.
3. Accorde à l'utilisateur tous les privilèges sur cette base de données.

Le job envoie une requête à `localhost:9091/quitquitquit` pour arrêter proprement le side-car Cloud SQL Auth Proxy une fois l'opération terminée. Inspectez directement la base de données avec :

```bash
# For PostgreSQL:
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.

# For MySQL:
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
  --project "$PROJECT"
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

---

## 3. Image de conteneur {#3-container-image}

`Vaultwarden_Common` construit une image wrapper personnalisée à partir du fichier `Dockerfile` présent dans son répertoire `scripts/`, en utilisant `vaultwarden/server:<version>` comme base. Le build s'exécute via Cloud Build et l'image résultante est stockée dans Artifact Registry.

La variable `application_version` (par défaut `1.38.0`) est transmise en tant qu'argument de build Docker (`APP_VERSION`), de sorte que la mise à niveau de Vaultwarden ne nécessite la modification d'une seule variable.

Inspectez l'image déployée :

```bash
gcloud artifacts docker images list <registry-region>-docker.pkg.dev/<project>/<repo> \
  --project "$PROJECT"
```

---

## 4. Paramètres de configuration principale de l'application {#4-core-application-settings}

`Vaultwarden_Common` assemble la configuration du conteneur afin que l'application démarre correctement au premier lancement. Le wrapper spécifique à la plateforme fusionne ensuite un petit ensemble de variables d'environnement supplémentaires avant de transmettre la configuration complète au socle :

| Variable injectée par le wrapper | Valeur | Objectif |
|---|---|---|
| `ROCKET_PORT` | `container_port` (par défaut `80`) | Port d'écoute HTTP Rocket de Vaultwarden |
| `SIGNUPS_ALLOWED` | `signups_allowed` (par défaut `false`) | Contrôle des inscriptions |
| `WEB_VAULT_ENABLED` | `web_vault_enabled` (par défaut `true`) | Bascule de l'interface Web |
| `DATA_FOLDER` | `/data` | Répertoire de données de Vaultwarden |
| `DOMAIN` | Variable `domain` ; si elle est vide, le script de démarrage utilise la propre adresse du site | URL publique pour WebAuthn, TOTP et les liens e-mail |

Variables d'environnement par défaut incluses dans la transmission de `Vaultwarden_Common` :

| Variable | Valeur par défaut | Objectif |
|---|---|---|
| `LOG_LEVEL` | `warn` | Niveau de verbosité des logs |
| `SHOW_PASSWORD_HINT` | `false` | Désactiver les indices de mot de passe en production |
| `SMTP_HOST` | `""` | Serveur SMTP (vide = e-mail désactivé) |
| `SMTP_PORT` | `587` | Port SMTP |
| `SMTP_FROM` | `vaultwarden@example.com` | Adresse de l'expéditeur |
| `SMTP_SSL` | `true` | Activer STARTTLS |

**Aucun jeton d'administration n'est généré automatiquement.** Le panneau `/admin` situé à l'adresse `/admin` est désactivé par défaut. Fournissez `ADMIN_TOKEN` via `environment_variables` dans le module de plateforme pour l'activer. Utilisez une valeur aléatoire forte (par ex. `openssl rand -base64 48`).

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes de démarrage et de vivacité ciblent toutes deux `/alive` — l'endpoint de santé léger dédié de Vaultwarden qui renvoie `OK` lorsque le serveur est en cours d'exécution. Vaultwarden démarre en quelques secondes en tant que binaire Rust compilé, les sondes utilisent donc un délai initial court de 30 s.

| Sonde | Chemin | Délai initial | Timeout | Période | Seuil d'échec |
|---|---|---|---|---|---|
| Startup | `/alive` | 30 s | 5 s | 10 s | 6 |
| Liveness | `/alive` | 30 s | 5 s | 30 s | 3 |

Les variantes GKE et Cloud Run utilisent toutes deux des sondes HTTP pour `/alive`. Contrairement à certaines applications PHP ou Java, Vaultwarden ne redirige pas le trafic de santé HTTP, aucun contournement de sonde TCP n'est donc requis.

---

## 6. Stockage objets {#6-object-storage}

Un bucket **Cloud Storage** portant le suffixe `vaultwarden-attachments` est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Ce bucket est destiné aux fichiers joints de Vaultwarden lors de l'utilisation d'un stockage basé sur GCS. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

Aucun secret Secret Manager au niveau de l'application n'est créé ici. Le mot de passe de la base de données est généré et géré par le socle ; nom de secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

Pour la configuration spécifique à Vaultwarden destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Vaultwarden_GKE](Vaultwarden_GKE.md)** et **[Vaultwarden_CloudRun](Vaultwarden_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Vaultwarden sur Google Cloud Run](Vaultwarden_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Vaultwarden sur GKE Autopilot](Vaultwarden_GKE.md) — cette configuration déployée sur GKE.
