---
title: "Kavita Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Kavita — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Kavita_Common.md @ 2ea88681 sha256:77e49a54de29 -->

# Kavita Common — Configuration partagée de l'application {#kavita-common--shared-application-configuration}

`Kavita_Common` est la **couche application partagée** pour Kavita. Elle n'est
pas déployée seule ; elle fournit plutôt la configuration spécifique à Kavita sur laquelle
s'appuient à la fois [Kavita_GKE](Kavita_GKE.md) et
[Kavita_CloudRun](Kavita_CloudRun.md), afin que les deux variantes de la plateforme
se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais
cette couche directement — elle ne possède aucune entrée d'UI de déploiement propre — mais comprendre ce qu'elle
fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Kavita, consultez les
guides de plateforme ([Kavita_GKE](Kavita_GKE.md),
[Kavita_CloudRun](Kavita_CloudRun.md)) et les guides du socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Kavita_Common | Où cela apparaît |
|---|---|---|
| Authentification | Génère le mot de passe du premier administrateur (`admin`) et crée cet utilisateur avant qu'un nouveau site ne soit accessible | Sortie `admin_password_secret` |
| Clé de signature JWT | **Non injectable** — Kavita génère automatiquement le `appsettings.json` `TokenKey` au premier démarrage et le conserve sur le volume `/kavita/config` | Géré en interne par Kavita ; rien à injecter |
| Image de conteneur | Enveloppe l'image officielle `jvmilazz0/kavita` dans un wrapper léger afin que le socle puisse la mettre en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Aucun** — Kavita utilise une base de données SQLite interne (`kavita.db`) sous `/kavita/config` (`database_type = "NONE"`) | §Database dans les guides de plateforme |
| Bootstrap de base de données | **Aucun** — il n'y a pas de job `db-init` ; Kavita gère son propre stockage | s. o. |
| Stockage objets | Déclare le bucket **Cloud Storage** `storage` qui héberge `/kavita/config` sur Cloud Run | Sortie `storage_buckets` |
| Paramètres principaux | Définit `DOTNET_gcServer = "0"` et le port du conteneur `5000` | Comportement de l'application dans les guides de plateforme |
| Sondes de santé | Fournit les sondes de démarrage/vivacité par défaut ciblant `/api/health` | §Observability dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Kavita ne nécessite pas de clé de chiffrement, de jeton administrateur ou de secret de signature JWT
fournis par l'opérateur :

- **Le mot de passe de l'administrateur** est le seul secret généré. Sur un nouveau site, l'entrypoint
  démarre Kavita sur localhost uniquement, crée l'administrateur `admin`, puis ouvre le site.
  Le secret est lu uniquement tant que le site n'a pas d'administrateur : un site existant conserve ses
  comptes, et un mot de passe modifié dans Kavita n'est pas réécrit.
- **La clé de signature JWT** (`appsettings.json` → `TokenKey`) est **générée automatiquement par
  Kavita au premier démarrage** et persistée sur le volume `/kavita/config`. Elle n'est jamais
  créée par Terraform et n'est pas stockée dans Secret Manager.

Le mot de passe est transmis sous la forme `RAD_ADMIN_PASSWORD` via deux sorties :

- `secret_ids` (transmis au socle en tant que `module_secret_env_vars`)
- `secret_values` (transmis en tant que correspondance explicite valeur-secret)

Les secrets que vous ajoutez vous-même via l'entrée `secret_environment_variables` de la plateforme sont listés
à côté :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~kavita"
```

Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Kavita n'utilise **pas** de base de données externe. Tout son état — l'index de la bibliothèque,
les comptes utilisateurs, la progression de lecture, les favoris, les collections et les paramètres — réside dans une
**base de données SQLite interne** (`kavita.db`) écrite sous `/kavita/config`, aux côtés
des images de couverture, des vignettes générées, des sauvegardes et des journaux. Par conséquent :

- `database_type = "NONE"` — aucune instance Cloud SQL, base de données ou utilisateur n'est créé pour
  Kavita.
- Il n'y a **pas de job `db-init`** — Kavita crée et migre son propre schéma SQLite au
  premier démarrage ; rien ne doit être initialisé à l'avance.
- Aucune extension PostgreSQL, aucun `pgvector` et **aucun Redis** ne sont impliqués
  (`enable_redis = false` est imposé par les deux wrappers de plateforme).

La base de données étant un fichier sur le volume persistant `/kavita/config`, la durabilité
dépend du backend de stockage, et non d'un service de base de données géré (voir §5 et §7).
Si vous avez besoin de tâches personnalisées de chargement de données ou de migration, vous pouvez fournir votre propre
`initialization_jobs` ; aucun n'est fourni par défaut.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

Kavita utilise un **Dockerfile léger** par-dessus l'image officielle. Il ajoute un
script d'entrypoint unique, qui crée l'administrateur d'un nouveau site puis exécute la commande propre
à l'image amont :

```dockerfile
ARG KAVITA_VERSION=0.9.2
FROM jvmilazz0/kavita:${KAVITA_VERSION}
```

- **`image_source = "custom"`** — le socle construit l'image avec Cloud Build dans
  Artifact Registry. Le build ajoute uniquement `entrypoint.sh` et `admin-first.sh`.
- **BUILD ARG spécifique à l'application** — le Dockerfile lit `KAVITA_VERSION`, et **non** le
  paramètre générique `APP_VERSION` que le socle injecte (et qui forcerait la valeur à `latest`).
  Lorsque `application_version = "latest"`, la couche Common épingle le build à `0.9.2` ;
  sinon, elle transmet directement la version demandée. Cela évite de résoudre un tag
  inexistant dérivé de `kavita:latest` au moment du build.
- **Aucune traduction de configuration** — Kavita ne nécessite aucun câblage de base de données ni réécriture d'URL au
  démarrage.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Kavita_Common` établit l'environnement minimal dont Kavita a besoin pour démarrer lors du premier
boot et écrire son état sur le volume persistant :

- **`DOTNET_gcServer = "0"`** — sélectionne le ramasse-miettes (garbage collector) *workstation* de .NET
  plutôt que le GC serveur, ce qui maintient l'empreinte mémoire de Kavita faible et stable sur
  un petit conteneur à instance unique.
- **Port du conteneur `5000`** — Kavita sert du HTTP sur le port 5000 par défaut, ce qui correspond
  au paramètre `container_port` du module.
- **Répertoire d'état fixe `/kavita/config`** — la configuration de Kavita, la base de données
  SQLite, les images de couverture, les favoris, les sauvegardes et les journaux résident tous dans ce répertoire
  unique, intégré dans l'image. Tout ce que Kavita persiste se trouve ici.
- **Aucun paramètre de télémétrie, de file d'attente ou de mode d'exécution** — il n'y a rien de plus à
  configurer au démarrage ; l'administrateur ajoute les bibliothèques dans l'interface web.

Montage spécifique à la plateforme pour `/kavita/config` :

- **Cloud Run** monte le bucket Cloud Storage `storage` sur `/kavita/config` via GCS
  FUSE (`enable_gcs_storage_volume = true`).
- **GKE** avec `stateful_pvc_enabled = true` (par défaut) monte un PVC de type bloc sur
  `/kavita/config` et définit `enable_gcs_storage_volume = false` pour éviter un
  double montage sur le même chemin (gcsfuse corromprait également la base de données SQLite
  et les fichiers d'index de Kavita).

Notez que ce module ne persiste que le répertoire d'**état** de Kavita. Le contenu réel
de la bibliothèque (bandes dessinées, mangas, livres électroniques) doit être fourni par le biais de volumes montés —
un `gcs_volumes` supplémentaire ou un montage NFS — que vous enregistrez ensuite comme bibliothèques dans
l'interface de Kavita.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité émettent toutes deux une requête **HTTP GET `/api/health`**, l'URL
publique et non authentifiée de Kavita qui renvoie `200` une fois que le serveur est prêt — ainsi,
les sondes fonctionnent indépendamment de toute connexion administrateur ou analyse de bibliothèque.

- **Sonde de démarrage (startup)** — `initial_delay = 15s`, `timeout = 5s`, `period = 10s`,
  `failure_threshold = 55`.
- **Sonde de vivacité (liveness)** — `initial_delay = 30s`, `timeout = 5s`, `period = 30s`,
  `failure_threshold = 3`.

---

## 7. Stockage objets {#7-object-storage}

Un unique bucket **Cloud Storage** est déclaré ici et provisionné par le socle,
qui accorde également l'accès au compte de service de la charge de travail :

- **`name_suffix = "storage"`**, classe de stockage **STANDARD**, `force_destroy = true`,
  versionnage désactivé, avec `public_access_prevention = "enforced"`.
- Le bucket `location` est laissé vide afin que le socle le résolve via la
  région de déploiement découverte automatiquement (évitant ainsi un remplacement forcé du
  bucket à emplacement immuable lors d'un nouvel apply interrégional).
- Sur Cloud Run, il héberge `/kavita/config` via GCS FUSE, il contient donc la base de données
  SQLite de Kavita, les images de couverture, les favoris, les sauvegardes et les journaux.

Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

**Remarque sur le type de stockage.** L'utilisation par Kavita de `/kavita/config` sollicite fortement SQLite et bénéficie du
**stockage par blocs** pour des E/S aléatoires à faible latence. Sur GKE, le PVC de type bloc
(`stateful_pvc_enabled = true`) est le choix le plus adapté. Le montage GCS FUSE de Cloud Run fonctionne mais
présente une latence plus élevée et convient mieux aux petites bibliothèques ; les grandes bibliothèques et
les analyses fréquentes de métadonnées fonctionnent nettement mieux sur le PVC de bloc GKE.

---

Pour la configuration spécifique à Kavita orientée utilisateur (variables par groupe, sorties, et
comment explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[Kavita_GKE](Kavita_GKE.md)** et **[Kavita_CloudRun](Kavita_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Kavita on Google Cloud Run](Kavita_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Kavita on GKE Autopilot](Kavita_GKE.md) — cette configuration déployée sur GKE.
