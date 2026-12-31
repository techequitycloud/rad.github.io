---
title: "Windmill Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Windmill — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Windmill_Common.md @ 2ea88681 sha256:e786f522da77 -->

# Windmill Common — Configuration partagée de l'application {#windmill-common--shared-application-configuration}

`Windmill_Common` est la **couche application partagée** pour Windmill. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Windmill sur laquelle s'appuient à la fois [Windmill_GKE](Windmill_GKE.md) et [Windmill_CloudRun](Windmill_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Windmill, consultez les guides de plateforme ([Windmill_GKE](Windmill_GKE.md), [Windmill_CloudRun](Windmill_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Windmill_Common | Où cela apparaît |
|---|---|---|
| Identifiant SMTP | Génère un mot de passe SMTP temporaire et le stocke dans **Secret Manager** | Récupération et remplacement via Secret Manager (voir ci-dessous) |
| Image de conteneur | Éingle l'image officielle `ghcr.io/windmill-labs/windmill` et construit un wrapper personnalisé avec un script de démarrage (*startup shim*) | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Impose **Cloud SQL for PostgreSQL 16** comme seul moteur pris en charge | §Base de données dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement qui crée la base de données, l'utilisateur, les rôles et les privilèges | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket **Cloud Storage** `data` (`gcs-<app><tenant-prefix>-data`) pour les sorties de workflows et les artefacts | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement Windmill de base (mode serveur+worker combiné, isolation par espace de noms désactivée, journaux structurés, métriques Prometheus, URL du service) | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la configuration par défaut des sondes de démarrage, de vivacité et de disponibilité (readiness) ciblant `/api/version` | §Observabilité dans les guides de plateforme |

---

## 2. Identifiant SMTP dans Secret Manager {#2-smtp-credential-in-secret-manager}

Le mot de passe SMTP de Windmill est généré sous forme de valeur temporaire de 16 caractères et stocké en tant que secret Secret Manager — il n'est jamais défini en clair. Le nom du secret suit le préfixe de ressource du déploiement. Avant d'activer les notifications par e-mail, remplacez la valeur temporaire par votre véritable mot de passe SMTP :

```bash
# List and identify the SMTP secret:
gcloud secrets list --project "$PROJECT" --filter="name~smtp-password"
# Replace the placeholder with your real SMTP password:
echo -n "your-real-smtp-password" | gcloud secrets versions add \
  <smtp-secret-name> --data-file=- --project "$PROJECT"
```

Après avoir mis à jour le secret, redéployez ou redémarrez le service pour prendre en compte la nouvelle valeur. Fournissez également les paramètres SMTP restants via `environment_variables` dans le module de plateforme :

```bash
# Variables to add: WINDMILL_SMTP_HOST, WINDMILL_SMTP_PORT, WINDMILL_SMTP_FROM
gcloud run services update <service-name> \
  --update-env-vars "WINDMILL_SMTP_HOST=smtp.example.com,WINDMILL_SMTP_PORT=587,WINDMILL_SMTP_FROM=noreply@example.com" \
  --region "$REGION" --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Windmill nécessite **PostgreSQL 16** ; le moteur est figé et aucun autre type de base de données n'est pris en charge. Lors du premier déploiement, un job unique (`db-init`) se connecte à Cloud SQL via le proxy d'authentification (Auth Proxy) et effectue de manière idempotente les actions suivantes :

1. crée les rôles PostgreSQL `windmill_admin` et `windmill_user` (s'ils sont absents),
2. crée l'utilisateur de l'application avec le mot de passe généré,
3. crée la base de données de l'application possédée par l'utilisateur,
4. octroie à l'utilisateur tous les privilèges sur la base de données et le schéma `public`, et
5. accorde à l'utilisateur l'appartenance à `windmill_admin` et `windmill_user` — Windmill émet `SET ROLE windmill_admin` lors de requêtes privilégiées, ce qu'un utilisateur Cloud SQL non-superutilisateur ne peut faire qu'en tant que membre de ce rôle.

Le job utilise `postgres:16-alpine` et peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs figurent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et script de démarrage {#4-container-image-and-startup-shim}

`Windmill_Common` construit une image de conteneur personnalisée étendant l'image officielle `ghcr.io/windmill-labs/windmill`. Le wrapper personnalisé ajoute `entrypoint.sh`, qui :

- Construit `DATABASE_URL` à partir des variables `DB_*` injectées par la plateforme au démarrage, en gérant à la fois le chemin du socket Unix Cloud SQL Auth Proxy et les connexions TCP standard.
- Définit `BASE_URL` et `BASE_INTERNAL_URL` à partir de `GKE_SERVICE_URL` (lors d'une exécution sur GKE et si l'IP du LoadBalancer est disponible) ou à partir de la variable d'environnement `BASE_URL` fournie par la plateforme.
- Lance le processus du serveur Windmill avec l'appel `exec windmill`.

Ce script (*shim*) garantit que Windmill se configure correctement qu'il s'exécute sur Cloud Run ou GKE Autopilot, et que la connexion à la base de données utilise un socket ou TCP.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Windmill_Common` établit l'environnement Windmill de base afin que l'application démarre correctement lors du premier lancement :

- **Mode combiné serveur + worker** — `MODE=server,worker` et `NUM_WORKERS=3` exécutent le serveur d'API et les workers d'exécution de scripts dans un seul processus. C'est approprié pour Cloud Run et les déploiements GKE à un seul pod ; pour le dimensionnement de workers dédiés, définissez des Deployments Kubernetes supplémentaires ou augmentez `max_instance_count`.
- **Isolation par espace de noms Linux désactivée** — `DISABLE_NSJAIL=true` est toujours injecté. Cloud Run et GKE Autopilot manquent tous deux de `CAP_SYS_ADMIN` et d'espaces de noms utilisateur (*user namespaces*) ; le bac à sable (*sandbox*) de Windmill requiert cet indicateur.
- **Groupe de workers** — `WORKER_GROUP=default` signifie que tous les scripts et flux sont acheminés vers le pool de workers par défaut, sauf indication contraire. `WORKER_TAGS` contient toutes les balises par défaut de Windmill, de sorte que ce pool exécute également les jobs SQL, GraphQL et REST, que Windmill confie autrement à un groupe `native` séparé.
- **Journalisation structurée en JSON** — `JSON_FMT=true` et `RUST_LOG=windmill=info` garantissent que les journaux sont structurés et analysables par Cloud Logging.
- **Point de terminaison des métriques Prometheus** — `METRICS_ADDR=:9001` expose les métriques internes de Windmill pour le scraping au sein du VPC.
- **URL du service** — `BASE_URL` et `BASE_INTERNAL_URL` sont définis à partir de l'URL du service injectée par la plateforme afin que les redirections OAuth, les rappels de webhooks et les liens profonds de l'interface Windmill se résolvent tous correctement.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les trois types de sondes ciblent `GET /api/version`, qui renvoie un code HTTP 200 avec la chaîne de version de Windmill lorsque le service est sain et entièrement connecté à PostgreSQL.

| Sonde | Type | Chemin | Délai initial | Période | Seuil d'échec |
|---|---|---|---|---|---|
| Démarrage (Startup) | HTTP | `/api/version` | 60 s | 10 s | 10 |
| Vivacité (Liveness) | HTTP | `/api/version` | 60 s | 30 s | 3 |
| Disponibilité (Readiness) | HTTP | `/api/version` | 30 s | 10 s | 3 |

La sonde de démarrage (*startup probe*) autorise jusqu'à 160 secondes (délai de 60 s + 10 × 10 s) pour que Windmill se connecte à la base de données et exécute les éventuelles migrations en attente lors du premier lancement. Contrairement aux applications basées sur PHP qui nécessitent des sondes TCP pour éviter les boucles de redirection, le point de terminaison `/api/version` de Windmill répond avec un corps JSON brut via HTTP — aucune gestion de redirection n'est requise sur Cloud Run ou GKE.

---

## 7. Stockage objet {#7-object-storage}

Un bucket **Cloud Storage** dédié (suffixe de nom `data`, c'est-à-dire `gcs-<app><tenant-prefix>-data`) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Ce bucket contient les sorties de workflows, les artefacts de jobs et tous les fichiers produits par l'exécution de scripts. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

Des buckets supplémentaires peuvent être définis dans le module de plateforme via `storage_buckets`, et des montages GCS Fuse peuvent être configurés via `gcs_volumes` pour rendre les buckets directement accessibles sous forme de chemin de système de fichiers à l'intérieur du conteneur.

---

Pour la configuration spécifique à Windmill et orientée utilisateur (variables par groupe, sorties, et comment explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Windmill_GKE](Windmill_GKE.md)** et **[Windmill_CloudRun](Windmill_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Windmill sur Google Cloud Run](Windmill_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Windmill sur GKE Autopilot](Windmill_GKE.md) — cette configuration déployée sur GKE.
