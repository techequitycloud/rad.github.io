---
title: "Wikijs Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Wikijs — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Wikijs_Common.md @ 2ea88681 sha256:6985680e7a88 -->

# Wikijs Common — Configuration partagée de l'application {#wikijs-common--shared-application-configuration}

`Wikijs_Common` est la **couche application partagée** pour Wiki.js. Elle n'est pas déployée
de manière autonome ; elle fournit à la place la configuration spécifique à Wiki.js sur
laquelle reposent à la fois [Wikijs_GKE](Wikijs_GKE.md) et [Wikijs_CloudRun](Wikijs_CloudRun.md),
de sorte que les deux variantes de plateforme se comportent de manière identique là où
cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche —
elle n'a pas ses propres entrées d'interface de déploiement — mais comprendre ce qu'elle
fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation
de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Wiki.js, consultez les
guides de plateforme ([Wikijs_GKE](Wikijs_GKE.md), [Wikijs_CloudRun](Wikijs_CloudRun.md)) et
les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Wikijs_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Éingle `requarks/wiki:2` et construit une image personnalisée à partir de `scripts/` via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Extension PostgreSQL | Déclare `enable_postgres_extensions = true` et `postgres_extensions = ["pg_trgm"]` pour la recherche en texte intégral de Wiki.js | Étape d'installation du socle au moment du déploiement |
| Premier administrateur | Le job `wiki-prepare` le crée sur un nouveau site ; le script de démarrage refuse de s'exécuter sans une configuration terminée | Sortie `secret_ids` |
| Bootstrap de la base de données | Définit le job `db-init` du premier déploiement qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage d'objets | Déclare le **bucket Cloud Storage `wikijs-storage`** pour le stockage persistant des assets | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement de base de Wiki.js (`DB_TYPE`, `DB_PORT`, `DB_USER`, `DB_NAME`, `DB_SSL`, `HA_STORAGE_PATH`) | Variables d'environnement de l'application |
| Contrôles de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/healthz` avec un délai initial de 60 secondes | §Observability dans les guides de plateforme |

---

## 2. Image de conteneur {#2-container-image}

`Wikijs_Common` définit `container_image = "requarks/wiki:2"` et
`image_source = "custom"`. Cloud Build est utilisé pour construire une image étendue à partir du
`Dockerfile` dans le sous-répertoire `scripts/`, qui installe Chromium (pour l'export PDF)
et intègre un `entrypoint.sh` personnalisé. L'image construite est envoyée vers Artifact Registry.

Lorsque `enable_image_mirroring = true` (la valeur par défaut), l'image en amont
`requarks/wiki:2` est mise en miroir depuis Docker Hub vers Artifact Registry avant le build,
évitant ainsi les limites de débit de Docker Hub et garantissant la reproductibilité du build.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Wiki.js nécessite **PostgreSQL 15** ; le moteur est figé et MySQL n'est pas pris en charge.
Lors du premier déploiement, un job unique `db-init` exécute l'image
`postgres:15-alpine` et se connecte à Cloud SQL via l'Auth Proxy. Il effectue de manière idempotente :

1. La création de l'utilisateur `wikijs` (ou la mise à jour du mot de passe si l'utilisateur existe déjà),
2. L'attribution des rôles nécessaires à l'utilisateur,
3. La création de la base de données `wikijs` possédée par cet utilisateur (si elle est absente),
4. L'octroi de tous les privilèges sur la base de données et le schéma public à l'utilisateur.

Le job indique ensuite au sidecar du Cloud SQL Proxy de s'arrêter afin que le job se
termine proprement. Le job peut être relancé en toute sécurité. Inspectez directement
la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'extension PostgreSQL `pg_trgm` — requise pour la recherche en texte intégral de Wiki.js —
est installée séparément par le socle après le provisionnement de la base de données.

Les noms de l'instance, de la base de données et de l'utilisateur figurent dans les
sorties du déploiement de la plateforme.

---

## 4. Paramètres principaux de l'application {#4-core-application-settings}

`Wikijs_Common` établit l'environnement de base de Wiki.js afin que l'application démarre
correctement lors du premier lancement :

- **Connectivité à la base de données** — `DB_TYPE=postgres`, `DB_PORT=5432`, `DB_USER`, `DB_NAME`,
  `DB_SSL=false`. Ceux-ci sont pré-remplis dans `environment_variables` et ne doivent pas
  être supprimés. `DB_HOST` est injecté à l'exécution à partir du chemin du socket Cloud SQL Auth Proxy.
  `DB_PASS` provient de Secret Manager et est injecté via `secret_environment_variables`.
- **Chemin de stockage des assets** — `HA_STORAGE_PATH=/wiki-storage` indique à Wiki.js où écrire
  les fichiers et assets téléchargés. Le volume NFS (quand `enable_nfs = true`) ou le volume
  GCS Fuse doit être monté sur ce même chemin. Modifier `HA_STORAGE_PATH` sans modifier
  également le chemin de montage du volume entraîne l'enregistrement des téléversements sur le
  disque éphémère du conteneur, qui seront perdus au redémarrage.
- **Port du conteneur** — Wiki.js écoute sur le port 3000. Ceci est figé par
  `Wikijs_Common` et ne doit pas être modifié.
- **Point d'entrée** — `entrypoint.sh` associe les noms de variables standard de la
  plateforme (`DB_PASSWORD` → `DB_PASS`, `DB_IP` → `DB_HOST`) aux noms que Wiki.js lit
  avant de passer le relais à `node server`.

---

## 5. Stockage d'objets {#5-object-storage}

Un bucket **Cloud Storage** `wikijs-storage` dédié est déclaré ici et provisionné
par le socle. Le bucket contient les assets persistants de Wiki.js. Pour rendre le
bucket accessible à l'intérieur du conteneur, configurez `gcs_volumes` dans le module de
plateforme pour le monter sur `/wiki-storage` :

```bash
# List the provisioned storage bucket:
gcloud storage buckets list --project "$PROJECT" --filter="name~wikijs"
```

Pour les variantes Cloud Run et GKE, le bucket n'est pas auto-monté — vous devez
ajouter explicitement une entrée de volume GCS Fuse via `gcs_volumes`. Le partage NFS
Filestore (`enable_nfs = true`) fournit un volume partagé complémentaire pour les fichiers
nécessitant un accès à faible latence par plusieurs pods.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité ciblent toutes deux `/healthz`, que Wiki.js
expose comme un point de terminaison léger reflétant l'état en direct de l'application et de
la connexion à la base de données. Les sondes comportent un **délai initial de 60 secondes**
sur les deux variantes pour laisser le temps à :

- Premier démarrage : le job `db-init` se termine, puis Wiki.js se connecte et exécute
  sa propre migration de schéma interne avant d'accepter des requêtes.
- État stable : le processus Node.js charge tous les modules avant que le pod ne soit marqué comme prêt.

Ne réduisez pas `initial_delay_seconds` en dessous de 30 sur les nouveaux déploiements — Wiki.js
sera arrêté avant la fin de l'initialisation de sa base de données.

---

Pour la configuration spécifique à Wiki.js et destinée à l'utilisateur (variables par groupe,
sorties et exploration de chaque service depuis la console et la CLI), consultez les
guides de plateforme : **[Wikijs_GKE](Wikijs_GKE.md)** et **[Wikijs_CloudRun](Wikijs_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Wiki.js sur Google Cloud Run](Wikijs_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Wiki.js sur GKE Autopilot](Wikijs_GKE.md) — cette configuration déployée sur GKE.
