---
title: "ActualBudget Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module ActualBudget — paramètres de la couche application utilisés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/ActualBudget_Common.md @ 2ea88681 sha256:90b520286934 -->

# ActualBudget Common — Configuration d'application partagée {#actualbudget-common--shared-application-configuration}

`ActualBudget_Common` est la **couche application partagée** pour ActualBudget. Elle n'est pas déployée seule ; à la place, elle fournit la configuration spécifique à ActualBudget sur laquelle s'appuient à la fois [ActualBudget_GKE](ActualBudget_GKE.md) et [ActualBudget_CloudRun](ActualBudget_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas d'entrées d'UI de déploiement qui lui soient propres —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement ActualBudget, consultez les guides de plateforme ([ActualBudget_GKE](ActualBudget_GKE.md), [ActualBudget_CloudRun](ActualBudget_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par ActualBudget_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Encapsule légèrement l'image officielle `actualbudget/actual-server` avec un point d'entrée (entrypoint) qui définit le premier mot de passe du serveur ; le socle la builde/met en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Épinglage de version | ARG de build `ACTUALBUDGET_VERSION` spécifique à l'application ; `latest` épinglé à `26.12.0` | Tag d'image dans Artifact Registry |
| Moteur de base de données | **Aucun** — les données de budget résident dans des fichiers SQLite sous `/data` (`database_type = "NONE"`) | §Database dans les guides de plateforme |
| Bootstrap de base de données | **Aucun** — pas de job `db-init` ; le serveur initialise ses propres fichiers au premier démarrage | s. o. |
| Stockage objet | Déclare le compartiment (bucket) **Cloud Storage** `storage` qui prend en charge `/data` sur Cloud Run | Sortie `storage_buckets` |
| Paramètres principaux | Définit `ACTUAL_PORT = 5006`, `ACTUAL_SERVER_FILES = /data/server-files`, `ACTUAL_USER_FILES = /data/user-files` | Comportement de l'application dans les guides de plateforme |
| Mot de passe du serveur | Génère le premier mot de passe du serveur dans **Secret Manager** et le définit avant qu'un nouveau site ne soit accessible | Sortie `admin_password_secret` du déploiement de la plateforme |
| Clé API optionnelle | Lorsque `enable_api_key = true`, génère un jeton de 32 caractères dans **Secret Manager**, injecté en tant que `ACTUAL_TOKEN` | Sortie `secret_ids` / Secret Manager |
| Tests de santé | Fournit le comportement par défaut de la sonde de démarrage/vivacité sur `/health` | §Observability dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

ActualBudget possède un secret obligatoire : le **mot de passe du serveur** généré, stocké sous la forme `secret-<prefix>-<app>-admin-password` et injecté en tant que `RAD_ADMIN_PASSWORD`. Le point d'entrée (entrypoint) le lit uniquement tant que le serveur n'a pas de mot de passe (voir la [Section 4](#4-container-image-and-entrypoint)). Il n'y a pas de mot de passe de base de données, de clé de chiffrement ou de secret JWT, et le chiffrement de bout en bout par budget est configuré par l'utilisateur dans le client.

Le **seul secret optionnel** est un jeton API, régi par `enable_api_key` (valeur par défaut : `false`) :

- Lorsque `enable_api_key = true`, une valeur aléatoire de 32 caractères est générée et stockée dans Secret Manager sous `secret-<prefix>-<app>-api-key` (par exemple `secret-<prefix>-actualbudget-api-key`), puis injectée dans le conteneur en tant que variable d'environnement secrète `ACTUAL_TOKEN` via le mécanisme `module_secret_env_vars` du socle.
- Lorsque `enable_api_key = false` (par défaut), le jeton API n'est pas créé et `secret_ids` ne contient que le mot de passe du serveur.

Cette option existe pour les déploiements qui ont besoin d'une accréditation pré-provisionnée pour l'automatisation.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~actualbudget"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et d'identité de charge de travail (workload identity).

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

ActualBudget n'utilise **pas** de base de données externe. Chaque budget est un **fichier SQLite**, et l'état des comptes/métadonnées du serveur est également basé sur des fichiers — tout réside sous `/data`. Par conséquent :

- `database_type = "NONE"` — aucune instance Cloud SQL, base de données ou utilisateur n'est créé.
- Il n'y a **pas de job `db-init`** — le serveur crée ses fichiers au premier démarrage ; rien n'a besoin d'être amorcé à l'avance.
- Aucune extension PostgreSQL et aucun Redis ne sont impliqués (`enable_redis = false` dans la variante Cloud Run).

Puisque les bases de données sont des fichiers sur le volume persistant `/data`, la durabilité est une fonction du backend de stockage, et non d'un service de base de données géré (voir la section §6). Des `initialization_jobs` personnalisés sont acceptés pour le chargement de données ou les jobs de migration ; aucun n'est fourni par défaut.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

ActualBudget utilise un **Dockerfile d'encapsulation légère (thin-wrapper)** — il ajoute un petit point d'entrée (entrypoint) à l'image officielle :

```dockerfile
ARG ACTUALBUDGET_VERSION=26.12.0
FROM actualbudget/actual-server:${ACTUALBUDGET_VERSION}
# ... copies admin-first.sh and entrypoint.sh
ENTRYPOINT ["/usr/bin/tini", "-g", "--", "/usr/local/bin/cloud-entrypoint.sh"]
CMD ["node", "app.js"]
```

- **`image_source = "custom"`** — le socle builde l'image dans Artifact Registry via Cloud Build ; aucun code d'application n'est modifié.
- **ARG de build spécifique à l'application** — le Dockerfile lit `ACTUALBUDGET_VERSION`, et **non** le paramètre générique `APP_VERSION` que le socle injecte (et qui forcerait la valeur à `latest`). Lorsque `application_version = "latest"`, le build est épinglé à `26.12.0` ; sinon, la version demandée passe directement.
- **Point d'entrée (entrypoint)** — sur un serveur sans mot de passe, il lance Actual uniquement sur `127.0.0.1`, définit le mot de passe généré, l'arrête, puis lance Actual normalement. Un serveur qui a déjà un mot de passe est laissé tel quel. Si la vérification ne donne pas de réponse claire, le conteneur s'arrête et redémarre.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`ActualBudget_Common` établit l'environnement minimal dont le serveur a besoin pour démarrer au premier démarrage et écrire son état sur le volume persistant :

- **`ACTUAL_PORT = "5006"`** — le port HTTP du serveur, correspondant au port `container_port` du module.
- **`ACTUAL_SERVER_FILES = "/data/server-files"`** — les métadonnées du serveur et la base de données des comptes.
- **`ACTUAL_USER_FILES = "/data/user-files"`** — les fichiers de synchronisation par budget.
- **`RAD_ADMIN_PASSWORD`** — le mot de passe du serveur généré, provenant de Secret Manager ; utilisé uniquement tant que le serveur n'a pas de mot de passe.

Montage spécifique à la plateforme de `/data` :

- **Cloud Run** monte le compartiment Cloud Storage `storage` sur `/data` via GCS FUSE (`enable_gcs_storage_volume = true`).
- **GKE** avec `stateful_pvc_enabled = true` monte un PVC de type bloc sur le même chemin et définit `enable_gcs_storage_volume = false` pour éviter un double montage.

---

## 6. Stockage objet {#6-object-storage}

Un unique compartiment **Cloud Storage** est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail :

- **`name_suffix = "storage"`**, classe de stockage **STANDARD**, `public_access_prevention = "enforced"`, emplacement résolu sur la région de déploiement.
- Sur Cloud Run, il prend en charge `/data` via GCS FUSE, il contient donc les bases de données SQLite des budgets, les fichiers du serveur et les fichiers des utilisateurs — c'est l'unique copie de vos données de budget.

Affichez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~actualbudget"
```

**Remarque sur le type de stockage.** SQLite préfère le **stockage par blocs** avec des E/S aléatoires à faible latence. Le montage GCS FUSE convient pour un usage à utilisateur unique / léger sur Cloud Run, mais SQLite ne tolère pas GCS FUSE en cas d'écritures concurrentes intensives — pour un stockage de production durable, préférez le PVC de type bloc de la variante GKE (`stateful_pvc_enabled = true`).

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les valeurs par défaut des sondes de `ActualBudget_Common` émettent une requête **HTTP GET `/health`**, **sans
authentification** — les sondes n'ont donc pas besoin de connexion. (Les
modules d'encapsulation `ActualBudget_CloudRun` et `ActualBudget_GKE` remplacent cette valeur par défaut
par `/`, à laquelle le serveur Node répond également par `200` dès qu'il est à l'écoute — le chemin
de sonde effectif déployé est donc `/` ; cette section décrit le comportement par défaut
propre à Common avant ce remplacement.)

- **Sonde de démarrage (startup)** — `initial_delay = 15s`, `timeout = 5s`, `period = 10s`, `failure_threshold = 55`.
- **Sonde de vivacité (liveness)** — `initial_delay = 30s`, `timeout = 5s`, `period = 30s`, `failure_threshold = 3`.

---

Pour la configuration spécifique à ActualBudget orientée utilisateur (variables par groupe, sorties, et comment explorer chaque service depuis la console et la CLI), consultez les guides de plateforme :
**[ActualBudget_GKE](ActualBudget_GKE.md)** et **[ActualBudget_CloudRun](ActualBudget_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [ActualBudget sur Google Cloud Run](ActualBudget_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [ActualBudget sur GKE Autopilot](ActualBudget_GKE.md) — cette configuration déployée sur GKE.
