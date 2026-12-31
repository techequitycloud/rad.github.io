---
title: "LobeChat Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module LobeChat — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/LobeChat_Common.md @ 2ea88681 sha256:53d3bf1a51bc -->

# LobeChat Common — Configuration d'application partagée {#lobechat-common--shared-application-configuration}

`LobeChat_Common` est la **couche application partagée** pour LobeChat. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à LobeChat sur laquelle s'appuie [LobeChat_GKE](LobeChat_GKE.md). Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut visibles dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement LobeChat, consultez le guide de la plateforme ([LobeChat_GKE](LobeChat_GKE.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_Common](App_Common.md)).

> **Remarque :** LobeChat n'est pris en charge que sur GKE. La variante Cloud Run a été supprimée — l'application Next.js de LobeChat se heurte à un problème de routage Cloud Run/GFE sur certains chemins de fragments de routes parallèles (parallel-route chunk paths) qui ne peut pas être corrigé au niveau du module.

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par LobeChat_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Build **personnalisé** léger `FROM lobehub/lobe-chat` ; version épinglée et mise en miroir dans Artifact Registry via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Port | Fixe `container_port = 3210` — le serveur LobeChat Next.js (épingle également `PORT=3210` dans l'image) | §Réseau (Networking) dans les guides de la plateforme |
| Moteur de base de données | `database_type = "NONE"` — Le mode par défaut de LobeChat **stocké côté client** conserve tout l'état dans le navigateur ; aucune instance Cloud SQL n'est provisionnée | §Vue d'ensemble (Overview) dans les guides de la plateforme |
| Secrets | **Aucun.** `secret_ids` et `secret_values` sont des maps vides | — |
| Stockage objet | **Aucun.** `storage_buckets` est vide — l'application est sans état (stateless) | — |
| Amorçage de la base de données | **Aucun.** `initialization_jobs` est vide — il n'y a pas de schéma à créer | Sortie `initialization_jobs` (vide) |
| Paramètres principaux | Aucune variable d'environnement injectée par le module ; tous les surcharges d'exécution transitent par `environment_variables` | Comportement de l'application dans les guides de la plateforme |
| Sondes de santé | Fournit les sondes par défaut de démarrage / de vivacité / de disponibilité ciblant `/` (HTTP 200, sans authentification) | §Observabilité dans les guides de la plateforme |

---

## 2. Sans état par conception — pas de secrets, pas de base de données, pas de stockage {#2-stateless-by-design--no-secrets-no-database-no-storage}

Dans son mode par défaut **stocké côté client**, LobeChat ne requiert aucun service d'arrière-plan côté serveur. Les utilisateurs ajoutent leurs propres clés d'API de fournisseurs de modèles (OpenAI, Anthropic, Google, etc.) côté client, conservées dans le `localStorage` du navigateur ; les conversations et les paramètres résident également dans le navigateur. Par conséquent :

- **Aucun secret** n'est généré. `secret_ids` / `secret_values` sont vides, et il n'y a aucune clé cryptographique à protéger ou à faire pivoter.
- **Aucune base de données** n'est provisionnée. `database_type = "NONE"`, donc aucune instance Cloud SQL, aucun job `db-init` et aucune migration ne s'exécutent au moment du déploiement.
- **Aucun stockage persistant** n'est déclaré. `storage_buckets` est vide — il n'y a pas de bucket GCS, de montage NFS ou de PVC de bloc par défaut.

LobeChat propose également un **mode base de données serveur** optionnel adossé à Postgres pour la synchronisation inter-appareils et l'historique centralisé ; ce mode n'est **pas** câblé par ce module. L'activer nécessiterait de provisionner Cloud SQL et d'injecter l'ensemble complet des variables d'environnement d'authentification `DATABASE_URL` / `KEY_VAULTS_SECRET` — ce qui sort du cadre du mode par défaut sans état.

Comme il n'y a pas de secrets côté serveur, le seul verrou d'accès disponible est la variable d'environnement optionnelle `ACCESS_CODE` (voir ci-dessous).

---

## 3. Image de conteneur et build {#3-container-image-and-build}

L'image standard `lobehub/lobe-chat` intègre déjà un point d'entrée serveur qui démarre le serveur Next.js sur `$PORT` (3210 par défaut) et sert l'interface utilisateur sur `/`. Étant donné que l'application ne nécessite aucune injection de configuration à l'exécution en mode stocké côté client, le Dockerfile est un **simple wrapper** qui se contente d'épingler la version et de définir `PORT=3210` — il ne **remplace pas** le point d'entrée de base :

```dockerfile
ARG LOBECHAT_VERSION=latest
FROM lobehub/lobe-chat:${LOBECHAT_VERSION}
ENV PORT=3210
EXPOSE 3210
```

`LOBECHAT_VERSION` est un ARG de build **spécifique à l'application** (et non le paramètre générique `APP_VERSION`, que le socle injecte dans `build_args` et qui écraserait `latest`). `LobeChat_Common` le définit à partir de `application_version`, et transforme `"latest"` en la version fixe 1.143.3, la dernière publiée pour `lobehub/lobe-chat`.

L'image est construite via Cloud Build (`image_source = "custom"`, `container_build_config.enabled = true`) et, lorsque `enable_image_mirroring = true` (la valeur par défaut), mise en miroir dans l'Artifact Registry du projet afin que les tirages à l'exécution restent au sein du projet. Inspectez l'image construite après le déploiement :

```bash
gcloud artifacts docker images list \
  <region>-docker.pkg.dev/$PROJECT/<repo> --project "$PROJECT"
```

Les valeurs `container_image` et `container_registry` se trouvent dans les [Sorties](LobeChat_GKE.md#5-outputs) du déploiement de la plateforme.

---

## 4. Sondes de santé {#4-health-probes}

Les trois sondes ciblent le chemin racine `/`, que le serveur LobeChat Next.js sert en tant que HTTP 200 non authentifié une fois qu'il a démarré :

- **Sonde de démarrage (startup probe)** — HTTP `GET /`, délai initial de 10 s, période de 10 s, 6 échecs tolérés. Cette fenêtre généreuse s'adapte au démarrage à froid Next.js `next-server`.
- **Sonde de vivacité (liveness probe)** — HTTP `GET /`, délai initial de 15 s, période de 30 s, 3 échecs.
- **Sonde de disponibilité (readiness)** — HTTP `GET /`, délai initial de 10 s, période de 10 s, 3 échecs.

Le module de variante ([LobeChat_GKE](LobeChat_GKE.md)) peut remplacer les objets de sonde de démarrage et de vivacité, mais la valeur par défaut `/` fonctionne "clé en main" car elle ne nécessite ni authentification ni connectivité à une base de données.

---

## 5. Surcharges d'exécution optionnelles {#5-optional-runtime-overrides}

`LobeChat_Common` n'injecte aucune variable d'environnement qui lui soit propre — tout ce que l'opérateur souhaite passe par la map `environment_variables` de la variante. Les deux plus utiles :

- **`ACCESS_CODE`** — une phrase de passe partagée qui protège toute l'interface utilisateur. Définissez-la sur tout déploiement accessible publiquement pour empêcher l'utilisation anonyme de l'interface de chat (et de toute clé de fournisseur qu'un utilisateur collerait).
- **Paramètres par défaut des fournisseurs de modèles** — par exemple `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` ou `OPENAI_PROXY_URL` pour préconfigurer un fournisseur côté serveur au lieu de s'appuyer sur la clé stockée dans le navigateur de chaque utilisateur. Traitez toute clé de fournisseur que vous injectez comme sensible et fournissez-la via `secret_environment_variables` plutôt qu'en clair dans `environment_variables`.

Redis est optionnel et désactivé par défaut ; lorsqu'il est activé, il est utilisé uniquement pour la limitation du taux de requêtes (rate limiting) et la détection de bots sur les déploiements publics (consultez la section §Redis des guides de la plateforme).

---

Pour la configuration spécifique à LobeChat destinée à l'utilisateur (variables par groupe, sorties, et comment explorer le service depuis la Console et la CLI), consultez le guide de la plateforme : **[LobeChat_GKE](LobeChat_GKE.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [LobeChat sur GKE Autopilot](LobeChat_GKE.md) — cette configuration déployée sur GKE.
