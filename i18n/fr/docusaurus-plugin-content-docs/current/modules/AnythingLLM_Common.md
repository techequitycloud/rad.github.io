---
title: "AnythingLLM Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module AnythingLLM — paramètres au niveau de l'application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/AnythingLLM_Common.md @ 2ea88681 sha256:4fc9e213d9da -->

# AnythingLLM Common — Configuration partagée de l'application {#anythingllm-common--shared-application-configuration}

`AnythingLLM_Common` est la **couche d'application partagée** pour AnythingLLM. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à AnythingLLM sur laquelle s'appuient à la fois [AnythingLLM_GKE](AnythingLLM_GKE.md) et [AnythingLLM_CloudRun](AnythingLLM_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune entrée d'UI de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement AnythingLLM, consultez les guides de plateforme ([AnythingLLM_GKE](AnythingLLM_GKE.md), [AnythingLLM_CloudRun](AnythingLLM_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par AnythingLLM_Common | Où cela apparaît |
|---|---|---|
| Secrets d'application | Génère et stocke quatre secrets — `JWT_SECRET`, `AUTH_TOKEN`, `SIG_KEY`, `SIG_SALT` — dans **Secret Manager** | Récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Éingle (pin) l'image Node.js d'AnythingLLM et le pipeline Cloud Build qui l'étend | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme le seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job `db-init` qui crée la base de données et l'utilisateur avant le démarrage de l'application | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket de documents `anythingllm-docs` sur **Cloud Storage** ; injecte son nom en tant que `GOOGLE_CLOUD_STORAGE_BUCKET_NAME` | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement d'exécution de base d'AnythingLLM (`SERVER_PORT`, `STORAGE_DIR`, `UID`, `GID`) | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les valeurs par défaut des sondes de démarrage et de vivacité HTTP `/api/ping`, avec un délai initial étendu pour le chargement des modèles d'IA | §Observability dans les guides de plateforme |

---

## 2. Secrets d'application dans Secret Manager {#2-application-secrets-in-secret-manager}

Quatre secrets d'application AnythingLLM sont générés automatiquement lors du premier apply et stockés dans Secret Manager — le texte en clair n'apparaît jamais dans la configuration ni dans l'état Terraform.

| Secret | Variable d'environnement | Objectif |
|---|---|---|
| `<prefix>-jwt-secret` | `JWT_SECRET` | Signe tous les tokens d'authentification AnythingLLM. À traiter comme immuable après la première connexion d'un utilisateur — sa rotation déconnecte immédiatement tous les utilisateurs. |
| `<prefix>-auth-token` | `AUTH_TOKEN` | Token bearer d'API optionnel pour un accès REST programmatique. Laisser vide pour s'en remettre uniquement à l'authentification au niveau de l'application. |
| `<prefix>-sig-key` | `SIG_KEY` | Clé de signature HMAC pour les signatures de requêtes (32 caractères alphanumériques). |
| `<prefix>-sig-salt` | `SIG_SALT` | Sel (salt) utilisé avec `SIG_KEY` pour les signatures HMAC (32 caractères alphanumériques). |

Récupérez n'importe quel secret après le déploiement :

```bash
# List all secrets associated with the deployment:
gcloud secrets list --project "$PROJECT" --filter="name~anythingllm"
# Read a specific secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

AnythingLLM nécessite **PostgreSQL 15** via son ORM Prisma ; le moteur est figé et MySQL n'est pas pris en charge. Lors du premier déploiement, un job unique `db-init` se connecte à Cloud SQL via le proxy d'authentification et de manière idempotente :

1. crée l'utilisateur de base de données AnythingLLM avec le mot de passe généré,
2. crée la base de données de l'application (si elle est absente),
3. accorde à l'utilisateur tous les privilèges sur cette base de données.

Le script de point d'entrée construit ensuite la chaîne de connexion Prisma `DATABASE_URL` à partir des variables d'environnement `DB_*` au démarrage du conteneur, fonctionnant correctement sur les connexions par socket Unix (Cloud Run) et TCP (GKE).

Le job peut être relancé en toute sécurité. Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Paramètres principaux de l'application {#4-core-application-settings}

`AnythingLLM_Common` établit l'environnement d'exécution de base d'AnythingLLM afin que l'application démarre correctement au premier lancement :

- **`SERVER_PORT = 3001`** — Port HTTP natif d'AnythingLLM. Doit correspondre à `container_port`.
- **`STORAGE_DIR = /app/server/storage`** — Valeur par défaut de `AnythingLLM_Common` pour le répertoire où AnythingLLM stocke tous les documents d'espace de travail, les index vectoriels et les pièces jointes de conversation. **Les deux modules de plateforme appelants surchargent cette valeur**, non pas via `environment_variables` mais via leur propre `module_env_vars`, vers le chemin de montage NFS (`nfs_mount_path`, par défaut `/mnt/nfs`) chaque fois que `enable_nfs = true` — ce qui est le comportement par défaut sur `AnythingLLM_CloudRun` et `AnythingLLM_GKE`. Ainsi, la valeur effective `STORAGE_DIR` d'un déploiement est le chemin NFS, à moins que `enable_nfs` ne soit explicitement défini sur `false` ; cela évite que l'index vectoriel LanceDB d'AnythingLLM ne se retrouve sur un disque éphémère, où il serait sinon effacé silencieusement à chaque démarrage à froid, redémarrage de pod ou redéploiement.
- **`UID = 1000` / `GID = 1000`** — Identifiants d'utilisateur et de groupe du conteneur. La valeur par défaut `fsGroup = 1000` dans la configuration du StatefulSet GKE correspond à ces identifiants afin que le volume soit accessible en écriture lors de son attachement.
- **`GOOGLE_CLOUD_STORAGE_BUCKET_NAME`** — Défini automatiquement à partir du bucket provisionné `anythingllm-docs` afin qu'AnythingLLM puisse utiliser GCS comme backend de stockage de documents.

Ne surchargez pas `SERVER_PORT`, `UID` ou `GID` via `environment_variables` dans le module de plateforme — ils sont définis ici et fusionnés avant d'être transmis au socle. `STORAGE_DIR` est la seule exception : il EST surchargé, par le paramètre `module_env_vars` propre aux modules de plateforme, et non par `environment_variables`, chaque fois que `enable_nfs = true` (voir ci-dessus).

### Processus collector (téléchargements de fichiers) {#collector-process-file-uploads}

`anythingllm-entrypoint.sh` démarre le processus **collector** séparé d'AnythingLLM — qui gère les téléchargements de fichiers (PDF/HTML/docx via `POST /api/v1/document/upload`) — avec `( cd /app/collector && exec node index.js )`. Le collector résout son `hotdir` (où le serveur dépose un fichier téléchargé pour son analyse) par rapport à son propre répertoire de travail, il doit donc démarrer depuis `/app/collector`, ce qui correspond au paramètre `docker-entrypoint.sh` en amont. Le démarrer depuis `/app/server` (le CWD laissé par les étapes de migration Prisma précédentes) fait échouer chaque téléchargement de fichier `ENOENT: .../collector/hotdir/<file>` même si le service se déclare sain — les téléchargements de texte brut (`/document/raw-text`) passent directement par le serveur et ne sont pas affectés.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes de démarrage et de vivacité ciblent toutes deux `/api/ping` en utilisant HTTP. Contrairement aux applications PHP/Apache qui redirigent le trafic de santé HTTP, le serveur Node.js d'AnythingLLM répond directement aux sondes HTTP à ce chemin, de sorte qu'aucun repli TCP n'est nécessaire sur l'une ou l'autre plateforme.

- **GKE et Cloud Run** utilisent tous deux des sondes HTTP ciblant `/api/ping`.
- La **sonde de démarrage** (startup probe) utilise un délai initial de 60 secondes et jusqu'à 30 périodes d'échec (×10 secondes chacune = 5 minutes au total) pour s'adapter au chargement du modèle d'IA d'AnythingLLM et à la migration Prisma au premier démarrage.
- La **sonde de vivacité** (liveness probe) utilise un délai initial de 30 secondes et un seuil de 3 échecs, permettant un redémarrage rapide si l'application devient non réactive après le démarrage.

---

## 6. Stockage objet {#6-object-storage}

Un bucket de documents **Cloud Storage** dédié (avec le suffixe `anythingllm-docs`) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Le nom du bucket est injecté automatiquement en tant qu'`GOOGLE_CLOUD_STORAGE_BUCKET_NAME`. Combiné avec des PVC de StatefulSet ou un volume NFS Filestore, cela offre à AnythingLLM un stockage de documents durable qui survit aux redémarrages d'instances. Listez les buckets avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique d'AnythingLLM et orientée utilisateur (variables par groupe, sorties et exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[AnythingLLM_GKE](AnythingLLM_GKE.md)** et **[AnythingLLM_CloudRun](AnythingLLM_CloudRun.md)**.

## Guides associés {#related-guides}

- [AnythingLLM sur Google Cloud Run](AnythingLLM_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [AnythingLLM sur GKE Autopilot](AnythingLLM_GKE.md) — cette configuration déployée sur GKE.
