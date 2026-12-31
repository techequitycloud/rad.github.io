---
title: "Grocy Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Grocy — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Grocy_Common.md @ 2ea88681 sha256:216f5700c307 -->

# Grocy Common — Configuration partagée de l'application {#grocy-common--shared-application-configuration}

`Grocy_Common` est la **couche application partagée** pour Grocy. Elle n'est pas déployée de
manière autonome ; elle fournit plutôt la configuration spécifique à Grocy sur laquelle
[Grocy_CloudRun](Grocy_CloudRun.md) s'appuie (et sur laquelle s'appuiera un futur
`Grocy_GKE` une fois déployé et vérifié), afin que les variantes de la plateforme se
comportent de manière identique là où c'est important. Les utilisateurs finaux ne
configurent jamais directement cette couche — elle ne possède aucune entrée d'UI de
déploiement qui lui soit propre — mais comprendre ce qu'elle fournit explique les
valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Grocy, consultez le guide
de la plateforme ([Grocy_CloudRun](Grocy_CloudRun.md)) et les guides du socle
([App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Grocy_Common | Où cela apparaît |
|---|---|---|
| Authentification | L'utilisateur `admin`, avec un premier mot de passe généré qu'une étape de démarrage définit avant que le serveur web ne démarre. | Sortie `admin_password_secret_id` |
| Secrets de service | Un : `ADMIN_PASSWORD`, dans `secret_ids` et `secret_values`. | Secret Manager |
| Image de conteneur | Enveloppe finement l'image officielle `lscr.io/linuxserver/grocy` afin que le socle puisse la mettre en miroir dans Artifact Registry. | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Aucun** — Grocy utilise une base de données SQLite interne sous `/config` (`database_type = "NONE"`), confirmé authentiquement 100 % SQLite par rapport au code source amont. | §3 |
| Bootstrap de base de données | **Aucun** — il n'y a pas de job `db-init` ; Grocy gère son propre schéma SQLite au premier démarrage. | n/a |
| Stockage objet | Déclare le compartiment **Cloud Storage** `storage`. | Sortie `storage_buckets` |
| Paramètres principaux | Définit `PUID = 1000`, `PGID = 1000`, `TZ = Etc/UTC` et le port du conteneur `80`. | Comportement de l'application dans le guide de la plateforme |
| Contrôles de santé | Fournit les sondes de démarrage et de vivacité par défaut ciblant `/` (la page de connexion, `200`). | §5 |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Grocy possède un secret, `ADMIN_PASSWORD` : un premier mot de passe généré pour
l'utilisateur `admin`, conservé dans Secret Manager (sortie `admin_password_secret_id`, et listé dans
`secret_ids` et `secret_values`). Grocy crée `admin` avec un mot de passe connu publiquement
et ne dispose d'aucune variable d'environnement pour en définir un autre. L'étape
de démarrage `scripts/secure-admin` lit `ADMIN_PASSWORD` et remplace le mot de passe connu
publiquement avant que le serveur web ne démarre, à chaque démarrage du conteneur.
Un mot de passe choisi par le propriétaire n'est jamais modifié. Si la vérification
n'est pas claire, le démarrage s'arrête avec une erreur. Une sauvegarde restaurée
à partir d'un site plus ancien peut réintroduire le mot de passe connu ; le
démarrage du conteneur suivant le remplace.

Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload
Identity utilisé par les applications qui ont *réellement* des secrets.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Grocy n'utilise **pas** de base de données externe. Tout son état — la base de
données SQLite intégrée (`grocy.db`), `config.php`, les images/pièces jointes
téléchargées et les sauvegardes — réside sous `/config`. Confirmé par la
lecture du propre code source amont de Grocy (`services/DatabaseService.php`) : il s'agit
véritablement d'une application exclusivement SQLite, sans aucun support
MySQL/Postgres, et elle n'active jamais le mode WAL — il n'y a aucun
PRAGMA `journal_mode` nulle part dans la base de code (Grocy utilise le mode par défaut
DELETE/rollback-journal de SQLite). Par conséquent :

- `database_type = "NONE"` — aucune instance Cloud SQL, base de données ou utilisateur n'est créé.
- Il n'y a **pas de job `db-init`** — Grocy initialise sa propre base de données SQLite
  au premier démarrage ; rien n'a besoin d'être amorcé à l'avance.
- Aucune extension PostgreSQL, aucun `pgvector` et aucun Redis ne sont impliqués.

La base de données étant un fichier sur le volume persistant `/config`, la
durabilité relève du backend de stockage, et non d'un service de base de données
géré (voir §5).

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

Grocy utilise un **Dockerfile d'enveloppement fin** (*thin-wrapper*) — il conserve le
point d'entrée de l'image amont et ajoute une étape de démarrage, `scripts/secure-admin` (§2),
entre les préparations de l'image et le serveur web :

```dockerfile
ARG GROCY_VERSION=v4.6.0-ls333
FROM lscr.io/linuxserver/grocy:${GROCY_VERSION}
```

- **`image_source = "custom"`** — défini uniquement pour que le socle construise/mette en miroir
  l'image dans Artifact Registry ; la seule chose superposée est cette étape de
  démarrage.
- **ARG de build spécifique à l'application** — le Dockerfile lit `GROCY_VERSION`, et
  **non** le paramètre générique `APP_VERSION` injecté par le socle (qui forcerait à
  `latest`). Lorsque `application_version = "latest"`, la couche Common épingle le build à
  `v4.6.0-ls333` ; sinon, elle transmet directement la version demandée.
- **Aucune traduction de point d'entrée** — Grocy ne nécessite aucun raccordement
  de base de données au démarrage, le point d'entrée de l'image amont est donc utilisé
  tél quel.

---

## 5. Paramètres principaux de l'application et raccordement du stockage {#5-core-application-settings-and-storage-wiring}

`Grocy_Common` établit l'environnement minimal dont Grocy a besoin pour démarrer lors
du premier lancement et écrire son état sur le volume persistant :

- **`PUID = "1000"` / `PGID = "1000"`** — l'utilisateur/groupe sous lequel l'image LinuxServer
  s'exécute ; possède le point de montage `/config` afin que Grocy puisse lire et écrire
  sa base de données SQLite.
- **`TZ = "Etc/UTC"`** — fuseau horaire du conteneur ; modifiable via `environment_variables`.
- **Port du conteneur `80`** — Grocy sert du HTTP sur le port 80 par défaut.
- **`enable_gcs_storage_volume`** — une variable sur ce module Common (valeur par défaut `true` ici),
  qui contrôle si `Grocy_Common` injecte lui-même le compartiment GCS `storage` en tant que
  volume GCS FUSE sur `/config`. Chaque variante de plateforme qui enveloppe ce
  module la définit à `false` et monte plutôt `/config` via un mécanisme différent
  (voir ci-dessous), car GCS FUSE ne peut pas supporter le schéma d'écriture de Grocy.

**Pourquoi pas GCS FUSE sur `/config`, et ce que fait chaque variante de plateforme à la place :**

Grocy écrit dans `data/grocy.db-journal` toutes les 1 à 2 secondes. La couche de traduction
de stockage objet de GCS FUSE ne peut pas soutenir cette fréquence d'écriture —
confirmé en direct sur `Grocy_CloudRun` sur 12 cycles de démarrage complets répartis sur
plus de 20 minutes : `BufferedWriteHandler.OutOfOrderError` répétés, limitation de débit HTTP `429` de
la part de GCS, et erreurs de descripteurs de fichiers périmés (*stale file handle*),
produisant une boucle permanente de plantage et redémarrage. Il s'agit d'une
**autre** cause racine que l'autre incident SQLite sur stockage partagé de ce catalogue
(UptimeKuma, qui a rencontré une incompatibilité de verrouillage en mode WAL sur NFS)
— Grocy n'utilise jamais le mode WAL, son problème provient donc de la fréquence
d'écriture, et non de la sémantique des verrous. Analysée globalement, la leçon s'élargit :
gcsfuse peut compromettre SQLite pour plusieurs raisons, pas seulement à cause du
verrouillage WAL.

- **`Grocy_CloudRun`** monte `/config` sur le support de volume **NFS** natif du socle
  à la place (`enable_nfs = true`, `nfs_mount_path = "/config"`). La sémantique de fichier POSIX réelle de
  NFS (rename/fsync/verrous consultatifs) prend en charge le schéma d'écriture de Grocy
  là où GCS FUSE ne le peut pas. **Vérifié en direct :**
  `https://grocycr31ffe08b-kj6qcu2rxa-uc.a.run.app` — 16 échantillons curl sur environ 5
  minutes pour une révision stable, servant systématiquement
  `<title>Login | Grocy</title>`, avec zéro entrée de journal indiquant une signature de
  corruption après la correction.
- **`Grocy_GKE`** (prévu, **pas encore déployé ni vérifié**) doit monter `/config` sur un
  **PVC de bloc** StatefulSet — un vrai stockage bloc, sans aucun système de fichiers
  réseau — suivant le modèle général de ce catalogue pour les variantes GKE
  d'applications gourmandes en SQLite (par ex. CalibreWeb_GKE).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité émettent toutes deux une requête **HTTP GET `/`**,
qui renvoie la page de connexion de Grocy (`200`) et ne nécessite **aucune authentification**
— les sondes réussissent donc dès que le serveur répond, indépendamment de toute
connexion administrateur.

- **Sonde de démarrage (startup)** — `initial_delay = 15s`, `timeout = 5s`, `period = 10s`,
  `failure_threshold = 10`.
- **Sonde de vivacité (liveness)** — `initial_delay = 30s`, `timeout = 5s`, `period = 30s`,
  `failure_threshold = 3`.

---

## 7. Stockage objet {#7-object-storage}

Un unique compartiment **Cloud Storage** est déclaré ici et provisionné par le
socle, qui accorde également l'accès au compte de service de la charge de travail :

- **`name_suffix = "storage"`**, classe de stockage **STANDARD**, avec
  `public_access_prevention = "enforced"`.
- Sur `Grocy_CloudRun`, ce compartiment est provisionné mais **n'est pas utilisé** par
  défaut pour héberger `/config` — ce montage passe par NFS à la place (voir §5).
  Il reste disponible pour tout `gcs_volumes` personnalisé qu'un opérateur souhaite ajouter.

Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Grocy et destinée à l'utilisateur (variables par groupe,
sorties, et comment explorer chaque service depuis la console et la CLI), consultez
le guide de la plateforme : **[Grocy_CloudRun](Grocy_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Grocy sur Google Cloud Run](Grocy_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Grocy sur GKE Autopilot](Grocy_GKE.md) — cette configuration déployée sur GKE.
