---
title: "Ntfy Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Ntfy — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Ntfy_Common.md @ 2ea88681 sha256:f8dc79ec3f61 -->

# Ntfy Common — Configuration d'application partagée {#ntfy-common--shared-application-configuration}

`Ntfy_Common` est la **couche application partagée** pour ntfy. Elle n'est pas déployée de
manière autonome ; elle fournit plutôt la configuration spécifique à ntfy sur
laquelle s'appuient [Ntfy_GKE](Ntfy_GKE.md) et [Ntfy_CloudRun](Ntfy_CloudRun.md),
afin que les deux variantes de plate-forme se comportent de manière identique là
où cela compte. Les utilisateurs finaux ne configurent jamais directement cette
couche — elle ne possède aucune entrée d'UI de déploiement propre —, mais
comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez
dans la documentation de la plate-forme.

Pour l'infrastructure qui provisionne et exécute réellement ntfy, consultez les
guides de plate-forme ([Ntfy_GKE](Ntfy_GKE.md), [Ntfy_CloudRun](Ntfy_CloudRun.md))
et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Ntfy_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Encapsule l'image officielle `binwiederhier/ntfy` avec un script de point d'entrée personnalisé ; build via Cloud Build | Sortie `container_image` du déploiement de la plate-forme |
| Moteur de base de données | **Aucun** — `database_type = "NONE"`. ntfy n'a pas de base de données externe ; son cache de messages est un fichier SQLite local | §Database dans les guides de plate-forme |
| Amorçage de la base de données | **Aucun** — aucun job `db-init` n'est injecté. `initialization_jobs` est transmis tel quel (vide par défaut) | Sortie `initialization_jobs` |
| Secrets cryptographiques | **Aucun** — `secret_ids` est vide. ntfy n'a besoin d'aucun identifiant au moment du déploiement ; le contrôle d'accès est configuré après le déploiement dans le magasin d'utilisateurs/jetons de ntfy | — |
| Stockage objet | **Aucun** — `storage_buckets` est vide | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement de base de ntfy : adresse d'écoute (`:80`) et chemin du cache SQLite (`NTFY_CACHE_FILE`) | Comportement de l'application dans les guides de plate-forme |
| Contrôles de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/v1/health` | §Observability dans les guides de plate-forme |

La structure de la sortie `config` (l'objet consommé par les deux variantes) est
définie ici : `container_port = 80`, `database_type = "NONE"`,
`image_source = "custom"`, `enable_image_mirroring = true` et un ensemble
vide `initialization_jobs` / `secret_ids` /
`storage_buckets`.

---

## 2. Pas de secrets, pas de base de données, pas de buckets {#2-no-secrets-no-database-no-buckets}

Contrairement à la plupart des modules d'application, `Ntfy_Common` ne génère
**rien** dans Secret Manager et ne provisionne **aucune** instance Cloud SQL ni
aucun bucket GCS :

- `secret_ids = {}` et `secret_values = {}` — il n'y a pas d'identifiants
  générés automatiquement à injecter. ntfy est un relais pub/sub sans état ; il
  ne se connecte pas à une base de données externe et ne nécessite aucun mot de
  passe d'amorçage ni clé de chiffrement.
- `storage_buckets = []` — ntfy conserve tout ce dont il a besoin (son cache de
  messages et, s'il est activé, sa base de données d'authentification) dans un
  fichier SQLite local, et non dans le stockage objet.
- `database_type = "NONE"` — aucun Cloud SQL pour PostgreSQL/MySQL n'est créé.
  Les variables liées à la base de données qui apparaissent dans les guides de
  plate-forme (`db_name`, `db_user`, `enable_cloudsql_volume`,
  `database_password_length`, …) sont inactives, sauf si vous optez explicitement pour une
  base de données externe, ce que n'exige pas ntfy.

**Le contrôle d'accès est une étape post-déploiement.** Si vous souhaitez exiger
une authentification pour publier/subscrire à des topics, configurez les
utilisateurs et les jetons de contrôle d'accès propres à ntfy après le
déploiement en utilisant sa CLI (`ntfy user add`, `ntfy access …`) ou les
variables d'environnement `NTFY_AUTH_*`. Ceux-ci résident dans le fichier d'authentification
SQLite de ntfy, et non dans Secret Manager.

---

## 3. Image de conteneur et point d'entrée {#3-container-image-and-entrypoint}

L'image personnalisée est un wrapper léger autour de l'image officielle du serveur ntfy :

```dockerfile
ARG NTFY_VERSION=v2.39.0
FROM binwiederhier/ntfy:${NTFY_VERSION}
USER root
COPY ntfy-entrypoint.sh /usr/local/bin/ntfy-entrypoint.sh
RUN chmod +x /usr/local/bin/ntfy-entrypoint.sh
EXPOSE 80
ENTRYPOINT ["/usr/local/bin/ntfy-entrypoint.sh"]
```

- **ARG de build spécifique à l'application.** Le tag de base est piloté par
  `NTFY_VERSION`, et **non** par le tag générique `APP_VERSION` injecté par le
  socle. ntfy publie des tags préfixés par `v` (par exemple, `v2.39.0`) et n'a pas de variante `latest-<x>`, de sorte que
  `application_version =
  "latest"` correspond à une version récente épinglée (`v2.39.0`) — un nouveau build ne résout
  jamais un tag inexistant. Ceci est défini dans `Ntfy_Common` via
  `ntfy_image_version = var.application_version == "latest" ? "v2.39.0" : var.application_version`.
- **Build via Cloud Build et mise en miroir.** `image_source = "custom"` avec
  `enable_image_mirroring = true`, de sorte que l'image construite atterrit dans
  l'Artifact Registry du projet plutôt que d'être récupérée depuis Docker Hub au
  moment de l'exécution.
- **Le point d'entrée exécute `ntfy serve`** en tant que PID 1 après la préparation
  du répertoire de cache (voir ci-dessous).

---

## 4. Paramètres principaux de l'application et cache SQLite {#4-core-application-settings-and-the-sqlite-cache}

`Ntfy_Common` établit l'environnement de base de ntfy afin que le serveur démarre
correctement lors du premier lancement :

- **`NTFY_LISTEN_HTTP = ":80"`** — l'adresse de liaison, correspondant à `container_port = 80`.
- **`NTFY_CACHE_FILE = "/var/cache/ntfy/cache.db"`** — le cache de messages SQLite. Son
  répertoire doit être inscriptible avant que ntfy n'ouvre la base de données.

Le point d'entrée (`ntfy-entrypoint.sh`) gère la particularité de plate-forme qui,
sinon, casserait silencieusement un déploiement de base :

> Cloud Run exécute le conteneur avec un **système de fichiers racine en lecture
> seule**, de sorte que `mkdir -p /var/cache/ntfy` échoue avec l'erreur "Read-only file
> system" et, sous `set -e`, ferait quitter le conteneur avant même que
> ntfy ne démarre (apparaissant comme un dépassement de délai de la sonde de
> démarrage). Le point d'entrée essaie de créer et d'écrire dans le répertoire de
> cache configuré ; s'il n'est pas inscriptible, il **se replie sur `/tmp/ntfy`** (le seul chemin inscriptible sur une racine en lecture seule). Cela
> maintient un déploiement sans NFS sain tout en respectant un montage NFS ou
> PVC de bloc inscriptible lorsqu'il y en a un de fourni.

**Modèle de persistance.** Avec le cache éphémère par défaut, l'historique des
messages est perdu à chaque redémarrage/redéploiement du conteneur — ce qui
convient parfaitement pour un relais purement en temps réel. Pour un
**historique de messages durable**, associez `NTFY_CACHE_FILE` à un stockage
persistant :

- **Cloud Run / GKE :** activez le NFS (`enable_nfs = true`) et pointez le
  répertoire de cache vers le montage.
- **GKE uniquement :** utilisez un PVC de bloc StatefulSet (`stateful_pvc_enabled = true` avec
  `stateful_pvc_mount_path = "/var/cache/ntfy"`).

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut ciblent **`/v1/health`** — le point
de terminaison de santé intégré de ntfy, qui renvoie un code HTTP 200 avec
`{"healthy":true}` une fois que le serveur écoute. Comme ntfy n'a pas de migrations
de base de données ni d'initialisation lourde, il devient sain en quelques
secondes après le démarrage ; la généreuse fenêtre de démarrage par défaut
(délai initial de 30 secondes, 30 essais) constitue une marge de sécurité
prudente plutôt qu'une exigence.

---

Pour la configuration spécifique à ntfy et orientée utilisateur (variables par
groupe, sorties et méthode d'exploration de chaque service depuis la console et
la CLI), consultez les guides de plate-forme : **[Ntfy_GKE](Ntfy_GKE.md)** et
**[Ntfy_CloudRun](Ntfy_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Ntfy sur Google Cloud Run](Ntfy_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Ntfy sur GKE Autopilot](Ntfy_GKE.md) — cette configuration déployée sur GKE.
