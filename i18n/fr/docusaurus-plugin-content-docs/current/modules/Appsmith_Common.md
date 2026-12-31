---
title: "Appsmith Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Appsmith — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Appsmith_Common.md @ 2ea88681 sha256:004005c73f68 -->

# Appsmith Common — Configuration d'application partagée {#appsmith-common--shared-application-configuration}

`Appsmith_Common` est la **couche application partagée** pour Appsmith. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à Appsmith sur laquelle s'appuie [Appsmith_GKE](Appsmith_GKE.md). Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface utilisateur de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans le guide de la plateforme. Appsmith est proposé exclusivement sur **GKE** dans ce dépôt : Appsmith CE est un conteneur tout-en-un avec état (MongoDB + Redis intégrés) qui nécessite un volume persistant et un unique rédacteur stable, ce qui ne correspond pas au modèle sans état et à mise à l'échelle à zéro de Cloud Run — il n'y a pas de module `Appsmith_CloudRun` à référencer.

Pour l'infrastructure qui provisionne et exécute réellement Appsmith, consultez le guide de la plateforme ([Appsmith_GKE](Appsmith_GKE.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Appsmith_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `APPSMITH_ENCRYPTION_PASSWORD` (32 caractères), `APPSMITH_ENCRYPTION_SALT` (32 caractères) et `APPSMITH_SUPERVISOR_PASSWORD` (24 caractères) et les stocke dans **Secret Manager** | Injectés automatiquement ; récupérables via Secret Manager (voir ci-dessous) |
| Premier administrateur | Génère le mot de passe du premier administrateur (`admin_email`), le stocke dans **Secret Manager** et crée le compte avant qu'un nouveau site ne soit ouvert | Sortie `admin_password_secret` |
| Image de conteneur | Build personnalisé léger `FROM appsmith/appsmith-ce`, l'image "lourde" officielle (`image_source = "custom"`), ajoutant un point d'entrée ; compilé via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **`database_type = "NONE"`** — Appsmith CE exécute son propre MongoDB intégré en interne ; aucune instance Cloud SQL n'est provisionnée ou câblée | §Database dans le guide de la plateforme |
| Bootstrap de la base de données | Aucun — aucun job `db-init` n'est injecté ; l'image lourde s'initialise elle-même sur son MongoDB et son Redis intégrés au premier démarrage | Sortie `initialization_jobs` (vide sauf si l'appelant fournit des jobs) |
| Stockage objet | Ne déclare **aucun** bucket Cloud Storage — `storage_buckets` renvoie toujours `[]` | Sortie `storage_buckets` |
| État persistant | Définit `enable_nfs`, `nfs_mount_path = "/appsmith-stacks"` pour le NFS de type Cloud Run ; GKE préfère à la place un PVC StatefulSet sur le même chemin (voir `Appsmith_GKE`) | Comportement de l'application dans le guide de la plateforme |
| Paramètres principaux | Définit l'environnement Appsmith de base : télémétrie désactivée, pas de redéfinition d'URL Mongo/Redis externe | Comportement de l'application dans le guide de la plateforme |
| Contrôles de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `/api/v1/health` sur le port 80 | §Observability dans le guide de la plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Quatre secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais définis en texte clair. Les trois premiers ne doivent jamais être modifiés après le premier déploiement :

- **`APPSMITH_ENCRYPTION_PASSWORD`** — une chaîne alphanumérique aléatoire de 32 caractères (`random_password`, `special = false`). Utilisé conjointement avec le sel ci-dessous pour sécuriser le chiffrement AES-256 des identifiants de source de données et des clés SSH Git au repos. Le faire pivoter indépendamment d'une réinitialisation complète des données rend les données précédemment chiffrées définitivement illisibles.
- **`APPSMITH_ENCRYPTION_SALT`** — une chaîne alphanumérique aléatoire de 32 caractères. Appairé avec `APPSMITH_ENCRYPTION_PASSWORD` pour le même chiffrement au repos ; la même mise en garde concernant la rotation s'applique.
- **`APPSMITH_SUPERVISOR_PASSWORD`** — une chaîne alphanumérique aléatoire de 24 caractères. Protège le panneau de contrôle de processus interne `/supervisor` du conteneur.
- **`RAD_ADMIN_PASSWORD`** — le mot de passe du premier administrateur (`admin_email`). Il est lu uniquement tant que le site n'a pas d'administrateur ; un mot de passe modifié ultérieurement dans Appsmith n'est pas réécrit.

Une ressource `time_sleep` attend 30 secondes après la création des versions de secret avant d'autoriser le service ou les pods à les lire, ce qui laisse le temps à la réplication de Secret Manager de se terminer.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~appsmith"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Il n'y a pas de secret de mot de passe de base de données séparé — Appsmith CE n'a pas de base de données externe (voir ci-dessous). Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

**Aucun (`database_type = "NONE"`).** L'image "lourde" officielle d'Appsmith CE intègre son propre MongoDB et son propre Redis à l'intérieur du conteneur ; il n'y a pas d'instance Cloud SQL, pas de `enable_cloudsql_volume` (`false` fixe dans ce module), et pas de job `db-init`/migration. Les variables `db_name` et `db_user` existent uniquement pour la compatibilité des wrappers avec le reste du système de modules et ne sont pas utilisées par Appsmith. `initialization_jobs` prend par défaut la valeur `[]` dans `Appsmith_Common` — seuls les jobs explicitement fournis par le module d'application appelant sont pris en compte, et le calcul local du module n'en injecte pas un.

Tout l'état de l'application — les fichiers de données Mongo intégrés, le dump Redis, les assets téléchargés, les données de plugins et la configuration d'application connectée à Git — réside à la place sous `/appsmith-stacks`, pris en charge par un stockage persistant plutôt que par une base de données gérée (Filestore NFS sur un câblage de type Cloud Run ; un PVC StatefulSet sur GKE — voir [Appsmith_GKE](Appsmith_GKE.md)).

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

`Appsmith_Common` définit :

```hcl
container_image = "appsmith/appsmith-ce"
image_source     = "custom"
```

Cloud Build crée une image légère `FROM appsmith/appsmith-ce:<version>` avec `scripts/Dockerfile` ; la version provient de `application_version` via l'ARG de build `APPSMITH_VERSION` spécifique à l'application. L'image "lourde" officielle de l'Community Edition intègre un MongoDB intégré, Redis, le backend Java et le client React derrière un proxy inverse Caddy interne, le tout servi sur le **port 80** (`container_port = 80`).

L'image ajoute un script, `scripts/entrypoint.sh`. Il fait répondre à Caddy `/api/*` avec `503` jusqu'à ce que le serveur confirme qu'il y a un administrateur. Sur un nouveau site, il crée d'abord `admin_email` avec le mot de passe généré. Il cède ensuite la place au point d'entrée amont.

Avec `container_image_source = "prebuilt"` dans le déploiement de la plateforme, l'image officielle s'exécute sans modification et il n'y a pas d'administrateur automatique. `enable_image_mirroring` (par défaut `true`, transmis par l'appelant) copie ensuite l'image dans Artifact Registry, évitant ainsi les limites de taux de Docker Hub.

Appsmith ne reçoit jamais de détails de connexion à une base de données externe, il n'y a donc pas d'étape de traduction de `DB_*` vers les variables d'environnement natives du type de celles fournies par les autres modules Common.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Appsmith_Common` établit l'environnement Appsmith de base afin que l'application démarre correctement au premier lancement :

- **Télémétrie** — `APPSMITH_DISABLE_TELEMETRY = "true"` par défaut (désactivée ; aucune donnée d'utilisation anonyme n'est envoyée au cloud d'Appsmith).
- **Pas de redéfinition de banque de données externe** — le module ne définit **pas** délibérément `APPSMITH_DB_URL` ou `APPSMITH_REDIS_URL`. Les clients Mongo/Redis internes de l'image lourde utilisent par défaut `localhost` ; définir l'un ou l'autre pointerait Appsmith vers une banque de données externe inexistante et empêcherait le démarrage.
- **Extensions Postgres** — `enable_postgres_extensions = false`, `postgres_extensions = []` (fixe ; non applicable, pas de backend Postgres).
- Les éléments `environment_variables` fournis par l'appelant sont fusionnés en dernier et ont priorité sur la valeur par défaut `APPSMITH_DISABLE_TELEMETRY`.

Ajustements de persistance spécifiques à la plateforme traités ici :

- **Le câblage de type Cloud Run** expose `enable_nfs` (transmis par l'appelant) et `nfs_mount_path = "/appsmith-stacks"` pour un volume adossé à Filestore.
- **GKE** ([Appsmith_GKE](Appsmith_GKE.md)) préfère à la place un PersistentVolumeClaim StatefulSet monté sur le même chemin, dans la mesure où un unique MongoDB intégré gère son propre verrouillage de fichiers et est mieux desservi par un volume de blocs par pod que par un NFS partagé.

Étant donné qu'une seule instance MongoDB intégrée possède le répertoire de données, le module d'application appelant doit limiter la charge de travail à un seul rédacteur (`min_instance_count = max_instance_count = 1`) afin d'éviter toute corruption due à des écritures concurrentes.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `GET /api/v1/health` sur le port 80 — l'endpoint pour lequel l'image lourde renvoie un code HTTP 200 une fois que le MongoDB intégré, Redis et le backend Java ont tous terminé leur initialisation et que le site dispose d'un administrateur.

- **Sonde de démarrage (startup probe)** — HTTP `/api/v1/health`, `initial_delay_seconds = 120`, `period_seconds = 15`, `failure_threshold = 40` (une fenêtre d'environ dix minutes), s'adaptant au premier démarrage lent de la pile groupée Mongo+Redis+Java.
- **Sonde de vivacité (liveness)** — le même chemin avec des seuils d'état stable plus stricts : `initial_delay_seconds = 60`, `period_seconds = 30`, `failure_threshold = 3`.

---

## 7. Stockage objet {#7-object-storage}

Aucun. La sortie `storage_buckets` est codée en dur pour renvoyer une liste vide — Appsmith CE conserve tout son état (Mongo intégré, Redis, fichiers téléchargés, données d'application connectées à Git) sur le volume NFS/PVC `/appsmith-stacks` plutôt que dans Cloud Storage, de sorte qu'aucun bucket GCS n'est déclaré par cette couche.

---

Pour la configuration spécifique à Appsmith destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration du service depuis la console et la CLI), consultez le guide de la plateforme : **[Appsmith_GKE](Appsmith_GKE.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Appsmith sur GKE Autopilot](Appsmith_GKE.md) — cette configuration déployée sur GKE.
