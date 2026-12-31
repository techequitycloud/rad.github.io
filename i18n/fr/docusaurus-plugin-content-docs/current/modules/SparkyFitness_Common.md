---
title: "SparkyFitness Common — Configuration applicative partagée"
description: "Référence de configuration partagée pour le module SparkyFitness — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/SparkyFitness_Common.md @ 2ea88681 sha256:785f3980e08e -->

# SparkyFitness Common — Configuration applicative partagée {#sparkyfitness-common--shared-application-configuration}

`SparkyFitness_Common` est la **couche application partagée** pour SparkyFitness. Elle n'est
pas déployée seule ; à la place, elle fournit la configuration spécifique à SparkyFitness
sur laquelle reposent [SparkyFitness_GKE](SparkyFitness_GKE.md) et
[SparkyFitness_CloudRun](SparkyFitness_CloudRun.md), afin que les deux variantes de
plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux
ne configurent jamais cette couche directement — elle ne possède aucune entrée d'UI de
déploiement qui lui soit propre — mais comprendre ce qu'elle fournit permet d'expliquer les
valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement SparkyFitness, consultez les
guides de plateforme ([SparkyFitness_GKE](SparkyFitness_GKE.md),
[SparkyFitness_CloudRun](SparkyFitness_CloudRun.md)) et les guides du socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par SparkyFitness_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `SPARKY_FITNESS_API_ENCRYPTION_KEY` (hexadécimal de 64 caractères), `BETTER_AUTH_SECRET` et `SPARKY_FITNESS_APP_DB_PASSWORD`, tous stockés dans **Secret Manager** | Injecté automatiquement ; récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Build personnalisé léger (`image_source = "custom"`) DEpuis l'image officielle `codewithcj/sparkyfitness_server`, appliquant un correctif sur ses trois constructeurs `pg.Pool` pour activer le SSL — aucun wrapper de point d'entrée | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme le seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job de premier déploiement (`db-init`) qui crée uniquement le rôle admin et la base de données | Sortie `initialization_jobs` |
| Paramètres principaux | Définit l'environnement backend de base : niveau de journalisation, fuseau horaire, CORS, bootstrap admin, désactivation des inscriptions, SMTP | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant HTTP `GET /api/health` sur le port 3010 | § Observabilité dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Trois secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont
jamais définis en texte clair et (pour deux d'entre eux) ne doivent jamais être modifiés
après la première utilisation :

- **`SPARKY_FITNESS_API_ENCRYPTION_KEY`** — une chaîne hexadécimale de 64 caractères (`random_id`,
  32 octets) correspondant au format documenté `openssl rand -hex 32` en amont. Chiffre
  les identifiants de source de données externe stockés. Une rotation après la première
  connexion les invalide définitivement.
- **`BETTER_AUTH_SECRET`** — signe les sessions et chiffre les données 2FA/TOTP. Une
  rotation après que les utilisateurs ont activé l'authentification à deux facteurs les
  bloque.
- **`SPARKY_FITNESS_APP_DB_PASSWORD`** — le mot de passe pour le rôle de base de données
  d'exécution à privilèges limités (`app_db_user`). Contrairement aux deux secrets
  ci-dessus, celui-ci peut être modifié en toute sécurité à tout moment — le backend
  resynchronise le mot de passe du rôle à partir de ce secret lors de son prochain
  redémarrage, car il auto-répare le rôle à chaque démarrage.

Récupérez les secrets après le déploiement :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~sparkyfitness"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de base de données pour le rôle **admin** (`db_user`) est généré et
géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de
déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour
le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

SparkyFitness nécessite **PostgreSQL 15** ; le moteur est figé et aucun autre moteur
n'est pris en charge. Lors du premier déploiement, un job unique (`db-init`) s'exécute en
utilisant `postgres:15-alpine` et de manière idempotente :

1. Attend que PostgreSQL soit joignable (via le proxy d'authentification Cloud SQL),
2. Crée (ou met à jour) le rôle **admin** (`db_user`) avec le mot de passe généré,
3. Crée (ou reconfigure) la base de données (`db_name`) avec ce rôle comme propriétaire,
4. Accorde tous les privilèges sur la base de données et le schéma public,
5. Signale au proxy d'authentification Cloud SQL de s'arrêter proprement (GKE uniquement).

Contrairement à la plupart des modules Common de ce catalogue, il n'y a **pas de second
job de migration**. Le propre backend de SparkyFitness exécute ses migrations de schéma et,
séparément, **auto-répare un second rôle PostgreSQL à privilèges limités** (`app_db_user`) en
utilisant les identifiants du rôle admin — à chaque démarrage de conteneur, et pas seulement
au premier. Il s'agit du propre modèle de moindre privilège documenté en amont : `db_user`
est décrit comme le « super utilisateur pour l'initialisation et les migrations de la base
de données », tandis que `app_db_user` est « l'utilisateur de la base de données de l'application
avec des privilèges limités ».

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs figurent dans les sorties de
déploiement de la plateforme.

---

## 4. Image de conteneur (correctif SSL léger, pas de wrapper de point d'entrée) {#4-container-image-thin-ssl-patch-no-entrypoint-wrapper}

L'image du frontend (`codewithcj/sparkyfitness`) est utilisée **exactement telle qu'elle est
publiée** en amont. Le backend (`codewithcj/sparkyfitness_server`) est un **build personnalisé léger**
(`image_source = "custom"`, argument de build `SPARKYFITNESS_SERVER_VERSION`) dont le seul changement
est un correctif `sed` ajoutant une option `ssl` aux trois
constructeurs `pg.Pool` dans `db/poolManager.ts` et `auth.ts` — l'application
ne possède pas de bascule SSL par variable d'environnement, et Cloud SQL rejette la
connexion TCP non chiffrée sur IP privée que Cloud Run transmet au backend. Le SSL est
appliqué uniquement lorsque l'hôte résolu n'est pas une boucle locale (loopback), de
sorte que la connexion sidecar cloud-sql-proxy de GKE, déjà terminée en TLS, n'est pas
touchée. Aucune image n'a besoin d'un **wrapper de point d'entrée**, car :

- Le backend lit déjà des variables d'environnement discrètes et de format standard
  (`SPARKY_FITNESS_DB_HOST`/`_PORT`/`_NAME`/`_USER`/`_PASSWORD`), que le Socle peut
  injecter directement via son mécanisme de renommage `db_*_env_var_name` — aucune couche de
  traduction par script shell n'est nécessaire, contrairement aux applications dont les
  noms de variables d'environnement natifs diffèrent de la convention `DB_*` du Socle.
- Le point d'entrée nginx du frontend lit `SPARKY_FITNESS_SERVER_HOST` / `SPARKY_FITNESS_SERVER_PORT`
  directement pour `envsubst` sa propre configuration nginx — là encore, aucun
  wrapper n'est nécessaire, seules les bonnes valeurs fournies par le fichier de câblage
  de chaque variante de plateforme sont requises (consultez
  [SparkyFitness_CloudRun](SparkyFitness_CloudRun.md) et
  [SparkyFitness_GKE](SparkyFitness_GKE.md) pour savoir en quoi ces valeurs diffèrent
  selon la plateforme).

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`SparkyFitness_Common` établit l'environnement backend de base afin que l'application démarre
correctement lors du premier démarrage :

- **Environnement** — `NODE_ENV = "production"`.
- **Journaux** — `SPARKY_FITNESS_LOG_LEVEL` (par défaut `ERROR`).
- **Fuseau horaire** — `TZ` (par défaut `Etc/UTC`).
- **CORS** — `ALLOW_PRIVATE_NETWORK_CORS = "false"` par défaut ; `SPARKY_FITNESS_FRONTEND_URL` est défini par
  plateforme sur l'URL calculée du frontend (jamais un espace réservé à l'exécution —
  Cloud Run / GKE n'interpole pas `$(VAR)` dans les valeurs d'environnement, il doit
  donc s'agir d'une vraie chaîne connue au moment de la planification).
- **Premier administrateur** — créé par le script de démarrage sur un site sans aucun
  compte (`admin_email`, mot de passe généré dans Secret Manager), avant que le serveur web
  ne démarre.
- **Inscription** — `registration` (par défaut `auto`) : fermée sur un nouveau site,
  inchangée sur un site existant. Le script de démarrage définit `SPARKY_FITNESS_DISABLE_SIGNUP` à partir de
  celle-ci.
- **SMTP** — désactivé par défaut ; lorsque `smtp_enabled = true`, tous les champs `SPARKY_FITNESS_EMAIL_*`
  sont définis ensemble (hôte/port/sécurisé/utilisateur/expéditeur) — le mot de passe
  (`SPARKY_FITNESS_EMAIL_PASS`) n'est délibérément PAS défini ici ; fournissez-le via le paramètre
  `secret_environment_variables` de la variante de plateforme.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `GET /api/health` sur le port 3010 — confirmé directement par la
directive `HEALTHCHECK` du Dockerfile du backend (`CMD curl -f http://127.0.0.1:3010/api/health`), et non déduit ou deviné.

- **Cloud Run** applique cette sonde au sidecar `additional_containers` du backend via son
  câblage `startup_tcp_port`/`inherit_app_env` ; le conteneur principal (frontend) reçoit une sonde TCP
  simple distincte.
- **GKE** applique cette sonde directement au backend, puisqu'il s'agit de l'application
  principale à cet endroit.

---

Pour la configuration spécifique à SparkyFitness et orientée utilisateur (variables par
groupe, sorties et instructions pour explorer chaque service depuis la console et la CLI),
consultez les guides de plateforme : **[SparkyFitness_GKE](SparkyFitness_GKE.md)** et
**[SparkyFitness_CloudRun](SparkyFitness_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [SparkyFitness sur Google Cloud Run](SparkyFitness_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [SparkyFitness sur GKE Autopilot](SparkyFitness_GKE.md) — cette configuration déployée sur GKE.
