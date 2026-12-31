---
title: "Forgejo Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Forgejo — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Forgejo_Common.md @ 2ea88681 sha256:732ce8fdc71b -->

# Forgejo Common — Configuration partagée de l'application {#forgejo-common--shared-application-configuration}

`Forgejo_Common` est la **couche application partagée** pour Forgejo. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Forgejo sur laquelle s'appuient à la fois [Forgejo_GKE](Forgejo_GKE.md) et [Forgejo_CloudRun](Forgejo_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement — mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Forgejo, consultez les guides de plateforme ([Forgejo_GKE](Forgejo_GKE.md), [Forgejo_CloudRun](Forgejo_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Forgejo_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `SECRET_KEY` (64 caractères) et `INTERNAL_TOKEN` (64 caractères) et les stocke dans **Secret Manager** | Injectés automatiquement ; récupérés via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe l'image officielle `codeberg.org/forgejo/forgejo` avec un point d'entrée personnalisé pour la plateforme ; build via Cloud Build | Sortie `container_image` / `container_build_config` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job du premier déploiement (`db-init`) qui crée le rôle et la base de données et accorde les privilèges sur le schéma | Sortie `initialization_jobs` |
| Stockage objets | Déclare **aucun** compartiment GCS géré par l'application (la sortie `storage_buckets` est toujours `[]`) — Forgejo persiste tout sur NFS/Postgres | Sortie `storage_buckets` |
| Paramètres de base | Définit l'environnement de base de Forgejo/Gitea : type de base de données, domaine/URL/port du serveur, verrou d'installation, auto-inscription, chemin des données NFS | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la sonde de démarrage/de vivacité par défaut ciblant `/api/healthz` | § Observabilité dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Deux secrets sont générés automatiquement (`secrets.tf`, via `random_password`) et stockés dans Secret Manager — ils ne sont jamais définis en texte clair et ne doivent jamais être modifiés après le premier déploiement :

- **`SECRET_KEY`** — une chaîne aléatoire de 64 caractères (`random_password`, `special = false`). Forgejo l'utilise pour chiffrer les données sensibles stockées telles que les secrets 2FA et les tokens OAuth (`GITEA__security__SECRET_KEY`). La faire pivoter après le premier démarrage rend illisibles les données précédemment chiffrées.
- **`INTERNAL_TOKEN`** — une chaîne aléatoire de 64 caractères. Authentifie les appels d'API internes de Forgejo entre ses processus `web`/`ssh` (`GITEA__security__INTERNAL_TOKEN`). La faire pivoter interrompt la poignée de main (handshake) de l'API interne de Forgejo jusqu'à ce que chaque processus prenne en compte la nouvelle valeur.

Les noms des secrets suivent `secret-<resource-prefix>-forgejo-secret-key` et `secret-<resource-prefix>-forgejo-internal-token`. Un délai de `time_sleep` de 30 secondes (`wait_for_secrets`) donne à Secret Manager le temps d'atteindre la cohérence lecture-après-écriture avant que les sorties `secret_ids`/`secret_values` ne soient consommées en aval.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~secret-key OR name~internal-token"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`) et est converti en alias vers `GITEA__database__PASSWD` (Cloud Run) via `db_password_env_var_name` dans le fichier `main.tf` de chaque variante — sur GKE, cette variable est laissée vide et le mot de passe parvient à Forgejo par le biais du volume CSI monté `GITEA__database__PASSWD__FILE` (voir la [section 4](#4-container-image-and-entrypoint) et [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity).

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Forgejo nécessite **PostgreSQL 15** ; le moteur est fixé via `database_type =
"POSTGRES_15"` et le script `db-init.sh` est entièrement écrit pour `psql` — MySQL ou `NONE` ne sont pas pris en charge même si le menu déroulant `database_type` de la plateforme les répertorie comme options. Lors du premier déploiement, un job ponctuel (`db-init`, `postgres:15-alpine`, `execute_on_apply = true`, `max_retries = 3`) de manière idempotente :

1. Installe `curl` si besoin (nécessaire sur l'image basée sur Alpine sur GKE ; déjà présent dans l'image de job basée sur Debian d'App_CloudRun),
2. Force `DB_HOST=127.0.0.1` lorsque `DB_SSL=false` et `DB_HOST` ne sont pas déjà un chemin de socket, pour s'assurer que le trafic passe par le sidecar Cloud SQL Auth Proxy plutôt que par une IP privée directe,
3. Attend que PostgreSQL accepte les connexions (`SELECT 1` contre la base de données superutilisateur `postgres`, en utilisant le secret injecté `ROOT_PASSWORD`),
4. Crée le rôle de l'application (`CREATE ROLE ... LOGIN PASSWORD`) s'il n'existe pas, ou redéfinit son mot de passe s'il existe, et lui accorde `CREATEDB` ainsi que l'appartenance à `postgres`,
5. Crée la base de données de l'application possédée par ce rôle si elle n'existe pas, ou réattribue sa propriété si elle existe déjà,
6. Accorde tous les privilèges sur la base de données et le schéma `public` (PG15+ nécessite une attribution explicite de schéma même pour les propres objets du propriétaire),
7. Signale au sidecar Cloud SQL Auth Proxy de s'arrêter proprement (`POST /quitquitquit` sur `localhost:9091`, interrogé pendant 60 secondes maximum).

Aucune extension Postgres n'est installée par ce script — Forgejo crée et migre son propre schéma au premier démarrage du conteneur (voir la [section 4](#4-container-image-and-entrypoint)), de sorte que rien d'autre qu'une base de données vide et possédée n'est requis. Le job peut être relancé en toute sécurité.

Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

L'image personnalisée (`scripts/Dockerfile`) enrobe `codeberg.org/forgejo/forgejo:${FORGEJO_VERSION}` — un ARG de build spécifique à l'application, et non le générique `APP_VERSION` que le socle injecte dans `build_args` (ce qui l'emporterait sinon lors de la fusion pour se résoudre en `forgejo:latest`) ; le module Common associe `application_version = "latest"` à la version exacte `11.0.16`. L'image s'exécute en tant que `root` (ce qui correspond à l'entrypoint standard de Forgejo, qui abandonne lui-même les privilèges au profit de l'utilisateur `git` sous `s6`) et ajoute `/platform-entrypoint.sh` (`scripts/entrypoint.sh`) en tant qu'`ENTRYPOINT` du conteneur, en redéclarant l'`CMD ["/usr/bin/s6-svscan", "/etc/s6"]` standard que le remplacement de `ENTRYPOINT` réinitialiserait sinon.

Les responsabilités de l'entrypoint de la plateforme, exécuté avant de passer la main à l'entrypoint propre de Forgejo :

- **Compose `GITEA__database__*` à partir des variables d'environnement discrètes `DB_*` du socle au moment de l'exécution**, plutôt qu'au moment du plan Terraform. Les références de type Kubernetes `$(VAR)` ne sont pas utilisées car Cloud Run ne les interpole pas (il passerait une chaîne littérale `"$(DB_HOST)"`, provoquant un échec de résolution DNS) — composer à l'exécution permet à un seul entrypoint de fonctionner sans modification sur les deux plateformes.
- **Sélectionne le mode SSL de Postgres par saut de connexion**, en bifurquant selon la forme de `DB_HOST` :
  - Débutant par `/` (répertoire de socket Unix Cloud SQL Auth Proxy) → `HOST` = le répertoire de socket, `SSL_MODE=disable`.
  - `127.0.0.1` ou `localhost` (bouclage du sidecar Cloud SQL Auth Proxy, GKE) → `HOST` = `host:port`, `SSL_MODE=disable`.
  - Tout le reste (TCP IP privée directe, valeur par défaut de Cloud Run) → `HOST` = `host:port`, `SSL_MODE=require` (Cloud SQL rejette le TCP TCP IP privée non chiffré).
- **Mappe `DB_NAME` / `DB_USER`** directement vers `GITEA__database__NAME` / `GITEA__database__USER` lorsqu'ils sont définis.
- **Enregistre le câblage résolu** (`Forgejo DB wired: host=... sslmode=... name=...
  user=...`) pour le dépannage.
- **Résout à nouveau `s6-svscan` via `PATH`** si la commande passée n'est pas directement exécutable, puisque son chemin varie selon les images de base (`/usr/bin` vs `/bin`), puis lance via un `exec` l'`/usr/bin/entrypoint "$@"` standard en tant que PID 1 — ce qui applique l'environnement complet `GITEA__*` à `app.ini` et lance le serveur Forgejo et `sshd` sous `s6`.

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

`Forgejo_Common` établit l'environnement de base de Forgejo/Gitea afin que l'application démarre correctement au premier lancement :

- **Type de base de données** — `GITEA__database__DB_TYPE = "postgres"` (fixe).
- **Serveur** — `GITEA__server__DOMAIN = var.public_domain` (valeur par défaut `"localhost"`), `GITEA__server__ROOT_URL = var.public_url` (dérivé en tant que `http://<public_domain>/` lorsque `public_url` est laissé vide), `GITEA__server__HTTP_PORT = var.container_port` (valeur par défaut `3000`), `GITEA__server__PROTOCOL = "http"`.
- **Sécurité** — `GITEA__security__INSTALL_LOCK = "true"`, qui ignore l'installateur Web du premier lancement de Forgejo puisque la base de données et la configuration sont déjà fournies via des variables d'environnement.
- **Service** — `scripts/first-admin.sh` crée le premier administrateur sur un site sans aucun compte et définit `DISABLE_REGISTRATION` à partir de l'entrée `registration`.
- **Chemin des données** — `GITEA__server__APP_DATA_PATH = var.nfs_mount_path` — pointe le stockage des dépôts, de Git LFS et des pièces jointes de Forgejo vers le volume NFS monté (la valeur par défaut interne de ce module est `/data` ; les deux variantes de plateforme la remplacent par `/mnt/nfs`).

Ajustements spécifiques à la plateforme gérés ici :

- **Cloud Run (`use_file_secrets = false`, la valeur par défaut)** — `SECRET_KEY` et `INTERNAL_TOKEN` sont exposés sous les noms `GITEA__security__` directement dans `secret_ids`, de sorte que le socle les injecte en tant que variables d'environnement `GITEA__` sans indirection (il n'y a pas de restriction CRD SecretSync à contourner sur Cloud Run).
- **GKE (`use_file_secrets = true`)** — la validation `targetKey` du CRD SecretSync de GKE interdit les underscores consécutifs, de sorte que les noms `GITEA__` ne peuvent pas être des clés de secret synchronisées. À la place, `Forgejo_Common` matérialise les secrets sous les **simples** clés `SECRET_KEY` / `INTERNAL_TOKEN` (plus le mot de passe de la base de données), et définit trois variables d'environnement supplémentaires qui utilisent la convention propre à Forgejo `GITEA__section__KEY__FILE` pour pointer vers les fichiers montés par le CSI : `GITEA__database__PASSWD__FILE`, `GITEA__security__SECRET_KEY__FILE`, `GITEA__security__INTERNAL_TOKEN__FILE` (le tout sous `var.secrets_mount_path`, valeur par défaut `/mnt/secrets-store`). Ces *noms* de variables d'environnement contiennent `__` mais sont de simples variables d'environnement, et non des clés de secret synchronisées, de sorte que la restriction du CRD ne s'applique pas à elles.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut (déclarées ici, dans `variables.tf`) ciblent `/api/healthz` — l'endpoint de santé non authentifié de Forgejo, qui ne répond correctement une fois que le serveur a terminé ses migrations de schéma du premier démarrage :

- **`startup_probe`** — HTTP `/api/healthz`, `initial_delay_seconds=30`, `timeout_seconds=5`, `period_seconds=10`, `failure_threshold=30`.
- **`liveness_probe`** — HTTP `/api/healthz`, `initial_delay_seconds=15`, `timeout_seconds=5`, `period_seconds=30`, `failure_threshold=3`.

Les deux variantes de plateforme remplacent ces valeurs par défaut de Common dans leur propre `variables.tf` :

- **Cloud Run** élargit la fenêtre de démarrage à `period_seconds=20`, `failure_threshold=10` (environ 200 secondes de tolérance après le délai initial).
- **GKE** démarre immédiatement la sonde de démarrage (`initial_delay_seconds=0`, `timeout_seconds=10`, `period_seconds=30`, `failure_threshold=10`) et retarde davantage la sonde de vivacité (`initial_delay_seconds=60`).

Consultez les guides de plateforme respectifs pour connaître les chiffres exacts livrés par chaque variante.

---

## 7. Stockage objets {#7-object-storage}

`Forgejo_Common` renvoie toujours une sortie `storage_buckets` **vide** — Forgejo n'utilise pas Cloud Storage pour quoi que ce soit ; toutes les données applicatives durables résident sur le répertoire de données monté en NFS (dépôts, objets Git LFS, pièces jointes) et dans Cloud SQL (métadonnées). Les deux variantes de plateforme provisionnent toujours un compartiment générique inutilisé suffixé par `data` via la valeur par défaut `storage_buckets`/`create_cloud_storage` du socle — ce compartiment existe indépendamment de ce module et peut être désactivé avec `create_cloud_storage =
false` s'il n'est pas nécessaire. Listez les compartiments avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~data"
```

---

Pour la configuration spécifique à Forgejo destinée à l'utilisateur (variables par groupe, sorties et méthodes pour explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Forgejo_GKE](Forgejo_GKE.md)** et **[Forgejo_CloudRun](Forgejo_CloudRun.md)**.

## Guides associés {#related-guides}

- [Forgejo sur Google Cloud Run](Forgejo_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Forgejo sur GKE Autopilot](Forgejo_GKE.md) — cette configuration déployée sur GKE.
