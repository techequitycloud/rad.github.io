---
title: "Gatus Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Gatus — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Gatus_Common.md @ 2ea88681 sha256:f19f13bc3c78 -->

# Gatus Common — Configuration d'application partagée {#gatus-common--shared-application-configuration}

`Gatus_Common` est la **couche d'application partagée** pour Gatus. Elle n'est pas déployée seule ; à la place, elle fournit la configuration spécifique à Gatus sur laquelle s'appuient [Gatus_GKE](Gatus_GKE.md) et [Gatus_CloudRun](Gatus_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface utilisateur de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Gatus, consultez les guides de plateforme ([Gatus_GKE](Gatus_GKE.md), [Gatus_CloudRun](Gatus_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Gatus_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Encapsule l'image officielle `ghcr.io/twin/gatus` — un binaire statique véritablement sans distribution (distroless) — avec un fichier `config.yaml` intégré et un répertoire inscriptible vide `/data` ; compilation via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Aucun** — `database_type = "NONE"`. Gatus n'a pas de base de données externe ; son magasin d'historique optionnel est un fichier SQLite local | §Database dans les guides de plateforme |
| Bootstrap de base de données | **Aucun** — aucun job d'initialisation n'est injecté. `initialization_jobs` est transmis tel quel (vide par défaut) | Sortie `initialization_jobs` |
| Secrets cryptographiques | **Aucun** — `secret_ids` est vide. Gatus ne nécessite aucun identifiant au moment du déploiement ; la protection optionnelle par authentification de base (basic-auth) / OIDC est configurée directement dans `config.yaml` | — |
| Stockage d'objets | **Aucun** — `storage_buckets` est vide | Sortie `storage_buckets` |
| Paramètres principaux | Fixe `container_port = 8080` ; les points de terminaison, les alertes et le stockage sont entièrement basés sur des fichiers (`config.yaml`), et non pilotés par des variables d'environnement | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/health` | §Observability dans les guides de plateforme |

La structure de la sortie `config` (l'objet consommé par les deux variantes) est fixée ici : `container_port = 8080`, `database_type = "NONE"`, `image_source = "custom"`, `enable_image_mirroring = true`, ainsi qu'un ensemble vide `initialization_jobs` / `secret_ids` / `storage_buckets`.

---

## 2. Aucun secret, aucune base de données, aucun bucket {#2-no-secrets-no-database-no-buckets}

Contrairement à la plupart des modules d'application, `Gatus_Common` ne génère **rien** dans Secret Manager et ne provisionne **aucune** instance Cloud SQL ni aucun bucket GCS :

- `secret_ids = {}` et `secret_values = {}` — il n'y a pas d'identifiants générés automatiquement à injecter. Gatus n'a pas de système de compte utilisateur intégré ; il ne se connecte pas à une base de données externe et ne nécessite aucun mot de passe de bootstrap ni aucune clé de chiffrement.
- `storage_buckets = []` — Gatus conserve tout ce dont il a besoin (son magasin d'historique optionnel) dans un fichier SQLite local, et non dans le stockage d'objets.
- `database_type = "NONE"` — aucune instance Cloud SQL pour PostgreSQL/MySQL n'est créée. Les variables liées à la base de données qui apparaissent dans les guides de plateforme (`db_name`, `db_user`, `enable_cloudsql_volume`, `database_password_length`, …) sont inactives sauf si vous optez explicitement pour une base de données externe, ce que Gatus ne requiert pas.

**Le contrôle d'accès est une étape de fichier de configuration, pas une étape post-déploiement.** Si vous souhaitez exiger une authentification pour afficher la page de statut, configurez le bloc `security` de Gatus (authentification de base ou OIDC) directement dans `modules/Gatus_Common/scripts/config.yaml` et rebuildez l'image — il n'y a pas d'API d'exécution ni d'interface d'administration pour cela.

---

## 3. Image de conteneur — une base véritablement sans distribution (distroless), pas de wrapper de point d'entrée {#3-container-image--a-genuinely-distroless-base-no-entrypoint-wrapper}

L'image personnalisée est un mince wrapper au-dessus de l'image de serveur Gatus officielle :

```dockerfile
ARG GATUS_VERSION=v5.36.0

FROM alpine:3.20 AS builder
RUN mkdir -p /data

FROM ghcr.io/twin/gatus:${GATUS_VERSION}
COPY config.yaml /config/config.yaml
COPY --from=builder /data /data

EXPOSE 8080
```

- **ARG de build spécifique à l'application.** Le tag de base est piloté par `GATUS_VERSION`, et **non** par le tag générique `APP_VERSION` injecté par le socle. Gatus publie des tags préfixés par `v` (par ex. `v5.36.0`) et ne possède aucune variante `latest-<x>`, de sorte que `application_version =
  "latest"` correspond à une version récente épinglée (`v5.36.0`) — un build frais ne résout jamais un tag inexistant. Ceci est défini dans `Gatus_Common` via `gatus_image_version = var.application_version == "latest" ? "v5.36.0" : var.application_version`.
- **Compilé via Cloud Build et mis en miroir.** `image_source = "custom"` avec `enable_image_mirroring = true`, de sorte que l'image compilée atterrit dans l'Artifact Registry du projet plutôt que d'être récupérée depuis GHCR au moment de l'exécution (runtime).
- **Pas de shell, pas de wrapper de point d'entrée — confirmé via `docker export`.** Contrairement à tous les autres modules à build personnalisé de ce catalogue, `ghcr.io/twin/gatus` est véritablement sans distribution (distroless) : l'image finale ne contient rien d'autre que le binaire statique `/gatus`, `/config/config.yaml`, et les fichiers standard `passwd`/`group`/`hosts` — pas de shell, pas de busybox, pas d'éditeur de liens dynamique. Une étape `RUN` par rapport à l'étage final échouerait catégoriquement, et il n'y a aucun moyen (ni aucun besoin) d'greffer un point d'entrée basé sur un shell. Les instructions `EXPOSE 8080` et `ENTRYPOINT ["/gatus"]` de l'image de base elle-même sont laissées totalement intactes ; ce Dockerfile ajoute uniquement deux couches `COPY`. Un minuscule étage de **build** Alpine existe purement pour créer un répertoire vide `/data` que `COPY --from=builder` peut transporter dans l'image finale distroless (il n'y a pas de shell dans l'étage final pour exécuter `mkdir` lui-même).

---

## 4. La configuration est entièrement basée sur des fichiers — `config.yaml`, pas des variables d'environnement {#4-configuration-is-entirely-file-based--configyaml-not-environment-variables}

Contrairement à presque tous les autres modules d'application de ce catalogue, Gatus n'a **aucune convention de variable d'environnement par paramètre**. Chaque point de terminaison surveillé, intégration d'alerte et paramètre de stockage réside dans un seul fichier YAML — `modules/Gatus_Common/scripts/config.yaml` — intégré dans l'image au moment du build Cloud Build :

```yaml
storage:
  type: sqlite
  path: /data/data.db

endpoints:
  - name: example
    url: "https://example.org"
    interval: 5m
    conditions:
      - "[STATUS] == 200"
      - "[RESPONSE_TIME] < 5000"
```

- **Aucune API de rechargement de configuration à l'exécution et aucune interface d'administration pour modifier les vérifications.** Pour ajouter, supprimer ou modifier un point de terminaison surveillé, modifiez ce fichier et redéployez (ce qui rebuilde l'image personnalisée via Cloud Build) — il n'y a aucun moyen de le faire via l'application en cours d'exécution.
- **`environment_variables`** (transférée depuis les variables de plateforme) est destinée aux substitutions de style `${VAR}` propres à Gatus référencées *à l'intérieur* de `config.yaml` (par ex. un jeton de webhook d'alerte), et non aux substitutions de paramètres individuels de la manière dont la plupart des autres modules l'utilisent.

---

## 5. Le magasin d'historique SQLite — mode journal WAL codé en dur, un véritable écueil de persistance {#5-the-sqlite-history-store--hardcoded-wal-journal-mode-a-real-persistence-caveat}

Il est confirmé (via une vérification `sqlite3 PRAGMA journal_mode;` en direct sur un conteneur en cours d'exécution) que le magasin d'historique optionnel de Gatus (`storage.type: sqlite`) **code en dur le mode journal WAL** — aucun paramètre `config.yaml` ni paramètre de chaîne de connexion SQLite (`?_journal_mode=DELETE`, testé et confirmé inefficace) ne le désactive. La documentation de SQLite elle-même indique que le mode WAL n'est **pas pris en charge sur les systèmes de fichiers réseau**.

Cela a une conséquence directe sur les options de persistance :

- **Par défaut : éphémère.** `/data` est un simple répertoire inscriptible intégré dans l'image sans rien de monté — l'historique est réinitialisé à chaque redémarrage / redéploiement. C'est le comportement par défaut du module sur les deux plateformes, de manière délibérée, plutôt que de risquer une corruption silencieuse.
- **Cloud Run :** le seul mécanisme de persistance optionnel est NFS (`enable_nfs =
  true`), qui comporte le risque lié au mode WAL sur système de fichiers réseau décrit ci-dessus. Il n'y a pas d'option de PVC de bloc sur Cloud Run, **il n'y a donc aucun moyen totalement sûr de persister l'historique de Gatus sur Cloud Run**.
- **GKE :** `stateful_pvc_enabled = true` provisionne un véritable périphérique de bloc (et non gcsfuse) — c'est la **seule option de ce catalogue vérifiée comme sûre** pour le fichier SQLite en mode WAL de Gatus. Associez-la à `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) puisque le magasin d'historique de Gatus ne nécessite pas d'IOPS SSD, et le HDD évite le quota régional strict `SSD_TOTAL_GB` sur lequel la classe par défaut basée sur SSD puise.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut ciblent **`/health`** — le point de terminaison de santé intégré de Gatus, qui renvoie un code HTTP 200 dès que le serveur HTTP Fiber lie son port. Étant donné que Gatus n'a pas de migrations de base de données ni d'initialisation lourde, il devient sain (healthy) en quelques secondes après le démarrage.

---

Pour la configuration spécifique à Gatus et destinée à l'utilisateur (variables par groupe, sorties et exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Gatus_GKE](Gatus_GKE.md)** et **[Gatus_CloudRun](Gatus_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Gatus sur Google Cloud Run](Gatus_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Gatus sur GKE Autopilot](Gatus_GKE.md) — cette configuration déployée sur GKE.
