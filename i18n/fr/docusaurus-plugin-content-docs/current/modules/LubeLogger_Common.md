---
title: "LubeLogger Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module LubeLogger — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/LubeLogger_Common.md @ 2ea88681 sha256:a910204eda48 -->

# LubeLogger Common — Configuration partagée de l'application {#lubelogger-common--shared-application-configuration}

`LubeLogger_Common` est la **couche application partagée** pour LubeLogger. Elle n'est
pas déployée seule ; elle fournit à la place la configuration spécifique à LubeLogger sur laquelle
s'appuient à la fois [LubeLogger_GKE](LubeLogger_GKE.md) et
[LubeLogger_CloudRun](LubeLogger_CloudRun.md), afin que les deux variantes de plateforme
se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche —
elle n'a pas ses propres entrées d'UI de déploiement — mais comprendre ce qu'elle fournit
explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement LubeLogger, consultez les
guides de plateforme ([LubeLogger_GKE](LubeLogger_GKE.md),
[LubeLogger_CloudRun](LubeLogger_CloudRun.md)) et les guides de socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par LubeLogger_Common | Où cela apparaît |
|---|---|---|
| Authentification | Un secret généré — l'administrateur existe dès le départ ; le mot de passe se trouve dans le secret Secret Manager se terminant par `-admin-password` | Page LubeLogger `/Login` |
| Image de conteneur | Pointe directement vers l'image officielle préconstruite `ghcr.io/hargata/lubelogger` — aucun Dockerfile personnalisé ni étape Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Aucun par défaut** — le mode par défaut de LubeLogger utilise un fichier de base de données LiteDB interne intégré sous `/App/data` (`database_type = "NONE"`) | §Database dans les guides de plateforme |
| Bootstrap de la base de données | **Aucun** — il n'y a pas de job `db-init` ; LubeLogger gère son propre stockage | n/a |
| Stockage objets | Déclare deux buckets Cloud Storage : `storage` (le fichier de base de données LiteDB ainsi que les photos, reçus et documents importés) et `dpkeys` (les clés de protection des données ASP.NET Core) | Sortie `storage_buckets` |
| Paramètres principaux | Définit `EnableAuth = "true"` (sécurisé par défaut) et le port du conteneur `8080` | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de démarrage / de vivacité par défaut ciblant `/Login` | §Observability dans les guides de plateforme |

---

## 2. Secrets {#2-secrets}

Le module génère un secret : le mot de passe de l'administrateur. Tous les
jetons/sessions d'authentification sont ensuite émis et stockés par LubeLogger lui-même. L'administrateur existe dès le
départ.

Les sorties `secret_ids` et `secret_values` de `LubeLogger_Common` contiennent ce secret unique, `RAD_ADMIN_PASSWORD`.
Le script de démarrage le lit et le supprime avant le démarrage de LubeLogger.

Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Le mode par défaut de LubeLogger n'utilise **pas** de base de données externe. Tout son état —
enregistrements de véhicules, journaux de maintenance/carburant, comptes d'utilisateurs et paramètres — réside dans un
unique **fichier de base de données LiteDB interne** écrit sous `/App/data`. Par conséquent :

- `database_type = "NONE"` — aucune instance Cloud SQL, base de données ou utilisateur n'est créé.
- Il n'y a **pas de job `db-init`** — LubeLogger initialise son propre fichier de base de données au
  premier démarrage.
- Aucune extension PostgreSQL, aucun Redis et aucune file d'attente/worker ne sont impliqués.

LubeLogger prend également en charge un backend **Postgres** externe optionnel, configuré
entièrement via une seule variable d'environnement DSN sous forme de clé-valeur :

```
POSTGRES_CONNECTION = "Host=<host>;Port=5432;Username=<user>;Password=<pass>;Database=<db>;"
```

`LubeLogger_Common` ne **câble pas** cela par défaut — aucune instance Cloud SQL n'est
provisionnée à cet effet. Un opérateur qui souhaite utiliser le backend Postgres a besoin de sa propre instance Postgres et peut définir `POSTGRES_CONNECTION` via `secret_environment_variables`
ou `environment_variables` sur le déploiement de la plateforme.

Inspectez directement les données persistantes (PVC de bloc sur GKE, ou bucket GCS sur Cloud
Run) plutôt que via un client de base de données, car LiteDB est un moteur intégré basé sur des fichiers sans protocole réseau.

---

## 4. Image de conteneur {#4-container-image}

LubeLogger utilise l'**image officielle préconstruite** sans modification :

```
ghcr.io/hargata/lubelogger:<version>
```

- **`image_source = "prebuilt"`** — aucun Dockerfile, aucun script de point d'entrée personnalisé et aucune
  étape Cloud Build ; le conteneur en cours d'exécution est l'image amont non modifiée.
- **`enable_image_mirroring = true`** copie par défaut l'image dans Artifact
  Registry pour éviter les limites de débit de GHCR.
- Confirmé directement sur l'image (`docker inspect`) : `CMD ["./CarCareTracker"]`,
  `WorkingDir /App`, `ExposedPorts 8080/tcp`, pas de directive `USER` (s'exécute en tant que root).

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`LubeLogger_Common` établit l'environnement minimal dont LubeLogger a besoin pour s'exécuter
en toute sécurité au premier démarrage et écrire son état sur le volume persistant :

- **`EnableAuth = "true"`** — remplace la valeur par défaut `appsettings.json` de LubeLogger qui est
  `EnableAuth=false` (accès totalement ouvert, aucune connexion requise).
- **`/App/data` comme répertoire de données** — confirmé directement sur l'image en cours d'exécution : au
  premier démarrage, LubeLogger crée automatiquement les sous-répertoires `config/`, `documents/`, `images/`,
  `temp/`, `themes/` et `translations/` sous `/App/data`.
- **Port du conteneur `8080`** — correspond à la valeur par défaut `ASPNETCORE_HTTP_PORTS` de l'image.
- **L'administrateur existe dès le départ.** LubeLogger l'appelle l'utilisateur root : nom
  `admin_username` (par défaut `siteadmin`), mot de passe dans le secret Secret Manager se terminant par
  `-admin-password`. Le script de démarrage transmet les deux à LubeLogger sous forme de hachages. Un nom et un mot de passe enregistrés
  dans LubeLogger les remplacent ; LubeLogger a besoin d'environ 24 secondes pour qu'un mot de passe modifié fonctionne. Les inconnus ne peuvent pas s'inscrire : LubeLogger demande une invitation de la
  part de l'administrateur.

Montage spécifique à la plateforme de `/App/data` :

- **Cloud Run** monte le bucket Cloud Storage `storage` sur `/App/data` via GCS FUSE.
- **GKE** avec `stateful_pvc_enabled = true` (valeur par défaut du module) monte un PVC de bloc
  sur `/App/data` et définit `enable_gcs_storage_volume = false` pour éviter un double montage
  au même chemin.

Un second petit bucket (`dpkeys`) est **toujours** monté au chemin fixe
`/root/.aspnet/DataProtection-Keys`, indépendamment du mode de montage de `/App/data` —
voir la section §7.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité émettent toutes deux une requête **HTTP GET `/Login`**,
la page publique et non authentifiée de LubeLogger — confirmé directement sur l'image en cours d'exécution (`/`
renvoie `302` lorsque `EnableAuth=true`, puisqu'elle est protégée par `[Authorize]` ; `/Login`
renvoie `200`).

- **Sonde de démarrage (startup)** — `initial_delay = 15s`, `timeout = 5s`, `period = 10s`,
  `failure_threshold = 10`.
- **Sonde de vivacité (liveness)** — `initial_delay = 30s`, `timeout = 5s`, `period = 30s`,
  `failure_threshold = 3`.

---

## 7. Stockage objets {#7-object-storage}

Deux buckets **Cloud Storage** dédiés sont déclarés ici et provisionnés par le
socle, qui accorde également l'accès au compte de service de la charge de travail :

- **`storage`** — Le fichier de base de données LiteDB intégré de LubeLogger ainsi que les
  photos, reçus et documents importés. Sur Cloud Run, il prend en charge `/App/data` via GCS FUSE ; sur GKE,
  il est remplacé par défaut par un PVC de bloc StatefulSet au même chemin.
- **`dpkeys`** — Les clés de signature de cookies/sessions d'ASP.NET Core Data Protection, montées
  au chemin fixe `/root/.aspnet/DataProtection-Keys` sur **les deux** plateformes,
  toujours, quel que soit le mode de montage de `/App/data`. Ce chemin n'est pas configurable via
  une variable d'environnement dans l'image.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~lubelogger"
```

**Remarque sur le type de stockage.** La base de données LiteDB de LubeLogger nécessite idéalement un **stockage
bloc** pour un verrouillage de fichiers fiable. Sur GKE, le PVC de bloc
(`stateful_pvc_enabled = true`) est la solution idéale. Le montage GCS FUSE de Cloud Run fonctionne mais
présente une latence plus élevée et est mieux adapté à un usage léger.

---

Pour la configuration spécifique à LubeLogger et orientée utilisateur (variables par groupe, sorties,
et comment explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[LubeLogger_GKE](LubeLogger_GKE.md)** et
**[LubeLogger_CloudRun](LubeLogger_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [LubeLogger sur Google Cloud Run](LubeLogger_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [LubeLogger sur GKE Autopilot](LubeLogger_GKE.md) — cette configuration déployée sur GKE.
