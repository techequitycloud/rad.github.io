---
title: "Strapi Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Strapi — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Strapi_Common.md @ 2ea88681 sha256:dd346c8b67b9 -->

# Strapi Common — Configuration d'application partagée {#strapi-common--shared-application-configuration}

`Strapi_Common` est la **couche application partagée** pour Strapi. Elle n'est pas déployée seule ; à la place, elle fournit la configuration spécifique à Strapi sur laquelle s'appuient à la fois [Strapi_GKE](Strapi_GKE.md) et [Strapi_CloudRun](Strapi_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'UI de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Strapi, consultez les guides de plateforme ([Strapi_GKE](Strapi_GKE.md), [Strapi_CloudRun](Strapi_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Strapi_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère et stocke six secrets Strapi dans **Secret Manager** | Injectés automatiquement en tant que variables d'environnement à l'exécution |
| Image de conteneur | Définit un build Node.js 24 en deux étapes (`node:24-alpine`) avec le panneau d'administration Strapi pré-compilé | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme moteur requis | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier apply qui crée la base de données, l'utilisateur et les privilèges (y compris `CREATEDB`) | Sortie `initialization_jobs` |
| Stockage objets | Déclare le bucket d'imports **Cloud Storage** (suffixe `strapi-uploads`) | Sortie `storage_buckets` |
| Paramètres principaux | Définit `NODE_ENV = "production"`, le port Strapi, la configuration du proxy et les variables d'environnement Redis optionnelles | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la configuration par défaut des sondes de démarrage (`/_health`, délai de 30 secondes, seuil d'échec de 30) et de vivacité (`/_health`, délai de 15 secondes) | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Strapi nécessite cinq valeurs cryptographiques distinctes qui doivent rester stables lors des redémarrages, des événements de mise à l'échelle et des mises à niveau de version. Ces cinq valeurs sont générées automatiquement lors du premier apply et stockées dans Secret Manager — elles ne sont jamais définies en clair.

| Secret (variable d'environnement) | Objectif |
|---|---|
| `APP_KEYS` | Quatre clés de 32 caractères (séparées par des virgules) qui signent les cookies de session Strapi |
| `ADMIN_JWT_SECRET` | Signe les tokens JWT du panneau d'administration |
| `JWT_SECRET` | Signe les tokens JWT de l'API destinés aux utilisateurs |
| `ADMIN_PASSWORD` | Premier mot de passe du super administrateur `admin@example.com`. Ne peut être lu tant que Strapi n'a pas d'administrateur |
| `API_TOKEN_SALT` | Hache les tokens API générés |
| `TRANSFER_TOKEN_SALT` | Hache les tokens de transfert de données |
| `ENCRYPTION_KEY` | Chiffre les tokens API afin que le panneau d'administration puisse les afficher à nouveau |

Récupérer un secret après le déploiement :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~strapi"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

**Ces secrets ne doivent jamais être pivotés ou régénérés après le premier apply.** Modifier l'un d'entre eux invalide immédiatement toutes les sessions utilisateur actives et tous les tokens API — chaque utilisateur connecté est déconnecté et chaque intégration API échoue avec des erreurs 401 tant que les tokens ne sont pas régénérés par tous les consommateurs. Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Strapi nécessite **PostgreSQL** ; le moteur est figé et MySQL n'est pas pris en charge. Lors du premier déploiement, un job unique `db-init` se connecte à Cloud SQL via l'Auth Proxy et, de manière idempotente :

1. Attend que PostgreSQL accepte les connexions (test de connexion complet, pas seulement un ping).
2. Crée l'utilisateur de l'application avec le mot de passe généré (ou met à jour le mot de passe si l'utilisateur existe déjà).
3. Accorde le privilège `CREATEDB` — requis par le système de migration de Strapi basé sur Knex, qui crée et supprime des bases de données lors de certaines opérations.
4. Crée la base de données de l'application possédée par l'utilisateur de l'application (ou l'adopte si elle existe déjà).
5. Accorde tous les privilèges sur la base de données et son schéma public.
6. Signale au conteneur secondaire (sidecar) Cloud SQL Auth Proxy de s'arrêter proprement.

Le job peut être relancé en toute sécurité. Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Paramètres principaux de l'application {#4-core-application-settings}

`Strapi_Common` établit l'environnement Strapi de base :

- **Environnement Node** — `NODE_ENV = "production"` afin que Strapi serve les assets compilés et désactive les middlewares réservés au développement.
- **Port du conteneur** — Le serveur HTTP de Strapi écoute sur le port 1337 par défaut. La variante Cloud Run remplace cette valeur par 8080 pour s'aligner sur le port standard de Cloud Run.
- **Confiance du proxy (Proxy trust)** — `TRUSTED_PROXY_HOPS` indique combien d'entrées à la fin de `X-Forwarded-For` ont été écrites par Google. Strapi n'utilise que celles-ci pour reconnaître un visiteur, car le visiteur peut écrire les entrées qui les précèdent et pourrait autrement contourner la limite de connexion. Les modules de plateforme le configurent : 1 sur une URL Cloud Run, 2 derrière l'équilibreur de charge Cloud Run ou la passerelle GKE, et 0 sur un LoadBalancer GKE standard, où Strapi ignore les en-têtes transférés. Avec Cloud Deploy, seule la dernière étape compte pour 2, car les autres étapes conservent une adresse publique. Si vous placez votre propre proxy en amont, définissez le bon nombre dans `environment_variables`.
- **Fournisseur de stockage GCS** — `config/plugins.js` détecte `GCS_BUCKET_NAME` et active automatiquement `@strapi-community/strapi-provider-upload-google-cloud-storage`. `GCS_BUCKET_NAME` et `GCS_BASE_URL` sont injectés par les modules de plateforme.
- **Distribution d'e-mails (optionnel)** — si `SMTP_HOST` est défini dans `environment_variables`, `config/plugins.js` active automatiquement le fournisseur d'e-mails `nodemailer`.
- **Redis (optionnel)** — lorsque `enable_redis = true`, `ENABLE_REDIS`, `REDIS_HOST`, `REDIS_PORT` et `REDIS_PASSWORD` sont injectés. Si `redis_host` est laissé vide et que NFS est activé, l'IP de l'hôte NFS est résolue au démarrage du conteneur via `strapi-entrypoint.sh`. Le plugin Redis se base sur le fait que `REDIS_HOST` est défini plutôt que sur `ENABLE_REDIS`.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes par défaut ciblent l'endpoint `/_health` de Strapi, qui répond par un code HTTP 204 une fois que Strapi a démarré. Chaque module wrapper définit ses propres valeurs :

- **Cloud Run** utilise `/_health` pour les deux sondes.
- **GKE** utilise `/_health` pour la sonde de démarrage et `/admin` pour la sonde de vivacité, la sonde de disponibilité (readiness) et le test de disponibilité de l'équilibreur de charge, car l'équilibreur de charge n'accepte qu'un code 200.

---

## 6. Stockage objets {#6-object-storage}

Un bucket **Cloud Storage** dédié portant le suffixe `strapi-uploads` est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. `GCS_BUCKET_NAME` et `GCS_BASE_URL` sont injectés automatiquement par les modules de plateforme, connectant la médiathèque de Strapi à ce bucket sans aucune configuration manuelle. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

## 7. Image de conteneur {#7-container-image}

`Strapi_Common` définit un build en deux étapes sur `node:24-alpine` :

- **Étape de build** — installe toutes les dépendances npm, compile le panneau d'administration Strapi (`npm run build`) et produit les artefacts de build.
- **Étape d'exécution** — copie le projet compilé, crée le répertoire `public/uploads` et s'exécute en tant qu'utilisateur `node` avec `tini` comme PID 1.

La version de Strapi est définie par l'argument de build `STRAPI_VERSION`, qui provient de `application_version`. Le script `strapi-entrypoint.sh` résout le paramètre de substitution `$(NFS_SERVER_IP)` dans `REDIS_HOST` avant de démarrer Strapi.

---

Pour la configuration spécifique à Strapi et destinée à l'utilisateur (variables par groupe, sorties et méthodes pour explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Strapi_GKE](Strapi_GKE.md)** et **[Strapi_CloudRun](Strapi_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Strapi sur Google Cloud Run](Strapi_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Strapi sur GKE Autopilot](Strapi_GKE.md) — cette configuration déployée sur GKE.
