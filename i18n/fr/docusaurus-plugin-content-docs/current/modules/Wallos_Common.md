---
title: "Wallos Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Wallos — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Wallos_Common.md @ 2ea88681 sha256:41923c9d9f09 -->

# Wallos Common — Configuration d'application partagée {#wallos-common--shared-application-configuration}

`Wallos_Common` est la **couche application partagée** pour Wallos. Elle n'est
pas déployée de manière isolée ; elle fournit plutôt la configuration spécifique
à Wallos sur laquelle s'appuient à la fois [Wallos_GKE](Wallos_GKE.md) et
[Wallos_CloudRun](Wallos_CloudRun.md), afin que les deux variantes de plateforme
se comportent de manière identique là où cela compte. Les utilisateurs finaux ne
configurent jamais directement cette couche — elle ne possède aucune entrée
d'interface de déploiement propre — mais comprendre ce qu'elle fournit permet
d'expliquer les valeurs par défaut observées dans la documentation de la
plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Wallos, consultez
les guides de plateforme ([Wallos_GKE](Wallos_GKE.md),
[Wallos_CloudRun](Wallos_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md),
[App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Wallos_Common | Où cela apparaît |
|---|---|---|
| Secrets | Un : `ADMIN_PASSWORD`, le premier mot de passe généré de l'utilisateur `admin`. Aucune clé de chiffrement ni aucun secret de signature | Sorties `secret_ids`, `secret_values` et `admin_password_secret_id` |
| Image de conteneur | Récupère `bellamy/wallos` **directement** — une véritable image tierce préconstruite, sans Dockerfile ni étape Cloud Build | Sortie `container_image` du déploiement de plateforme |
| Moteur de base de données | Fixe `database_type = "NONE"` — Wallos utilise un fichier **SQLite intégré** ; confirmation qu'aucun support MySQL/Postgres n'existe nulle part dans l'application | §Persistance dans les guides de plateforme |
| Amorçage de la base de données | **Aucun.** Aucun job `db-init` n'est injecté ; `initialization_jobs` est vide sauf si l'opérateur fournit des jobs personnalisés | Sortie `initialization_jobs` |
| Stockage objet | Déclare **deux** buckets Cloud Storage : `db` (le fichier SQLite) et `uploads` (les logos de fournisseurs importés par les utilisateurs) | Sortie `storage_buckets` |
| Paramètres principaux | Éingle le conteneur sur le port 80 ; aucune variable d'environnement de chemin relogeable n'existe pour l'un ou l'autre répertoire persistant | Comportement de l'application dans les guides de plateforme |
| Tâches d'arrière-plan | Un **vrai démon cron toujours en cours d'exécution** à l'intérieur du conteneur (8 tâches planifiées intégrées) | §Contraintes de mise à l'échelle dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage/de vivacité par défaut ciblant `/` (aucun endpoint `/health` dédié n'est documenté pour cette image) | §Observabilité dans les guides de plateforme |

---

## 2. Secrets — le premier mot de passe administrateur {#2-secrets--the-first-administrator-password}

Wallos conserve sa table d'utilisateurs, ses abonnements et ses paramètres dans sa propre base de données SQLite intégrée. Sur une nouvelle instance de Wallos, le premier compte devient l'administrateur.

`Wallos_Common` génère un mot de passe, le conserve dans Secret Manager (sortie
`admin_password_secret_id`) et le transmet au conteneur en tant que `ADMIN_PASSWORD`
(`secret_ids` et `secret_values` ; les deux variantes les acheminent en
tant que `module_secret_env_vars = secret_ids` et `module_explicit_secret_values =
secret_values`). `scripts/start.sh` s'exécute à chaque démarrage du
conteneur : si Wallos ne possède pas encore d'utilisateur, il crée l'utilisateur
`admin` sur une adresse accessible uniquement par le conteneur, avant que le site
ne soit public. Un utilisateur existant n'est jamais modifié. En cas de doute, le
conteneur s'arrête avec une erreur. Il n'y a pas de clé de chiffrement ni de
secret JWT à préserver entre les rédéploiements — l'état durable réside dans
les deux répertoires SQLite/logos sur leurs volumes respectifs (voir §5).

---

## 3. Image de conteneur {#3-container-image}

Wallos est déployé sous la forme d'une image véritablement **préconstruite** — pas de Dockerfile, pas d'étape Cloud Build :

- **`image_source = "prebuilt"`**, `container_image = "bellamy/wallos"`.
- `bellamy/wallos` est une image tierce réelle, étiquetée "latest" et maintenue par des tiers — il n'y a aucune image officielle publiée par le projet Wallos lui-même.
- **`enable_image_mirroring`** (par défaut `true`) copie l'image dans Artifact Registry pour éviter les limites de taux de Docker Hub ; ceci est orthogonal au
- **Script de démarrage.** La commande du conteneur est `scripts/start.sh` : elle crée le premier administrateur (§2), puis exécute le propre démarrage de l'image amont.
- **Pas de point d'entrée personnalisé.** Le propre démarrage de l'image amont lance Wallos directement ; il n'y a aucun script wrapper pour remapper les variables.

---

## 4. Initialisation de la base de données — aucune {#4-database-initialization--none}

Wallos gère son propre stockage et ne nécessite **aucune initialisation de base de données**. Aucun job `db-init` n'est injecté, et `database_type` est fixé à `NONE`. L'entrée `initialization_jobs` n'est prise en compte que si l'opérateur fournit des jobs personnalisés — sinon elle reste vide.

Au premier démarrage, Wallos crée sa base de données SQLite à l'emplacement
`/var/www/html/db/wallos.db` si le fichier n'existe pas encore, et `start.sh` crée
l'utilisateur `admin`.

---

## 5. Stockage objet et persistance {#5-object-storage-and-persistence}

**Deux** buckets Cloud Storage sont déclarés ici et provisionnés par le socle, qui accorde également l'accès au compte de service de la charge de travail :

- **`db`** — monté sur `/var/www/html/db`, contenant le fichier de base de données SQLite (`wallos.db`).
- **`uploads`** — monté sur `/var/www/html/images/uploads/logos`, contenant les logos de fournisseurs personnalisés importés par les utilisateurs.

Ces deux chemins ne partagent aucun ancêtre commun autre que `/var/www/html` lui-même (la racine de l'application PHP), de sorte qu'ils ne peuvent pas être consolidés en un seul point de montage sans masquer le code de l'application elle-même — chacun obtient son propre bucket.

- **Cloud Run** monte uniquement le bucket `uploads` en tant que volume **GCS FUSE** (`enable_gcs_uploads_volume = true`) — écritures de fichiers entiers simples sans exigence de verrouillage. Le répertoire de la base de données est servi depuis **NFS** à la place (`enable_nfs = true`, `nfs_mount_path = "/var/www/html/db"`, avec `enable_gcs_db_volume = false`) : GCS FUSE ne peut pas fournir les verrous consultatifs POSIX dont SQLite a besoin, et chaque chargement de page échoue avec `SQLite3::query(): Unable to execute statement: database is locked` lorsque la base de données est placée sur un volume GCS.
- **GKE** monte le bucket `db` sous forme de GCS FUSE **sauf** si un bloc PVC de StatefulSet est utilisé sur le même chemin (`stateful_pvc_enabled = true`, la valeur par défaut recommandée), auquel cas Common définit `enable_gcs_db_volume = false` pour éviter un conflit de double montage. Le bucket `uploads` utilise **toujours** GCS FUSE sur GKE quoi qu'il arrive — un PVC de StatefulSet ne prend en charge qu'un seul `mount_path`, et il est attribué au répertoire de la base de données pour garantir l'exactitude du verrouillage en écriture.

Les emplacements des deux buckets sont laissés vides afin que le socle les résolve vers la région de déploiement découverte automatiquement (`coalesce(bucket.location, region)`), ce qui évite de remplacer de force les buckets à emplacement immuable lors d'un nouvel apply inter-régions.

Listez-les avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~wallos"
```

**À vérifier lors du premier déploiement :** si `bellamy/wallos` initialise des ressources par défaut à l'intérieur de `/var/www/html/db` ou `/var/www/html/images/uploads/logos`, le montage d'un nouveau bucket vide sur ce chemin exact les masquera au premier démarrage (la classe d'échec générale de "masquage de volume" documentée ailleurs dans ce catalogue). Cela n'a pas été confirmé de manière certaine lors des recherches.

---

## 6. Paramètres d'application principaux et contraintes de mise à l'échelle {#6-core-application-settings-and-scaling-constraints}

`Wallos_Common` établit l'environnement de base afin que l'application démarre
correctement au premier lancement — mais contrairement à la plupart des modules
de ce catalogue, plusieurs valeurs par défaut ici sont des **contraintes
porteuses de charge, et pas seulement des ajustements de coûts** :

- **Port de conteneur 80** — Écouteur HTTP/1.1 par défaut de Wallos (correspond à `container_port`).
- **Première connexion** — `admin`, avec le mot de passe provenant de la sortie `admin_password_secret`.
- **`min_instance_count = max_instance_count = 1`, toujours.** Wallos exécute un véritable démon cron permanent (8 tâches planifiées intégrées — actualisation des taux de change, notifications de renouvellement, scrutation de vérification des e-mails toutes les 2 minutes, et autres) qui ne s'exécute que lorsqu'une instance/un pod est réellement en cours d'exécution (min=1), et sa base de données SQLite ne prend pas en charge l'écrivain multiple (max=1). La mise à l'échelle à zéro ou au-delà d'un réplica casse l'application silencieusement, sans erreur.
- **Cloud Run nécessite en outre `cpu_always_allocated = true`** pour que les tâches d'arrière-plan intégrées au processus du démon cron obtiennent réellement des cycles CPU entre les requêtes — sous une facturation basée sur les requêtes, elles seraient bridées à une valeur proche de zéro.

Des variables supplémentaires sans caractère secret fournies via `environment_variables` sont fusionnées par-dessus ces valeurs par défaut.

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut ciblent **`/`** — la page de connexion non authentifiée de Wallos. `bellamy/wallos` ne documente aucun endpoint de contrôle de santé dédié, il s'agit donc d'un signal de disponibilité brut plutôt que d'un signal conçu sur mesure : la sonde de démarrage utilise un délai initial de 15 secondes avec une fenêtre de 10 essais, et la sonde de vivacité utilise un délai de 30 secondes.

---

Pour la configuration spécifique à Wallos et destinée aux utilisateurs (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Wallos_GKE](Wallos_GKE.md)** et **[Wallos_CloudRun](Wallos_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Wallos sur Google Cloud Run](Wallos_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Wallos sur GKE Autopilot](Wallos_GKE.md) — cette configuration déployée sur GKE.
