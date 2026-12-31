---
title: "LiteLLM Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module LiteLLM — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/LiteLLM_Common.md @ 2ea88681 sha256:2f33033f863c -->

# LiteLLM Common — Configuration d'application partagée {#litellm-common--shared-application-configuration}

`LiteLLM_Common` est la **couche d'application partagée** pour LiteLLM. Elle n'est pas
déployée seule ; elle fournit à la place la configuration spécifique à LiteLLM sur
laquelle s'appuient à la fois [LiteLLM_GKE](LiteLLM_GKE.md) et
[LiteLLM_CloudRun](LiteLLM_CloudRun.md), afin que les deux variantes de plate-forme
se comportent de manière identique là où cela compte. Les utilisateurs finaux ne
configurent jamais directement cette couche — elle ne possède aucune entrée
d'interface de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer
les valeurs par défaut que vous voyez dans la documentation de la plate-forme.

Pour l'infrastructure qui provisionne et exécute réellement LiteLLM, consultez les
guides de plate-forme ([LiteLLM_GKE](LiteLLM_GKE.md),
[LiteLLM_CloudRun](LiteLLM_CloudRun.md)) et les guides de socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par LiteLLM_Common | Où cela apparaît |
|---|---|---|
| Identifiant admin | Génère `LITELLM_MASTER_KEY` (préfixé par `sk-`) et `LITELLM_SALT_KEY`, et stocke les deux dans **Secret Manager** | Récupéré via Secret Manager (voir ci-dessous) |
| Image de conteneur | Éingle l'image LiteLLM officielle (`ghcr.io/berriai/litellm`) et construit une image Cloud Build personnalisée avec un `entrypoint.sh` | Sortie `container_image` du déploiement de la plate-forme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plate-forme |
| Bootstrap de base de données | Définit le job du premier déploiement (`postgres:15-alpine`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Paramètres de base | Définit l'environnement LiteLLM de base (`HOST`, `STORE_MODEL_IN_DB`, `PROXY_BASE_URL`, paramètres Redis) | Comportement de l'application dans les guides de plate-forme |
| Contrôles de santé | Fournit la sonde de démarrage par défaut (`/health/readiness`) et la sonde de vivacité (`/health/liveliness`) | §Observabilité dans les guides de plate-forme |

---

## 2. Clé principale et clé de sel dans Secret Manager {#2-master-key-and-salt-key-in-secret-manager}

Deux secrets sont générés automatiquement lors du premier déploiement et stockés dans
Secret Manager — ils ne sont jamais définis en texte clair.

| Secret | Variable d'environnement | Objectif |
|---|---|---|
| `secret-<resource-prefix>-<app-name>-master-key` | `LITELLM_MASTER_KEY` | Clé d'API d'administration principale, préfixée par `sk-` pour la compatibilité OpenAI. Requise pour `/key/generate` et toutes les opérations d'administration. |
| `secret-<resource-prefix>-<app-name>-salt-key` | `LITELLM_SALT_KEY` | Sel pour hacher les clés virtuelles. **Ne jamais faire pivoter après l'émission de clés virtuelles** — toutes les clés existantes deviendraient définitivement invalides. |

Récupérez la clé principale après le déploiement :

```bash
# List secrets to find the right name, then access it:
gcloud secrets list --project "$PROJECT" --filter="name~master-key"
gcloud secrets versions access latest --secret=<master-key-secret> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le
nom de son secret est indiqué dans les sorties de déploiement de la plate-forme
(`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé
et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

LiteLLM nécessite **PostgreSQL 15** ; le moteur est fixe et MySQL n'est pas
pris en charge. Lors du premier déploiement, un job unique exécute `postgres:15-alpine` et
se connecte à Cloud SQL via le proxy d'authentification pour effectuer de manière idempotente les opérations suivantes :

1. créer la base de données LiteLLM (si elle est absente),
2. créer l'utilisateur de l'application avec le mot de passe généré,
3. octroyer à l'utilisateur tous les privilèges sur cette base de données.

Le job peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur se trouvent dans les
sorties de déploiement de la plate-forme.

---

## 4. Paramètres de base de l'application {#4-core-application-settings}

`LiteLLM_Common` établit l'environnement LiteLLM de base afin que l'application
démarre correctement lors du premier lancement :

- **`STORE_MODEL_IN_DB = "true"`** — la configuration du routage des modèles est stockée dans
  PostgreSQL, ce qui permet à l'interface d'administration de gérer les modèles et les
  clés virtuelles au moment de l'exécution sans redémarrage de conteneur. Définir
  cette valeur sur `"False"` désactive la gestion des clés basée sur la base de données.
- **`PROXY_BASE_URL`** — défini sur l'URL de service prédite afin que LiteLLM génère
  des URL de redirection correctes et l'URL de base compatible OpenAI annoncée aux clients.
- **`HOST = "0.0.0.0"`** — lie le proxy à toutes les interfaces à l'intérieur du conteneur.
- **`LITELLM_LOG = "INFO"`** — niveau de journalisation par défaut ; remplacez-le via
  `environment_variables` pour plus ou moins de verbosité.
- **Paramètres Redis** — `REDIS_HOST`, `REDIS_PORT` et `REDIS_PASSWORD` sont
  injectés lorsque `enable_redis = true` et un hôte sont fournis. Redis permet
  la mise en cache des réponses et le partage des compteurs de limitation de débit entre réplicas.

---

## 5. Image de conteneur et build {#5-container-image-and-build}

LiteLLM utilise `image_source = "custom"` avec un Dockerfile Cloud Build. L'image
personnalisée étend l'image officielle `ghcr.io/berriai/litellm-database:<application_version>`
(par défaut `main-stable`)
et intègre un script `entrypoint.sh` qui assemble `DATABASE_URL` au
démarrage du conteneur à partir des variables d'environnement `DB_HOST`,
`DB_USER`, `DB_NAME`, `DB_PASSWORD` et `DB_PORT` injectées par le socle.
Cela est nécessaire car le chemin du socket du proxy d'authentification Cloud SQL
n'est connu qu'au moment de l'exécution.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent les points de terminaison de santé dédiés de LiteLLM :

- **Sonde de démarrage (startup)** — HTTP GET `/health/readiness`, qui valide la
  connectivité à la base de données et confirme que les migrations Prisma ORM sont
  terminées avant que le trafic ne soit acheminé vers l'instance. Un seuil d'échec
  généreux s'adapte au temps de migration Prisma du premier démarrage.
- **Sonde de vivacité** — HTTP GET `/health/liveliness`, qui confirme que le processus
  du proxy s'exécute sans re-vérifier la base de données.

GKE et Cloud Run conservent tous deux des sondes HTTP pour ces points de terminaison — aucun
ajustement de sonde TCP n'est nécessaire car LiteLLM n'émet pas de redirections HTTP→HTTPS
qui briseraient les contrôles de santé.

---

Pour la configuration spécifique à LiteLLM et orientée utilisateur (variables par groupe,
sorties et comment explorer chaque service depuis la console et la CLI), consultez les
guides de plate-forme : **[LiteLLM_GKE](LiteLLM_GKE.md)** et
**[LiteLLM_CloudRun](LiteLLM_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [LiteLLM sur Google Cloud Run](LiteLLM_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [LiteLLM sur GKE Autopilot](LiteLLM_GKE.md) — cette configuration déployée sur GKE.
