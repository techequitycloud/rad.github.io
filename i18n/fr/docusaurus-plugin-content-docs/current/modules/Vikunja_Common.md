---
title: "Vikunja Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Vikunja — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Vikunja_Common.md @ 2ea88681 sha256:922d4f88b954 -->

# Vikunja Common — Configuration d'application partagée {#vikunja-common--shared-application-configuration}

`Vikunja_Common` est la **couche application partagée** pour Vikunja. Elle n'est pas
déployée seule ; elle fournit plutôt la configuration spécifique à Vikunja sur
laquelle s'appuient à la fois [Vikunja_GKE](Vikunja_GKE.md) et
[Vikunja_CloudRun](Vikunja_CloudRun.md), afin que les deux variantes de
plateforme se comportent de manière identique là où c'est important. Les
utilisateurs finaux ne configurent jamais directement cette couche (elle ne
possède pas ses propres entrées d'interface de déploiement) ; comprendre ce
qu'elle fournit permet toutefois d'expliquer les valeurs par défaut observées
dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Vikunja, consultez
les guides de plateforme ([Vikunja_GKE](Vikunja_GKE.md),
[Vikunja_CloudRun](Vikunja_CloudRun.md)) et les guides du socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Vikunja_Common | Où cela apparaît |
|---|---|---|
| Secret cryptographique | Génère `VIKUNJA_SERVICE_JWTSECRET` (aléatoire de 32 caractères) et le stocke dans **Secret Manager** | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enveloppe l'image `vikunja/vikunja` basée sur `scratch` avec un busybox greffé et un point d'entrée personnalisé ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Câblage de la BD à l'exécution | Mappe les variables de plateforme `DB_*` sur la configuration `VIKUNJA_DATABASE_*` de Vikunja et choisit l'hôte de connexion / mode SSL approprié | Comportement de l'application dans les guides de plateforme |
| Port et contrôles de santé | Définit le port du conteneur sur 3456 et la sonde de démarrage/vivacité par défaut ciblant `/health` | §Observability dans les guides de plateforme |

---

## 2. Secret cryptographique dans Secret Manager {#2-cryptographic-secret-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est
jamais défini en texte clair et ne doit jamais être modifié après le premier
déploiement :

- **`VIKUNJA_SERVICE_JWTSECRET`** — une chaîne aléatoire de 32 caractères. Vikunja signe tous
  les JWT de session utilisateur avec celle-ci. Si elle n'était pas définie, Vikunja
  la générerait aléatoirement à chaque démarrage du conteneur, ce qui invaliderait
  toutes les sessions et déconnecterait chaque utilisateur à chaque redémarrage.
  `Vikunja_Common` provisionne par conséquent un secret stable. Le faire pivoter après le
  premier démarrage invalide immédiatement toutes les sessions actives, forçant
  chaque utilisateur à se reconnecter.

Récupérez le secret après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~jwt-secret"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ;
le nom de son secret est indiqué dans les sorties de déploiement de la plateforme
(`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Vikunja nécessite **PostgreSQL 15** ; le moteur est fixe et MySQL ou d'autres
moteurs ne sont pas pris en charge. Lors du premier déploiement, un job unique
(`db-init`) s'exécute en utilisant `postgres:15-alpine` et effectue de manière idempotente :

1. La détection du socket Unix de Cloud SQL Auth Proxy et sa liaison symbolique dans `/tmp` pour un accès `psql`,
2. L'attente que PostgreSQL soit joignable (jusqu'à 60 essais),
3. La création (ou la mise à jour du mot de passe) du rôle d'application,
4. La création de la base de données d'application avec ce rôle comme propriétaire (si elle n'existe pas),
5. L'octroi de tous les privilèges sur la base de données au rôle,
6. L'envoi d'un signal d'arrêt propre au Cloud SQL Auth Proxy (`/quitquitquit`).

Vikunja exécute lui-même ses migrations de schéma au **premier démarrage de
l'application** — le job `db-init` provisionne uniquement la base de données vide
et le rôle. Il est sans danger de relancer ce job. Inspectez directement la base
de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur se trouvent
dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image amont `vikunja/vikunja` est **basée sur `scratch`** : elle ne contient que
le binaire statique `/app/vikunja/vikunja`, sans shell ni `/etc/passwd`. Pour exécuter un
point d'entrée shell qui mappe l'environnement de la plateforme sur la
configuration native de Vikunja, le Dockerfile personnalisé comporte plusieurs
étapes (multi-stage) :

- **Greffe un busybox statique** (`COPY --from=busybox /bin/busybox`) et utilise
  `busybox sh` comme interpréteur de point d'entrée — un build allégé
  classique `FROM … + RUN` est impossible car il n'y a ni shell ni base de données
  utilisateurs à résoudre.
- **Pré-crée le répertoire des pièces jointes** `/app/vikunja/files` appartenant à
  l'uid 1000 (`COPY --chown=1000:0`), car l'application s'exécute en tant qu'uid
  1000 sous un WORKDIR appartenant à root et ne peut pas l'`mkdir` au
  démarrage. Il ne s'agit que de la solution de repli de Vikunja : le module
  définit `VIKUNJA_FILES_BASEPATH` (`files_basepath`) vers le montage
  durable de la variante à la place.
- Effectue le build avec un ARG `VIKUNJA_VERSION` spécifique à l'application — et
  **non** le `APP_VERSION` générique, que le socle injecte dans
  `build_args` et qui remporterait sinon la fusion pour résoudre
  `vikunja:latest` (un tag inexistant). `"latest"` correspond à une version
  récente épinglée (`2.3.0`).

Le script de point d'entrée (`vikunja-entrypoint.sh`) s'exécute avant que le serveur Go ne démarre :

- **Mappe `DB_*` sur `VIKUNJA_DATABASE_*`** — traduit les variables
  `DB_USER`, `DB_PASSWORD`, `DB_NAME` injectées par la
  plateforme sur `VIKUNJA_DATABASE_USER`, `VIKUNJA_DATABASE_PASSWORD`,
  `VIKUNJA_DATABASE_DATABASE`, et définit `VIKUNJA_DATABASE_TYPE = postgres`. Les valeurs de variables
  d'environnement discrètes ne nécessitent pas d'encodage d'URL — Vikunja les
  encode lui-même.
- **Se connecte via l'IP privée, et non via le socket.** Vikunja construit
  une URL `postgres://` en interne, il ne peut donc pas utiliser le répertoire de
  sockets Cloud SQL comme hôte — le chemin `/cloudsql/<project>:<region>:<instance>` contient des deux-points
  que le constructeur d'URL analyse comme un port erroné (`invalid port after host`). Le point
  d'entrée se connecte via l'**IP privée** Cloud SQL (`DB_IP`) avec
  `sslmode=require` sur Cloud Run (Cloud SQL rejette le TCP en IP privée non chiffré),
  et via le **loopback** du proxy (`127.0.0.1`) avec `sslmode=disable` sur
  GKE. Il se ramifie selon que l'hôte résolu est un loopback ou non — et non selon
  que `DB_IP` est défini — car `DB_IP` est `127.0.0.1` sur
  GKE.
- **Définit `VIKUNJA_SERVICE_PUBLICURL`** à partir de `CLOUDRUN_SERVICE_URL` (Cloud Run) ou
  `GKE_SERVICE_URL` (GKE) afin que les liens et le front-end utilisent la
  véritable adresse du service.
- **Lance le serveur** avec `exec /app/vikunja/vikunja` comme PID 1.

---

## 5. Paramètres d'application principaux {#5-core-application-settings}

`Vikunja_Common` établit l'environnement Vikunja de référence afin que l'application
démarre correctement lors du premier lancement :

- **Port** — Vikunja écoute sur `3456`.
- **Type de base de données** — `VIKUNJA_DATABASE_TYPE = postgres`.
- **URL publique** — dérivée à l'exécution à partir de l'URL du service injectée par la plateforme.
- **Secret JWT** — `VIKUNJA_SERVICE_JWTSECRET` injecté depuis Secret Manager.
- **Le premier compte est créé avant que le site ne soit public.** Sur un site sans aucun compte, le
  script de démarrage crée le compte `admin_username` (par défaut `siteadmin`) avec le
  mot de passe généré à partir du secret Secret Manager se terminant par `-admin-password`.
  Les comptes existants ne sont jamais modifiés ; s'ils ne peuvent pas être lus, le serveur web ne
  démarre pas. L'inscription est fermée sur un nouveau site ; un site existant conserve son paramètre.
  L'entrée `registration` détermine ce choix : `auto`, `open` ou
  `closed`. Pour ajouter des personnes, définissez `registration = "open"` jusqu'à ce qu'elles
  se soient inscrites, puis `closed`.

Ajustements spécifiques à la plateforme traités ici :

- **Cloud Run** se connecte à Cloud SQL via l'IP privée (`sslmode=require`) et lit
  son URL publique depuis `CLOUDRUN_SERVICE_URL`.
- **GKE** se connecte via le loopback du sidecar cloud-sql-proxy (`sslmode=disable`)
  et lit son URL publique depuis `GKE_SERVICE_URL`.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut ciblent `/health` —
l'endpoint de vivacité public et non authentifié de Vikunja qui renvoie 200 dès
que le serveur lie son port. Une fenêtre de démarrage généreuse permet
d'accommoder les migrations de schéma que Vikunja exécute au premier
démarrage.

- **Cloud Run** et **GKE** utilisent tous deux des sondes HTTP sur
  `/health` avec un délai initial de 30 secondes ; la sonde de démarrage
  permet une large fenêtre de nouvelles tentatives (seuil d'échec par défaut de 30)
  pour les migrations du premier démarrage.

---

## 7. Stockage objet {#7-object-storage}

Vikunja stocke ses données dans PostgreSQL et ses fichiers joints sur le
système de fichiers local. `Vikunja_Common` ne déclare **aucun** bucket Cloud Storage
dédié (`storage_buckets = []`) ; à la place, il exporte `VIKUNJA_FILES_BASEPATH` depuis
`files_basepath` (par défaut `/data`), et chaque variante transmet son
propre montage durable — le partage NFS `nfs_mount_path` sur Cloud Run, la PVC
`stateful_pvc_mount_path` sur GKE. Sans cela, Vikunja écrirait dans le dossier
éphémère `/app/vikunja/files`.

---

Pour la configuration spécifique à Vikunja et destinée à l'utilisateur
(variables par groupe, sorties, et méthode pour explorer chaque service depuis la
Console et la CLI), consultez les guides de plateforme :
**[Vikunja_GKE](Vikunja_GKE.md)** et **[Vikunja_CloudRun](Vikunja_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Vikunja sur Google Cloud Run](Vikunja_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Vikunja sur GKE Autopilot](Vikunja_GKE.md) — cette configuration déployée sur GKE.
