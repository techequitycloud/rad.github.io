---
title: "Homepage Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Homepage — paramètres de la couche application utilisés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Homepage_Common.md @ 2ea88681 sha256:6e59a0ffcd2d -->

# Homepage Common — Configuration d'application partagée {#homepage-common--shared-application-configuration}

`Homepage_Common` est la **couche application partagée** pour Homepage. Elle n'est
pas déployée seule ; elle fournit plutôt la configuration spécifique
à Homepage sur laquelle s'appuient [Homepage_CloudRun](Homepage_CloudRun.md) (et, une
fois déployé, `Homepage_GKE`), afin que les deux variantes de plateforme
se comportent de manière identique là où c'est important. Les utilisateurs finaux ne
configurent jamais cette couche directement — elle n'a pas ses propres entrées
d'UI de déploiement — mais comprendre ce qu'elle fournit explique les valeurs
par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Homepage, consultez le
guide de la plateforme ([Homepage_CloudRun](Homepage_CloudRun.md)) et les guides du
socle ([App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Homepage_Common | Où cela apparaît |
|---|---|---|
| Authentification / secrets | **Aucun.** Homepage n'a pas de connexion propre et ne nécessite aucun identifiant généré | n/a — `secret_ids` et `secret_values` sont tous deux vides |
| Image de conteneur | Référence directement l'image véritablement pré-construite `ghcr.io/gethomepage/homepage` — pas de Dockerfile, pas d'étape Cloud Build | Sortie `container_image` |
| Moteur de base de données | **Aucun** — toute la configuration et l'état de Homepage consistent en un ensemble de fichiers YAML sur disque (`database_type = "NONE"`) | §Database dans le guide de la plateforme |
| Amorçage de la base de données | **Aucun** — aucun job `db-init` ; rien n'a besoin d'exister avant le premier démarrage de Homepage | n/a |
| Stockage objet | Déclare le compartiment **Cloud Storage** `storage` qui prend en charge `/app/config` | Sortie `storage_buckets` |
| Paramètres principaux | Fixe le port du conteneur à `3000` ; définit `PUID=1000`/`PGID=1000` ; définit `HOMEPAGE_ALLOWED_HOSTS` | Comportement de l'application dans le guide de la plateforme |
| Contrôles de santé | Fournit des sondes de démarrage et de vivacité par défaut ciblant `GET /robots.txt` | §Observability dans le guide de la plateforme |

---

## 2. Secrets {#2-secrets}

Homepage n'a **aucun secret**. Les sorties `secret_ids` et
`secret_values` de ce module sont toutes deux codées en dur sous forme de tables
vides. Il n'y a pas d'identifiant de base de données, pas de clé de chiffrement,
pas de mot de passe administrateur et pas de jeton API — Homepage n'a pas de
système d'authentification propre. Si vous devez restreindre l'accès au tableau de bord,
cela doit se faire au niveau de la plateforme (IAP, un VPN ou un reverse proxy
devant le service Cloud Run), et non à l'intérieur de ce module.

```bash
gcloud secrets list --project "$PROJECT" --filter="name~homepage"
# expect: no results
```

Consultez [App_Common](App_Common.md) pour le modèle partagé de secrets et de Workload Identity
utilisé par les applications qui *ont* des secrets.

---

## 3. Moteur de base de données et amorçage {#3-database-engine-and-bootstrap}

Homepage n'utilise aucune base de données, qu'elle soit externe ou intégrée.
Toute sa configuration et son comportement proviennent d'une poignée de fichiers
YAML (`settings.yaml`, `services.yaml`, `bookmarks.yaml`, `widgets.yaml`,
`docker.yaml`) lus à la volée sur le disque à chaque requête ; il n'y a
aucun schéma à migrer et aucun cache en mémoire à invalider.

- `database_type = "NONE"` — aucune instance Cloud SQL, base de données ou utilisateur
  n'est créé.
- Aucun job `db-init`, et aucun amorçage au premier démarrage au-delà du propre
  point d'entrée de l'image amont, qui auto-génère tout fichier de configuration par
  défaut *manquant* à partir de ses valeurs par défaut intégrées à chaque démarrage —
  cela nécessite que `/app/config` soit véritablement inscriptible
  (voir la section 6).
- Pas de Redis. Le paramètre `main.tf` de `Homepage_CloudRun`
  code en dur `enable_redis = false`, remplaçant la propre valeur par défaut de
  `App_CloudRun` qui est `true`.

---

## 4. Image de conteneur {#4-container-image}

Contrairement à la plupart des modules Socle (Common) de ce catalogue, `Homepage_Common` référence
directement l'image amont au lieu d'en construire une personnalisée :

- **`image_source = "prebuilt"`**, `container_build_config.enabled = false`
  — pas de Dockerfile, pas d'étape Cloud Build pour l'image de l'application.
- **`enable_image_mirroring = true`** par défaut copie toujours l'image
  récupérée dans Artifact Registry (évite les limites de taux GHCR) — un miroir,
  pas un build.
- `ghcr.io/gethomepage/homepage` fournit un vrai tag `latest` fonctionnel ainsi
  que de vrais tags semver, de sorte que `application_version` passe directement
  sans logique de fixation (pinning) requise.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Homepage_Common` établit l'environnement minimal dont Homepage a besoin au
premier démarrage :

- **`PUID=1000` / `PGID=1000`** — L'image de Homepage s'exécute en tant
  que root par défaut, mais prend en charge les variables de style LinuxServer
  `PUID`/`PGID` pour abandonner les privilèges ;
  l'élément amont `docker-entrypoint.sh` applique un chown sur `/app/config`,
  `/app/config/logs` et `/app/.next` pour y correspondre. Ces valeurs sont
  remaniées dans les options du montage GCS FUSE `mount_options` (voir la section 7).
- **`HOMEPAGE_ALLOWED_HOSTS = "*"`** par défaut — limite l'en-tête `Host`
  aux seuls appels de données de widget `/api/*` de Homepage.
  `"*"` est la propre échappatoire documentée de l'amont, utilisée
  ici car il est peu fiable de prédire le nom d'hôte exact assigné par la
  plateforme au moment du plan.
- **Rien d'autre à configurer au démarrage** — aucun indicateur de télémétrie,
  aucun mode de file d'attente, aucun paramètre de mode d'exécution et aucun
  compte administrateur à initialiser.

Montage spécifique à la plateforme de `/app/config` :

- **Cloud Run** monte le compartiment `storage` sur
  `/app/config` via GCS FUSE (`enable_gcs_storage_volume = true`).
- **GKE**, une fois déployé, utilisera un PVC StatefulSet au même chemin lorsque
  `stateful_pvc_enabled = true`, en définissant `enable_gcs_storage_volume = false`
  pour éviter un double montage.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

`Homepage_Common` déclare les variables `startup_probe`/`liveness_probe`
ciblant **`GET /robots.txt`**, le seul chemin qui répond 200 quoi que
dise `homepage_allowed_hosts`. `Homepage_CloudRun` les transmet sans modification :

- **Sonde de démarrage (startup)** — `initial_delay = 10s`, `timeout = 5s`, `period = 10s`,
  `failure_threshold = 10`.
- **Sonde de vivacité (liveness)** — `initial_delay = 30s`, `timeout = 5s`, `period = 30s`,
  `failure_threshold = 3`.

`GET /api/healthcheck` répond également 200, mais uniquement tant que tous les hôtes sont autorisés.

---

## 7. Stockage objet {#7-object-storage}

Un seul compartiment **Cloud Storage** est déclaré ici et provisionné par le
socle, qui accorde également l'accès au compte de service de la charge de travail :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~homepage"
```

**Remarque sur l'UID/GID du montage.** `Homepage_Common` demande
`uid=1000,gid=1000` (correspondant à `PUID`/`PGID`) plus
`file-mode=0664`/`dir-mode=0775` dans le paramètre `mount_options` du volume
GCS. Sur un déploiement Cloud Run en direct, ce n'est **pas** ce qui est réellement
monté — l'intégration gcsfuse intégrée de Cloud Run remplace silencieusement sa
propre valeur `uid=2000,gid=2000` indépendamment du paramètre `mount_options`
configuré (confirmé par la ligne de journal "CLI Flags" de GCSFuse au moment du
déploiement). Cela n'a eu aucun impact fonctionnel en production — le montage est
resté cohérent avec lui-même et inscriptible — mais cela signifie que les valeurs
UID/GID `mount_options` configurées ne sont pas littéralement respectées
sur Cloud Run. C'est spécifique à l'intégration gcsfuse de Cloud Run ; le pilote CSI
GCS FUSE séparé de GKE n'a pas d'équivalent de substitution et exige
véritablement que l'UID/GID configuré corresponde à l'utilisateur du conteneur
(voir la constatation "GKE gcsfuse UID/GID permission denied" référencée ailleurs
dans ce dépôt).

---

Pour la configuration spécifique à Homepage et destinée à l'utilisateur (variables par groupe,
sorties et comment explorer chaque service depuis la Console et la CLI), consultez le
guide de la plateforme : **[Homepage_CloudRun](Homepage_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Homepage on Google Cloud Run](Homepage_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Homepage on GKE Autopilot](Homepage_GKE.md) — cette configuration déployée sur GKE.
