---
title: "GlitchTip Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module GlitchTip — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/GlitchTip_Common.md @ 2ea88681 sha256:f06dcb437453 -->

# GlitchTip Common — Configuration d'application partagée {#glitchtip-common--shared-application-configuration}

`GlitchTip_Common` est la **couche application partagée** pour GlitchTip. Elle n'est pas
déployée de manière autonome ; elle fournit plutôt la configuration spécifique à GlitchTip sur laquelle
s'appuient à la fois [GlitchTip_GKE](GlitchTip_GKE.md) et [GlitchTip_CloudRun](GlitchTip_CloudRun.md),
afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux
ne configurent jamais directement cette couche — elle ne possède aucune entrée d'UI de déploiement propre —
mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la
documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement GlitchTip, consultez les guides de plateforme
([GlitchTip_GKE](GlitchTip_GKE.md), [GlitchTip_CloudRun](GlitchTip_CloudRun.md))
et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

GlitchTip est une plateforme open-source de **suivi des erreurs et de surveillance des performances**
compatible Sentry (Django/Python). Vos applications envoient des événements à l'endpoint d'ingestion
de protocole Sentry de GlitchTip ; GlitchTip les stocke, les regroupe et émet des alertes.

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par GlitchTip_Common | Où cela se manifeste |
|---|---|---|
| Secrets cryptographiques | Génère le `SECRET_KEY` Django (50 caractères) et le mot de passe superutilisateur initial (24 caractères) et les stocke dans **Secret Manager** | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe l'image officielle `glitchtip/glitchtip:<version>` (par défaut `latest`) avec un entrypoint cloud ; build via Cloud Build | Sortie `container_image` du déploiement de plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit deux jobs de premier déploiement (`db-init`, `glitchtip-migrate`) qui créent la base de données et l'utilisateur, exécutent les migrations Django et créent le superutilisateur | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket de données **Cloud Storage** (suffixe `storage`) | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement de base de GlitchTip : `SERVER_ROLE=all_in_one`, état d'inscription, rétention des événements, Valkey/Redis désactivé | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit un `readiness_probe` (`/_health/`) dans sa sortie `config` qu'aucun module socle ne consomme (configuration morte) ; les sondes de démarrage et de vivacité réelles proviennent de variables au niveau de la variante qui remplacent la valeur par défaut `/_health/` de cette couche par `/` | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais
définis en texte clair :

- **`SECRET_KEY`** — une chaîne aléatoire de 50 caractères générée une seule fois et stockée sous
  `secret-<prefix>-<app>-secret-key`. GlitchTip (Django) l'utilise pour signer les sessions et
  les cookies. Il est injecté dans le conteneur en cours d'exécution en tant que variable d'environnement
  `SECRET_KEY`. Le faire pivoter après le premier démarrage invalide toutes les sessions actives,
  obligeant chaque utilisateur à se reconnecter.
- **Mot de passe superutilisateur** — une chaîne aléatoire de 24 caractères stockée sous
  `secret-<prefix>-<app>-superuser-password`. Il n'est **pas** injecté dans le service en
  cours d'exécution ; à la place, le job `glitchtip-migrate` le lit pour créer le compte
  administrateur/propriétaire initial (`SUPERUSER_EMAIL`, par défaut `admin@example.com`)
  afin que l'instance possède un propriétaire sans ouvrir l'inscription en libre-service.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~secret-key OR name~superuser-password"

# Read the initial admin password:
gcloud secrets versions access latest --secret=<superuser-password-secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son
nom de secret est indiqué dans les sorties du déploiement de plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

GlitchTip nécessite **PostgreSQL 15** ; le moteur est fixe et MySQL ou d'autres moteurs
ne sont pas pris en charge. GlitchTip lit un unique `DATABASE_URL`, mais le mot de passe
de la base de données est une valeur Secret Manager d'exécution qui ne peut pas être interpolée dans une URL au moment du plan (plan-time).
Par conséquent, l'entrypoint cloud du conteneur compose `DATABASE_URL` à partir des variables `DB_*`
injectées au moment de l'exécution (runtime).

Deux jobs uniques s'exécutent lors du premier déploiement :

1. **`db-init`** (`postgres:15-alpine`) de manière idempotente :
   - Détecte la socket / loopback du Cloud SQL Auth Proxy et attend PostgreSQL,
   - Crée (ou met à jour) le rôle applicatif avec `LOGIN CREATEDB` et le mot de passe
     généré,
   - Crée la base de données applicative (possédée par `postgres` ; Cloud SQL ne peut pas `SET ROLE`
     aux rôles applicatifs),
   - Accorde tous les privilèges sur la base de données et le schéma public et redéfinit la propriété `public`
     au rôle applicatif (Postgres 15 n'accorde plus `CREATE` sur `public` par défaut),
   - Signalise au Cloud SQL Auth Proxy de s'arrêter proprement.
2. **`glitchtip-migrate`** (l'image d'application GlitchTip buildée, `depends_on = ["db-init"]`)
   de manière idempotente :
   - Compose `DATABASE_URL` de la même manière que l'entrypoint d'exécution,
   - Exécute `./manage.py migrate --noinput` (migrations de schéma Django),
   - Exécute `createsuperuser --noinput` avec `SUPERUSER_EMAIL` et le mot de passe
     superutilisateur Secret Manager (le modèle d'utilisateur de GlitchTip utilise l'e-mail comme nom d'utilisateur), uniquement tant que le site
     n'a pas de superutilisateur actif. Si cela ne peut pas être vérifié, ou si la création échoue, le job
     échoue,
   - Signalise à l'Auth Proxy de s'arrêter.

Les deux jobs s'exécutent lors du premier apply (`execute_on_apply = true`) et peuvent être relancés en toute sécurité. Inspectez la
base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties du déploiement de plateforme.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

L'image personnalisée enrobe `glitchtip/glitchtip:<version>` (par défaut `latest`) avec un entrypoint POSIX-sh léger
(`entrypoint.sh`, installé en tant que `/usr/local/bin/cloud-entrypoint.sh`) qui s'exécute avant
la propre commande `./bin/start.sh` de l'image :

- **Compose `DATABASE_URL`** à partir de `DB_HOST`, `DB_PORT`,
  `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_IP` injectés par la plateforme. Il bifurque selon `DB_HOST` :
  - un `/…` **répertoire de sockets** (Cloud Run) → `postgres://u:p@/db?host=<socketdir>`
    (les deux-points du chemin de la socket cassent le format d'URL `host:port`, il va donc dans `?host=`) ;
  - `127.0.0.1` / `localhost` (sidecar Auth Proxy **GKE**) → TCP loopback simple, pas de SSL ;
  - sinon une **IP privée** → TCP avec `sslmode=require` (Cloud SQL rejette
    le TCP en IP privée non chiffré). Les identifiants et le chemin de la socket sont encodés en URL avec
    Python 3 (présent dans l'image).
- **Désactive Valkey/Redis** — exporte `VALKEY_URL=""` afin que GlitchTip utilise PostgreSQL pour
  la file d'attente de tâches, le cache et les sessions (une valeur non définie vaudrait Redis par défaut).
- **Dérive `GLITCHTIP_DOMAIN`** — le schéma et l'hôte publics, à partir de
  `CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL` injectés ; les opérateurs peuvent surcharger pour un domaine personnalisé.
- **Transmet les anciens noms de paramètres vers les nouveaux** — GlitchTip 7 ignore
  `GLITCHTIP_MAX_EVENT_LIFE_DAYS` et les noms similaires de la version 6 ; voir la section 5.
- **Définit `TRUSTED_PROXIES`** — les serveurs de l'équilibreur de charge de Google et l'adresse du domaine
  du site, de sorte que les limites de connexion et les événements utilisent la véritable adresse du visiteur. Définissez-le vous-même dans
  `environment_variables` lorsqu'un autre proxy, tel qu'un CDN, se trouve devant le site.
- **Définit `PORT=8080` et `SERVER_ROLE=all_in_one`**, puis `exec` la commande par défaut
  de l'image (`./bin/start.sh`), qui exécute le serveur web ainsi que le worker de tâches et le beat
  dans un seul processus.

Les `Dockerfile`/`entrypoint.sh` sont intégrés (baked) dans l'image, les modifications nécessitent donc un nouveau build ;
les scripts de job `db-init.sh` et `glitchtip-migrate.sh` sont montés au moment du apply et
prennent effet au apply suivant sans nouveau build.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`GlitchTip_Common` établit l'environnement de base de GlitchTip afin que l'application
démarre correctement lors du premier lancement :

- **Rôle tout-en-un** — `SERVER_ROLE = "all_in_one"` exécute le serveur web, le worker
  de tâches et le planificateur de tâches dans un seul conteneur. Comme le worker et le beat sont
  intégrés au processus, la plateforme conserve `min_instance_count >= 1` (et, sur Cloud Run,
  `cpu_always_allocated = true`) afin que le traitement des événements en arrière-plan continue de fonctionner entre
  les requêtes HTTP.
- **Backend file d'attente / cache** — `VALKEY_URL = ""` → file d'attente et cache basés sur PostgreSQL ; aucun
  Redis n'est requis pour une instance unique.
- **Debug** — `DEBUG = "false"`.
- **Inscription** — `ENABLE_OPEN_USER_REGISTRATION` et `ENABLE_USER_REGISTRATION`
  valent par défaut `"false"` (depuis `enable_open_user_registration`). Le propriétaire de l'instance est
  le superutilisateur créé par `glitchtip-migrate` ; les opérateurs les activent pour autoriser
  l'inscription en libre-service.
- **Rétention des événements** — `GLITCHTIP_MAX_EVENT_LIFE_DAYS = "90"` (provenant de
  `max_event_life_days`) purge les événements d'erreur stockés datant de plus de N jours. Surchargez-le dans
  `environment_variables`. GlitchTip 7 l'appelle `GLITCHTIP_RETENTION_DAYS` ; les deux noms fonctionnent
  ici, et le nouveau l'emporte lorsque les deux sont définis.
- **Port** — `container_port = 8080` (Granian).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

La sortie `config` de ce module définit par défaut `startup_probe`/`liveness_probe` à
`/_health/` et définit un `readiness_probe` au même chemin. Aucune de ces valeurs par défaut
n'est cependant celle réellement déployée : à la fois `GlitchTip_CloudRun` et `GlitchTip_GKE` déclarent
leurs propres variables `startup_probe`/`liveness_probe` et les transmettent directement à l'appel de ce
module, remplaçant la valeur par défaut `/_health/` ci-dessus. Ces variables au niveau de la variante
ont pour chemin par défaut `/` (également un endpoint 200 non authentifié), donc **`/` est le chemin de sonde par défaut réellement
déployé sur les deux plateformes**, et non `/_health/`. Le champ `readiness_probe`
est défini ici mais jamais lu par `App_CloudRun` ou `App_GKE` — aucun module socle
ne câble un `readiness_probe`/`readinessProbe` dans ses ressources Cloud Run ou Kubernetes
— il s'agit donc d'une configuration morte sans effet sur le comportement déployé.

Valeurs par défaut réellement déployées (depuis `GlitchTip_CloudRun`/`GlitchTip_GKE` `variables.tf`, les deux
plateformes étant identiques) :

- **Démarrage (Startup)** — HTTP `GET /`, délai initial de 60 s, période de 15 s, 30 échecs. Laisse une
  marge généreuse pour les migrations de premier démarrage exécutées par `glitchtip-migrate`.
- **Vivacité (Liveness)** — HTTP `GET /`, délai initial de 60 s, période de 30 s, 3 échecs.
- **Disponibilité (Readiness)** — non applicable ; le `readiness_probe` défini par ce module n'est utilisé par
  aucun module socle.

---

## 7. Stockage objet {#7-object-storage}

Un bucket de données **Cloud Storage** dédié (déclaré avec le suffixe de nom `storage`) est
déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service
de la charge de travail. GlitchTip ne l'utilise pas tout seul. Les source maps et les fichiers de débogage importés vont sur
le disque NFS partagé à l'emplacement `/opt/glitchtip/storage` : les variantes de plateforme y définissent `MEDIA_ROOT`.
Avec `enable_nfs = false`, ces fichiers sont perdus à chaque redémarrage. Listez le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à GlitchTip et destinée à l'utilisateur (variables par groupe, sorties,
et comment explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[GlitchTip_GKE](GlitchTip_GKE.md)** et **[GlitchTip_CloudRun](GlitchTip_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [GlitchTip sur Google Cloud Run](GlitchTip_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [GlitchTip sur GKE Autopilot](GlitchTip_GKE.md) — cette configuration déployée sur GKE.
