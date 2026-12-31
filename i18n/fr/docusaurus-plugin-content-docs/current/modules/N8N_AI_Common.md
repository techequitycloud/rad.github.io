---
title: "N8N AI Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module N8N AI — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/N8N_AI_Common.md @ 2ea88681 sha256:75ec9a5a5946 -->

# N8N AI Common — Configuration d'application partagée {#n8n-ai-common--shared-application-configuration}

`N8N_AI_Common` est la **couche d'application partagée** pour n8n AI. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à n8n sur laquelle reposent à la fois [N8N_AI_GKE](N8N_AI_GKE.md) et [N8N_AI_CloudRun](N8N_AI_CloudRun.md), de sorte que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune entrée d'interface de déploiement qui lui soit propre — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement n8n AI, consultez les guides de plateforme ([N8N_AI_GKE](N8N_AI_GKE.md), [N8N_AI_CloudRun](N8N_AI_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par N8N_AI_Common | Où cela apparaît |
|---|---|---|
| Secrets | Génère automatiquement `N8N_ENCRYPTION_KEY` (32 caractères) et `N8N_SMTP_PASS` (16 caractères) dans **Secret Manager** | Récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Build une image à partir de `node:24-alpine3.22` avec la version de n8n choisie sur npm | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | § Database dans les guides de plateforme |
| Port du conteneur | Définit en dur le port **5678** | Transféré en tant que `container_port` dans la sortie `config` |
| Bootstrap de la base de données | Définit `db-init` (base de données, utilisateur, privilèges) et `n8n-prepare` (premier propriétaire) | `initialization_jobs` dans la sortie `config` |
| Stockage objet | Déclare le bucket de données IA **Cloud Storage** (suffixe de nom `data`) | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement n8n de base (port, protocole, Redis, type de base de données, URL de webhooks, diagnostics) | Comportement de l'application dans les guides de plateforme |
| Services compagnons IA | Configure Qdrant et Ollama en tant que services supplémentaires dans la sortie `config` | Transféré au module socle sous la forme `additional_services` |
| Volume GCS Fuse | Déclare le volume GCS `n8n-data` monté sur `/mnt/gcs`, partagé par n8n, Qdrant et Ollama | Visible dans la configuration des volumes du module socle |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Trois secrets sont générés automatiquement lors du premier apply :

| Suffixe de l'ID du secret | Longueur | Caractères spéciaux | Injecté en tant que variable d'env. | Objectif |
|---|---|---|---|---|
| `<prefix>-n8nai-encryption-key` | 32 caractères | Oui | `N8N_ENCRYPTION_KEY` | Crypte tous les identifiants n8n au repos |
| `<prefix>-n8nai-smtp-password` | 16 caractères | Non | `N8N_SMTP_PASS` | Mot de passe SMTP fictif |
| `<prefix>-n8nai-admin-password` | 24 caractères | Oui | Utilisé uniquement par `n8n-prepare` | Mot de passe du premier propriétaire |

**La clé de chiffrement est critique.** Tous les identifiants n8n — clés API, jetons OAuth, mots de passe de workflows — sont chiffrés avec `N8N_ENCRYPTION_KEY`. Si le module est détruit et redéployé avec une clé différente, les identifiants existants deviennent définitivement illisibles. Sauvegardez ce secret avant toute opération de destruction (destroy).

Récupérez les secrets après le déploiement :

```bash
# List all secrets to find the correct names
gcloud secrets list --project "$PROJECT" --filter="name~encryption-key"

# Read the encryption key (store securely — treat like a password)
gcloud secrets versions access latest \
  --secret=<prefix>-n8nai-encryption-key \
  --project "$PROJECT"

# Read the SMTP password (replace with real SMTP credentials before enabling email)
gcloud secrets versions access latest \
  --secret=<prefix>-n8nai-smtp-password \
  --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`).

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

n8n requiert **PostgreSQL 15** ; le moteur est figé et MySQL n'est pas pris en charge. Lors du premier déploiement, un job unique `db-init` se connecte à Cloud SQL via le proxy d'authentification (Auth Proxy) et effectue de manière idempotente les actions suivantes :

1. crée la base de données n8n (par défaut : `n8n_db`),
2. crée l'utilisateur de l'application (par défaut : `n8n_user`) avec le mot de passe généré,
3. accorde à l'utilisateur les privilèges complets sur cette base de données.

Le job utilise l'image `postgres:15-alpine`, exécute `scripts/db-init.sh` et se termine par un arrêt propre du proxy. Il peut être relancé sans risque.

Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Paramètres principaux de l'application {#4-core-application-settings}

`N8N_AI_Common` établit l'environnement n8n de base afin que l'application démarre correctement lors du premier lancement :

- **Port et protocole.** `N8N_PORT = 5678` et `N8N_PROTOCOL = https` sont figés afin que n8n écoute sur le bon port et génère des URL absolues correctes.
- **URL de webhook et d'éditeur.** `WEBHOOK_URL` et `N8N_EDITOR_BASE_URL` sont définies sur l'URL de service prédite avant que le service ne soit créé, de sorte que les webhooks fonctionnent sans nécessiter un nouvel apply après que l'URL est connue.
- **Adresse Redis.** Utilisée uniquement en mode file d'attente (queue mode), qui n'est pas configuré. `QUEUE_BULL_REDIS_HOST` et `QUEUE_BULL_REDIS_PORT` sont définies lorsque Redis est activé. Si `redis_host` est vide, l'adresse IP du serveur NFS est substituée automatiquement à l'exécution via le mécanisme `$(NFS_SERVER_IP)`.
- **Type de base de données.** `DB_TYPE = postgresdb` est toujours injecté ; le module socle fournit les variables de connexion `DB_POSTGRESDB_*` restantes à partir des sorties de Cloud SQL.
- **Mode de données binaires.** `N8N_DEFAULT_BINARY_DATA_MODE = filesystem` stocke les données de workflow binaires sous `N8N_USER_FOLDER`, sur le partage NFS lorsque `enable_nfs` est activé.
- **Diagnostics.** `N8N_DIAGNOSTICS_ENABLED = true` et `N8N_METRICS = false` : `/metrics` n'a pas de connexion (sign-in), il serait donc public.

---

## 5. Services compagnons IA {#5-ai-companion-services}

Lorsque `enable_ai_components` est défini sur true, `N8N_AI_Common` injecte deux services supplémentaires dans la liste `config.additional_services` consommée par le module socle. Tous deux partagent le volume GCS `n8n-data` monté sur `/mnt/gcs`.

### Qdrant {#qdrant}

| Champ | Valeur |
|---|---|
| Image | `qdrant/qdrant:<qdrant_version>` |
| Port | 6333 |
| CPU | 1000m (1 vCPU) |
| Mémoire | 1Gi |
| Réplicas | 1 (fixe) |
| Ingress | Interne uniquement |
| Chemin de stockage | `/mnt/gcs/qdrant` (via `QDRANT__STORAGE__STORAGE_PATH`) |
| Test de santé | HTTP `GET /readyz` — délai initial de 15 s |
| Injecté dans n8n en tant que | `QDRANT_URL` (rempli automatiquement par le module socle) |

### Ollama {#ollama}

| Champ | Valeur |
|---|---|
| Image | `ollama/ollama:<ollama_version>` |
| Port | 11434 |
| CPU | Hérité de `cpu_limit` (par défaut : `2000m`) |
| Mémoire | Héritée de `memory_limit` (par défaut : `4Gi`) |
| Réplicas | 1 (fixe) |
| Ingress | Interne uniquement |
| Chemin des modèles | `/mnt/gcs/ollama/models` (via `OLLAMA_MODELS`) |
| Test de santé | HTTP `GET /` — délai initial de 20 s |
| Injecté dans n8n en tant que | `OLLAMA_HOST` (rempli automatiquement par le module socle) |

Les deux services sont supprimés lorsque `enable_ai_components = false` ou leur bascule respective (`enable_qdrant`, `enable_ollama`) est défini sur `false`.

---

## 6. Stockage objet {#6-object-storage}

Un bucket **Cloud Storage** dédié avec le suffixe de nom `data` est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Le bucket sert de magasin de stockage sous-jacent pour les volumes GCS Fuse partagés par les trois services. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~n8n"
```

---

Pour la configuration spécifique à n8n AI et destinée à l'utilisateur (variables par groupe, sorties et méthodes d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[N8N_AI_GKE](N8N_AI_GKE.md)** et **[N8N_AI_CloudRun](N8N_AI_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [N8N AI sur Cloud Run](N8N_AI_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [N8N AI sur GKE Autopilot](N8N_AI_GKE.md) — cette configuration déployée sur GKE.
