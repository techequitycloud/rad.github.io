---
title: "OnlyOffice Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module OnlyOffice — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---
<!-- translated-from: docs/modules/OnlyOffice_Common.md @ 2ea88681 sha256:d874d0b0fdc8 -->

# OnlyOffice Common — Configuration partagée de l'application {#onlyoffice-common--shared-application-configuration}

`OnlyOffice_Common` est la **couche application partagée** pour ONLYOFFICE Document
Server. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique
à ONLYOFFICE sur laquelle s'appuient à la fois [OnlyOffice_GKE](OnlyOffice_GKE.md) et
[OnlyOffice_CloudRun](OnlyOffice_CloudRun.md), afin que les deux variantes de la plateforme
se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent
jamais directement cette couche — elle n'a pas d'entrées d'UI de déploiement propres — mais
comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans
la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement le Document Server, consultez les
guides de plateforme ([OnlyOffice_GKE](OnlyOffice_GKE.md),
[OnlyOffice_CloudRun](OnlyOffice_CloudRun.md)) et les guides du socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par OnlyOffice_Common | Où cela apparaît |
|---|---|---|
| Secret cryptographique | Génère un `JWT_SECRET` de 48 caractères et le stocke dans **Secret Manager** | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Construit un wrapper léger **FROM `onlyoffice/documentserver`** avec un point d'entrée cloud ; l'image en amont est mise en miroir dans Artifact Registry, puis reconstruite via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** comme moteur pris en charge (Document Server prend en charge PostgreSQL 12+ ; MySQL n'est pas pris en charge) | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Cache | Aucun. L'édition communautaire conserve son état d'édition en mémoire ; une adresse Redis est transmise mais non utilisée | §Redis dans les guides de plateforme |
| Stockage objet | Déclare un bucket **Cloud Storage** (suffixe `storage`) | Sortie `storage_buckets` |
| Paramètres de base | Définit l'environnement de base du Document Server : signature JWT, type de base de données, WOPI désactivé | Comportement de l'application dans les guides de plateforme |
| Sondes de santé | Fournit la sonde de démarrage/de vivacité/de disponibilité par défaut ciblant `/healthcheck` | §Observability dans les guides de plateforme |

---

## 2. Secret cryptographique dans Secret Manager {#2-cryptographic-secret-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini
en texte clair et ne doit jamais être modifié après le premier déploiement :

- **`JWT_SECRET`** — une chaîne aléatoire de 48 caractères (sans caractères spéciaux). ONLYOFFICE
  Document Server signe chaque requête d'API interne entre ses propres composants avec
  ce secret (`JWT_ENABLED = "true"`), et toute application hôte qui intègre
  l'éditeur (Nextcloud, ownCloud, Confluence, SharePoint, une intégration personnalisée) doit être
  configurée avec le **même** secret. Le générer une seule fois et l'épingler dans Secret
  Manager le maintient stable lors des redémarrages, des redéploiements et de chaque instance
  en cours d'exécution (reprend le modèle `SECRET_KEY_BASE` de Chatwoot). Le faire pivoter après que les
  intégrations ont été configurées rompt la relation de confiance entre le Document Server et
  chaque application hôte jusqu'à ce qu'elles soient toutes mises à jour avec la nouvelle valeur.

Le secret se nomme `secret-<resource-prefix>-onlyoffice-jwt-secret`. Récupérez-le
après le déploiement :

```bash
# List the JWT secret for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~onlyoffice-jwt-secret"

# Read the secret value (needed to configure the host application that embeds the editor):
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son
nom de secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Le Document Server nécessite **PostgreSQL** (12 ou version ultérieure) ; le module fixe
`database_type = POSTGRES_15`. MySQL et les autres moteurs ne sont pas pris en charge et sont
rejetés par une règle de validation au moment du plan. Lors du premier déploiement, un job
unique (`db-init`) s'exécute en utilisant `postgres:15-alpine` et effectue de manière idempotente les actions suivantes :

1. Résout l'hôte Cloud SQL — le répertoire de socket Unix du proxy d'authentification (Cloud Run) ou
   le sidecar proxy sur `127.0.0.1` (GKE), en se repliant sur l'IP privée de l'instance,
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour) le rôle de l'application avec `LOGIN CREATEDB` et le mot de passe
   généré,
4. Crée la base de données de l'application (dont le propriétaire est `postgres`, car le superutilisateur de Cloud SQL
   ne peut pas `SET ROLE` vers les rôles d'application),
5. Accorde tous les privilèges sur la base de données et le schéma `public` à l'utilisateur de l'application,
6. Signale au proxy d'authentification Cloud SQL de s'arrêter proprement afin que le pod du job se termine.

Le job **ne provisionne que le rôle, la base de données et les privilèges** — le Document Server
installe son propre schéma (toutes les tables) au premier démarrage, aucune étape de migration
n'est donc exécutée ici.
Le job peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs figurent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

`onlyoffice/documentserver` est une image Ubuntu lourde « tout-en-un » qui intègre
PostgreSQL, Redis, RabbitMQ (AMQP) et nginx sous `supervisord`. Ce module construit
un wrapper léger par-dessus et pointe le Document Server vers un PostgreSQL et un Redis
**externes**, laissant uniquement RabbitMQ en interne sur localhost :

- **Image de base** — `FROM onlyoffice/documentserver:<pinned>`. Étant donné que le socle
  injecte `APP_VERSION` dans les arguments de build et l'emporte lors de la fusion, le Dockerfile dérive
  son tag de base d'un argument de build `ONLYOFFICE_VERSION` spécifique à l'application à la place —
  un `application_version` de `latest` est épinglé à `9.3.1` au moment du build afin que le tag
  de base se résolve toujours.
- **Mise en miroir + reconstruction** — l'image Docker Hub en amont est mise en miroir dans Artifact
  Registry (`enable_image_mirroring = true`) puis reconstruite via Cloud Build en tant que
  wrapper (`image_source = "custom"`).
- **`cloud-entrypoint.sh`** s'exécute avant le lanceur en amont et mappe les
  variables injectées par le socle sur la propre convention du Document Server :
  - `DB_PWD` est défini à partir de `DB_PASSWORD`, et `DB_TYPE` est forcé à `postgres`
    (`DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER` correspondent déjà par leur nom) ; `DB_HOST` accepte
    directement le répertoire de socket Cloud SQL, ou se replie sur `DB_IP`.
  - `REDIS_SERVER_HOST` / `REDIS_SERVER_PORT` (et `REDIS_SERVER_PASS`) sont définis à partir de
    l'élément injecté `REDIS_HOST` / `REDIS_PORT` / `REDIS_AUTH`.
  - Il `exec` ensuite le lanceur en amont `/app/ds/run-document-server.sh`, qui
    installe le schéma au premier démarrage et lance nginx / docservice / converter sous
    `supervisord`.

L'image est basée sur Ubuntu et intègre `bash`, de sorte qu'un point d'entrée `#!/bin/bash`
s'exécute proprement (aucune greffe busybox n'est nécessaire).

- **Correctif au moment du build pour le contrôle de disponibilité en amont (spécifique à Cloud Run)** — le
  Dockerfile applique également un correctif `sed -i` sur `/app/ds/run-document-server.sh` lui-même, et pas seulement
  sur `cloud-entrypoint.sh`. Sur Cloud Run, `DB_HOST` est un **répertoire** de socket Unix
  du proxy d'authentification Cloud SQL (`/cloudsql/<instance>`) — la connexion à la base de données réelle
  l'accepte parfaitement (node-postgres et psql traitent tous deux un chemin de répertoire comme un hôte valide),
  mais le script en amont possède son propre contrôle de préparation préalable distinct, `waiting_for_connection()`,
  qui exécute inconditionnellement `nc -z "$DB_HOST" "$DB_PORT"`. `nc` ne peut pas résoudre un
  chemin de système de fichiers en tant qu'hôte TCP, donc sans ce correctif, cela tourne en boucle indéfiniment — répétant
  `Waiting for connection to the /cloudsql/... host on port 5432` dans les logs — et le
  conteneur n'atteint jamais l'état Ready. Le mécanisme `sed -i` du Dockerfile réécrit le contrôle pour
  court-circuiter avec succès lorsque `$1` est un répertoire existant (le montage du socket) ;
  les hôtes TCP réels (le sidecar proxy `127.0.0.1` de GKE, ou tout nom d'hôte/IP) passent toujours par
  la vérification `nc` d'origine sans modification, de sorte que GKE n'est pas affecté. Une assertion `grep -q`
  immédiatement après `sed` fait échouer bruyamment Cloud Build si une future
  mise à jour de `ONLYOFFICE_VERSION` modifie la formulation du script en amont — si cela se produit un jour,
  la correction consiste à mettre à jour le motif `sed` dans
  `modules/OnlyOffice_Common/scripts/Dockerfile` pour correspondre à la nouvelle formulation.

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

`OnlyOffice_Common` établit l'environnement de base du Document Server afin que
l'application démarre correctement au premier lancement :

`rad-release.sh` consigne la version du Document Server dans la table `rad_release` de la base de données du site. L'image supprime
ses tables dès qu'un fichier sur le propre disque du conteneur ne mentionne pas la version en cours d'exécution, ce qui était le cas dans chaque nouveau
conteneur. Le Dockerfile modifie deux lignes de `run-document-server.sh`, de sorte que les tables ne sont recréées qu'après un réel
changement de version ; le build s'arrête si ces lignes ne sont pas trouvées.

- **Type de base de données** — `DB_TYPE = "postgres"`.
- **Signature JWT** — `JWT_ENABLED = "true"`, `JWT_HEADER = "Authorization"`,
  `JWT_IN_BODY = "true"` ; le secret lui-même (`JWT_SECRET`) est injecté depuis Secret
  Manager. Cela signe tous les appels d'API internes et correspond au même jeton que l'application
  hôte doit présenter.
- **WOPI** — `WOPI_ENABLED = "false"` (le protocole WOPI est désactivé lors d'un déploiement nu ;
  activez-le via `environment_variables` uniquement lors de l'intégration avec un hôte WOPI tel que
  SharePoint).
- **Port** — le conteneur écoute sur le **port 80** (nginx à l'intérieur de l'image).

Les opérateurs peuvent superposer des paramètres supplémentaires via l'entrée `environment_variables`
de la plateforme ; ils sont fusionnés par-dessus ces valeurs par défaut.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent **`/healthcheck`** — l'endpoint du Document Server qui
ne renvoie `true` que lorsque nginx et les services de documents sont opérationnels et que la base de données est
joignable. L'image étant lourde (Postgres/Redis/RabbitMQ/nginx groupés sous
`supervisord`) et lente à devenir prête, la marge de temps pour le démarrage est délibérément généreuse :

- **Sonde de démarrage (startup probe)** — HTTP `/healthcheck`, délai initial de 90 secondes, période de 15 secondes,
  40 échecs autorisés (soit environ 10 minutes de marge pour le premier démarrage et l'installation du schéma).
- **Sonde de vivacité (liveness probe)** — HTTP `/healthcheck`, délai initial de 120 secondes, période de 30 secondes.
- **Sonde de disponibilité (readiness)** — HTTP `/healthcheck`, délai initial de 30 secondes, période de 10 secondes.

Pointer une sonde vers n'empêche quel chemin qui n'est pas publiquement accessible empêcherait la
révision ou le pod de devenir Ready même après le démarrage de l'app — `/healthcheck` est
servi sans authentification et constitue la cible correcte.

---

## 7. Stockage objet {#7-object-storage}

Un bucket **Cloud Storage** dédié (déclaré avec le suffixe de nom `storage`) est
déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la
charge de travail. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

Sur GKE, le répertoire de données propre du Document Server est en outre adossé à un PVC de type bloc
et à un montage NFS partagé — consultez [OnlyOffice_GKE](OnlyOffice_GKE.md) pour le modèle de
persistance.

---

Pour la configuration spécifique à ONLYOFFICE et orientée utilisateur (variables par groupe, sorties
et instructions pour explorer chaque service depuis la Console et la CLI), consultez les guides de
plateforme : **[OnlyOffice_GKE](OnlyOffice_GKE.md)** et
**[OnlyOffice_CloudRun](OnlyOffice_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [OnlyOffice sur Google Cloud Run](OnlyOffice_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [OnlyOffice sur GKE Autopilot](OnlyOffice_GKE.md) — cette configuration déployée sur GKE.
