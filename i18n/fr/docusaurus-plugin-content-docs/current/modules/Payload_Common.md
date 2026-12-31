---
title: "Payload Common — Configuration applicative partagée"
description: "Référence de configuration partagée pour le module Payload CMS — paramètres au niveau de l'application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Payload_Common.md @ 2ea88681 sha256:339e37e0e90d -->

# Payload Common — Configuration applicative partagée {#payload-common--shared-application-configuration}

`Payload_Common` est la **couche applicative partagée** pour Payload CMS. Elle n'est
pas déployée seule ; elle fournit plutôt la configuration spécifique à Payload sur laquelle reposent
[Payload_GKE](Payload_GKE.md) et
[Payload_CloudRun](Payload_CloudRun.md), afin que les deux variantes de plateforme
se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais cette couche
directement — elle n'a pas d'entrées d'UI de déploiement qui lui soient propres —, mais comprendre ce qu'elle
fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Payload, consultez les
guides de plateforme ([Payload_GKE](Payload_GKE.md),
[Payload_CloudRun](Payload_CloudRun.md)) et les guides de socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Payload_Common | Où cela apparaît |
|---|---|---|
| Secret | Génère `PAYLOAD_SECRET` (chaîne aléatoire de 32 caractères) et le stocke dans **Secret Manager** | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Premier mot de passe administrateur | Génère le premier mot de passe de `admin@example.com` et le stocke dans **Secret Manager** | Sortie `admin_password_secret_id` |
| Image de conteneur | Build une véritable application de démarrage Payload à partir du code source via Cloud Build — il n'y a **pas d'image amont** à empaqueter | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme le seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit deux jobs séquentiels de premier déploiement : `db-init` (création du rôle et de la base de données) et `payload-migrate` (migration du schéma via la CLI `payload`, puis le premier administrateur) | Sortie `initialization_jobs` |
| Stockage objet | Un bucket `media` (sortie `storage_buckets`) et un montage GFS Fuse par défaut de celui-ci sur `/app/media` (`config.gcs_volumes`) | §Object storage ci-dessous |
| Paramètres principaux | Définit le port du conteneur (3000), le nom/utilisateur de la base de données, les limites de ressources | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `/admin` | §Observability dans les guides de plateforme |

---

## 2. Image de conteneur : build à partir du code source, et non empaquetage d'une image fournisseur {#2-container-image-building-from-source-not-wrapping-a-vendor-image}

Payload n'a **pas d'image Docker officielle en amont** — ce qui a été vérifié par rapport à la propre
documentation de Payload, qui ne fournit que des exemples de Dockerfiles destinés à être adaptés dans un vrai projet.
Chaque autre couche applicative de ce catalogue empaquete une image fournisseur extractible ; `Payload_Common`
effectue plutôt le build d'une application réelle et vérifiée localement à partir du code source
(`image_source = "custom"`, `container_image = ""`) :

- **`scripts/`** est une véritable application Next.js/Payload compilable — un modèle vide
  généré avec la CLI officielle `create-payload-app`, configuré avec l'**adaptateur PostgreSQL**
  (`@payloadcms/db-postgres`) au lieu de l'adaptateur MongoDB par défaut de Payload, pour correspondre
  au provisionnement standard Cloud SQL Postgres de ce catalogue. Elle intègre **Next.js 16, Payload
  3.86.0, React 19, sur Node 22**.
- **`scripts/Dockerfile`** est un build multi-stage (`deps` → `builder` → `runner`) qui corrige deux
  bugs réels trouvés dans le modèle/Dockerfile officiel lors du build de ce module :
  1. Le fichier `next.config.ts` généré ne définit pas `output: 'standalone'` par défaut, malgré le
     fait que le Dockerfile officiel suppose que la sortie du build standalone existe.
  2. `npm ci` échoue avec des erreurs de cohérence de fichier de verrouillage (lockfile) lorsque celui-ci a été généré sur macOS mais que
     le build s'exécute sur Linux/alpine — le Dockerfile utilise `npm install` à la place.
  Troisième correction : le modèle vide ne fournit aucun répertoire `public/`, mais l'étape runner `COPY
  --from=builder /app/public` en attend un inconditionnellement — l'étape builder exécute `mkdir -p
  public` au préalable.
- L'étape runner conserve **deux copies** de l'application : la sortie Next.js **standalone**
  allégée (suffisante pour servir le trafic HTTP) et une seconde copie complète de `node_modules` + `src/` sous
  `/app/cli`, utilisée exclusivement par le job d'initialisation `payload-migrate`, qui a besoin de la CLI Payload et
  de son chargeur TypeScript (`tsx`) — aucun des deux n'étant inclus dans la trace standalone.

Inspecter les builds récents :

```bash
gcloud builds list --project "$PROJECT" --limit=10
gcloud builds log <build-id> --project "$PROJECT"
```

---

## 3. Secrets dans Secret Manager {#3-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais définis en
clair :

- **`PAYLOAD_SECRET`** — une chaîne aléatoire alphanumérique de 32 caractères. Payload la lit en tant
  que `process.env.PAYLOAD_SECRET` dans `payload.config.ts` pour signer ses propres jetons de session/authentification.
  La faire pivoter après le premier démarrage invalide chaque session active, obligeant tous les utilisateurs à se reconnecter : ne la faites pas pivoter à la légère.
- **Premier mot de passe administrateur** — le premier mot de passe de `admin@example.com`. Seul le
  job `payload-migrate` le reçoit, en tant que `ADMIN_PASSWORD`. La sortie `admin_password_secret_id`
  nomme le secret ; les guides de plateforme le renvoient sous le nom de `admin_password_secret`.

Récupérer les secrets après le déploiement :

```bash
# List the secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~-secret OR name~admin-password"

# Read the secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est
indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`). Consultez
[App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

Une ressource `time_sleep` de 30 secondes garantit que la réplication de Secret Manager est terminée avant que le service
ou les pods n'essaient de lire `PAYLOAD_SECRET`.

---

## 4. Moteur de base de données et bootstrap {#4-database-engine-and-bootstrap}

Payload requiert **PostgreSQL** ; le moteur est fixé à `POSTGRES_15`. Contrairement à de nombreuses applications de ce
catalogue, l'adaptateur Postgres de Payload ne crée **pas** son schéma au démarrage en production —
vérifié localement : le démarrage du serveur compilé sur une base de données neuve et vide a créé zéro table.
Le schéma n'apparaît que via `payload migrate`, qui nécessite un fichier de migration déjà généré et intégré
dans l'image (`src/migrations/*.ts`, généré une fois via `payload migrate:create` et
commité).

Deux jobs séquentiels s'exécutent par défaut :

1. **`db-init`** (`postgres:15-alpine`) — se connecte via la socket Unix Cloud SQL Auth Proxy
   et crée de manière idempotente le rôle et la base de données de l'application.
2. **`payload-migrate`** (`depends_on_jobs = ["db-init"]`, utilise l'image de l'application déployée
   elle-même) — exécute `./node_modules/.bin/payload migrate` à partir de la copie `/app/cli` de l'arbre complet
   des dépendances et du code source. Il exécute ensuite `src/create-admin.ts`, qui crée l'administrateur
   `admin@example.com` uniquement si Payload n'a aucun utilisateur. À la fin, il signale au sidecar Cloud SQL Auth Proxy
   de s'arrêter (`quitquitquit` sur Cloud Run, `http://localhost:9091/quitquitquit` sur
   le sidecar natif de GKE).

Le job peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes par défaut ciblent **`/admin`** — la propre route d'interface d'administration de Payload, qui renvoie un
code `200` non authentifié (elle sert le formulaire de connexion) une fois que le serveur Node.js et
la connexion à la base de données sont prêts. Les routes d'API REST/GraphQL réelles de Payload nécessitent une authentification et renverraient
401/403 pour une sonde ; la racine `/` renvoie également `200` mais dépend du contenu de l'application, ce qui fait de `/admin` le
choix le plus stable.

- Sonde de démarrage **Cloud Run** : HTTP `/admin`, délai initial de 20s, période de 10s, 10 essais (valeurs
  `Payload_CloudRun` par défaut — voir son Guide de configuration pour les chiffres exacts en vigueur).
- Sonde de démarrage **GKE** : HTTP `/admin`, délai initial de 30s (valeurs `Payload_GKE` par défaut).

Prévoyez plusieurs minutes lors du premier démarrage pour que le job `payload-migrate` termine la configuration du schéma avant
que le service ne soit prêt à servir du contenu réel.

---

## 6. Stockage objet {#6-object-storage}

La sortie `storage_buckets` demande au module de plateforme un bucket avec le suffixe `media`,
nommé `gcs-<application_name><prefix>-media`. `config.gcs_volumes` le monte sur `/app/media`,
où l'application de démarrage intégrée écrit les fichiers téléchargés, afin que les médias importés survivent à un redémarrage ou un redéploiement sur
Cloud Run et sur GKE :

```bash
gcloud storage buckets list --project "$PROJECT"   # lists the bucket ending in -media
```

Testé sur de vrais sites sur les deux plateformes le 25 décembre 2026 : avec l'ancien code, le fichier avait disparu
après un redémarrage ; avec le nouveau code, il était toujours présent, identique, après un redémarrage et après un
nouvel apply.

- L'entrée `gcs_volumes` est ajoutée au montage par défaut. Le montage par défaut est omis uniquement
  lorsqu'un autre élément est déjà présent sur `/app/media` : une entrée `gcs_volumes` avec ce chemin, ou un
  chemin dans `other_mount_paths` (le module de plateforme transmet le chemin NFS et, sur GKE, le
  chemin du disque persistant lorsqu'ils sont activés). Les fichiers téléchargés se trouvent alors sur ce montage. Vérifié dans
  un plan, et non sur un site en cours d'exécution.
- `enable_gcs_storage` dans les modules de plateforme n'est toujours pas transmis et n'a aucun effet.
- Les sauvegardes ne couvrent que PostgreSQL. Les médias se trouvent dans le bucket, pas dans l'archive de sauvegarde.
- **Sites existants :** les fichiers téléchargés avant cette mise à jour se trouvent à l'intérieur du conteneur. Ils sont perdus
  lorsque la mise à jour remplace le conteneur, et rien ne les copie vers le bucket. Téléchargez-les
  avant d'effectuer la mise à jour.

---

Pour la configuration spécifique à Payload et orientée utilisateur (variables par groupe, sorties et méthodes pour
explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[Payload_GKE](Payload_GKE.md)** et **[Payload_CloudRun](Payload_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Payload CMS sur Google Cloud Run](Payload_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Payload CMS sur GKE Autopilot](Payload_GKE.md) — cette configuration déployée sur GKE.
