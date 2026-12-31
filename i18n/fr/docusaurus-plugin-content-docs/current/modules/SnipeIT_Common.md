---
title: "Snipe-IT Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Snipe-IT — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/SnipeIT_Common.md @ 2ea88681 sha256:3202b1d42f34 -->

# Snipe-IT Common — Configuration partagée de l'application {#snipe-it-common--shared-application-configuration}

`SnipeIT_Common` est la **couche application partagée** pour Snipe-IT. Elle n'est pas
déployée seule ; elle fournit plutôt la configuration spécifique à Snipe-IT sur
laquelle s'appuient à la fois [SnipeIT_GKE](SnipeIT_GKE.md) et
[SnipeIT_CloudRun](SnipeIT_CloudRun.md), afin que les deux variantes de
plateforme se comportent de manière identique là où c'est nécessaire.
Les utilisateurs finaux ne configurent jamais directement cette couche — elle
n'a pas ses propres entrées d'interface de déploiement — mais comprendre ce
qu'elle fournit explique les valeurs par défaut que vous voyez dans la
documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Snipe-IT, consultez
les guides de plateforme ([SnipeIT_GKE](SnipeIT_GKE.md), [SnipeIT_CloudRun](SnipeIT_CloudRun.md))
et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par SnipeIT_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère la `APP_KEY` Laravel (`base64:` + 32 octets aléatoires encodés en base64) et la stocke dans **Secret Manager** | Injectée automatiquement ; récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Déploie directement l'image officielle `snipe/snipe-it:<application_version>` — aucun build personnalisé, aucun point d'entrée (entrypoint) personnalisé | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** comme le seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit la chaîne ordonnée de jobs d'initialisation (`db-init` → `migrate`) qui crée la base de données / l'utilisateur et exécute les migrations Laravel | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket `snipeit-uploads` **Cloud Storage** | Sortie `storage_buckets` |
| Paramètres de base | Définit l'environnement Snipe-IT (Laravel) de référence : `APP_ENV`, `DB_CONNECTION`, pilotes de session/cache/file d'attente, `APP_URL`, câblage Redis | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage TCP par défaut et la sonde de vivacité HTTP par défaut, identiques sur les deux variantes de plateforme | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Exactement **un** secret est généré automatiquement et stocké dans Secret
Manager — contrairement à certains modules Common qui en créent deux ou trois,
Snipe-IT n'a besoin que de la clé d'application Laravel. Elle n'est jamais
définie en texte clair et ne doit jamais être modifiée après le premier
déploiement :

- **`APP_KEY`** — Laravel l'exige sous la forme `"base64:<base64 of 32
  random bytes>"`. `SnipeIT_Common` génère une
  `random_password` ASCII de 32 caractères (32 octets), l'encode en base64 et la
  préfixe par `base64:` — exactement ce qu'attend le chiffrement AES-256-CBC
  de Laravel une fois le préfixe retiré. Elle est stockée dans
  `secret-<resource_prefix>-snipeit-app-key` et injectée en tant que variable d'environnement secrète
  `APP_KEY` via la sortie `secret_ids`. Une rotation après
  le premier démarrage invalide toutes les sessions actives et rend irrécupérable
  toute donnée chiffrée par Snipe-IT avec l'ancienne clé (par exemple, des
  identifiants tiers stockés).

Un sous-module `cleanup_orphaned_secrets` s'exécute avant la création du secret
pour supprimer les versions de secrets obsolètes laissées par un déploiement
renommé ou recréé, et un délai de 30 secondes (`wait_for_secrets`) de type `time_sleep`
contrôle la sortie `secret_ids` afin que les ressources dépendantes
n'entrent pas en concurrence avec la propagation de la version du secret.

Le mot de passe de la base de données est généré et géré séparément par le socle ;
le nom de son secret est indiqué dans les sorties de déploiement de la
plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour
connaître le modèle de secret partagé et d'identité de charge de travail (Workload
Identity).

Récupérez le secret après le déploiement :

```bash
# List the Snipe-IT secret for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~snipeit-app-key"

# Read the secret version (returns the full "base64:..." value):
gcloud secrets versions access latest --secret=<app-key-secret-name> --project "$PROJECT"
```

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Snipe-IT nécessite **MySQL 8.0** ; `SnipeIT_Common` intègre en dur
`database_type = "MYSQL_8_0"` dans sa sortie `config`, peu importe ce que
transmet le module Application ou l'utilisateur — aucun autre moteur n'est pris
en charge. Deux jobs ordonnés s'exécutent à chaque apply, en plus de ceux que
vous ajoutez :

1. **`db-init`** (image `mysql:8.0-debian`, `execute_on_apply = true`,
   `max_retries = 3`, délai d'attente de 600 s) — exécute `scripts/db-init.sh`, qui :
   - installe `nc`/`curl`/`mysql-client` pour l'image de base sur laquelle il atterrit,
   - sur GKE, privilégie les fichiers montés par Secret Store CSI sous
     `/mnt/secrets-store/` (`root-password`, `db-password`) par rapport aux
     variables d'environnement injectées, dans la mesure où les fichiers montés
     font toujours autorité,
   - recherche un socket Unix Cloud SQL Auth Proxy sous `/cloudsql` (en
     attendant jusqu'à 30 s qu'il apparaisse) et le privilégie ; si aucun n'est
     monté ou n'apparaît, se replie sur TCP vers `DB_IP` (ou un
     `DB_HOST` sans socket),
   - attend la connectivité TCP sur le port 3306 lors de l'utilisation de TCP,
   - détecte si le client `mysql` local prend en charge
     `--get-server-public-key` et l'utilise pour les connexions TCP, car l'élément
     `caching_sha2_password` de Cloud SQL MySQL 8 nécessite un échange de clés RSA sur
     un canal TCP en clair (terminé par le proxy),
   - écrit un fichier `~/.my.cnf` temporaire (identifiants root, correctement
     échappés) plutôt que de passer le mot de passe sur la ligne de commande,
   - crée de manière idempotente (ou renouvelle le mot de passe de) l'utilisateur
     de l'application, crée la base de données si elle est absente et lui
     accorde tous les privilèges,
   - **vérifie que l'utilisateur de l'application peut réellement se connecter** —
     cela permet à la fois de détecter les problèmes de mot de passe ou de droits au
     moment du job plutôt qu'au démarrage du pod, et de préchauffer le cache d'authentification
     côté serveur `caching_sha2_password` de MySQL 8 afin que les connexions PHP/client ultérieures
     n'aient pas besoin de l'échange RSA,
   - arrête proprement le conteneur secondaire (sidecar) Cloud SQL Auth Proxy via
     l'adresse de gestion `quitquitquit` (en se repliant sur `SIGKILL`,
     jamais sur `SIGTERM`, car `SIGTERM` renvoie le code de sortie 143
     et déclenche un redémarrage par `OnFailure`).
2. **`migrate`** (image `snipe/snipe-it:<application_version>`,
   `depends_on_jobs = ["db-init"]`, `max_retries = 2`, délai d'attente de 1200 s) — exécute
   `php /var/www/html/artisan migrate --force` afin que le schéma existe avant que la première
   révision de l'application ne serve du trafic. Le socle fusionne l'intégralité
   des variables d'environnement et des secrets de l'application (`APP_ENV`,
   `DB_CONNECTION`, `DB_HOST`, `DB_DATABASE`, `DB_USERNAME`,
   `DB_PORT`, `APP_KEY`, `DB_PASSWORD`, `ROOT_PASSWORD`) dans ce job
   automatiquement, de sorte qu'aucun câblage de variables par job n'est défini
   ici. La migration automatique éventuelle au démarrage de l'image officielle
   constitue un filet de sécurité secondaire, et non le chemin principal de création
   du schéma.

Les deux jobs peuvent être relancés en toute sécurité. Inspectez directement la
base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur se trouvent dans
les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

`SnipeIT_Common` déploie l'image `snipe/snipe-it:<application_version>` **officielle et non modifiée**
(tag par défaut `v8.8.7`) directement depuis Docker Hub :

- `image_source = "prebuilt"` et `container_build_config.enabled = false` —
  il n'y a pas d'étape Cloud Build et aucun Dockerfile n'appartient à ce module.
  Les champs `dockerfile_path`/`context_path`/`base_image` de
  `container_build_config` sont déclarés pour assurer une parité de forme avec les modules
  Common à build personnalisé, mais restent inactifs tant que `enabled = false`.
- **Aucun script de point d'entrée personnalisé.** Contrairement aux modules
  Common qui enveloppent leur image de base avec un point d'entrée shell pour
  traduire des variables d'environnement ou corriger des URL au moment de
  l'exécution, le répertoire `scripts/` de `SnipeIT_Common` ne
  contient que `db-init.sh` (un script de job d'initialisation, pas un point
  d'entrée de conteneur) — il n'y a pas de `entrypoint.sh` ni de
  `Dockerfile` ici. Tout le comportement au démarrage (lancement
  d'Apache, corrections de permissions, vérifications de clés/configuration Laravel)
  correspond à ce que l'image officielle `snipe/snipe-it` fait déjà en interne ;
  ce dépôt ne l'intercepte ni ne le modifie.
- En l'absence de couche de traduction, les éléments
  `DB_HOST`/`DB_IP`/`DB_PASSWORD`/`APP_KEY` injectés par le socle
  doivent déjà correspondre aux noms attendus par la configuration
  `env()` de Laravel. Les commentaires de code de `SnipeIT_Common`
  indiquent que cela est obtenu une couche au dessus : le paramètre
  `main.tf` du module Application définit `db_user_env_var_name = "DB_USERNAME"` et
  `db_name_env_var_name = "DB_DATABASE"` de sorte que le socle renseigne directement
  `DB_USERNAME`/`DB_DATABASE`, et injecte le mot de passe sous
  `db_password_env_var_name = "DB_PASSWORD"`. `SnipeIT_Common` lui-même définit uniquement la
  configuration statique non dérivée (`DB_CONNECTION`, `DB_PORT`, etc.)
  par-dessus.
- `enable_mysql_plugins = false` et `mysql_plugins = []` sont fixés dans la
  sortie `config` — Snipe-IT n'a aucune exigence de plugin MySQL.

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

`SnipeIT_Common` établit l'environnement Snipe-IT (Laravel) de référence
afin que l'application démarre correctement au premier lancement, en fusionnant
(dans l'ordre) les valeurs par défaut statiques, un bloc `APP_URL`
conditionnel, des paramètres Redis conditionnels et enfin tout élément
`environment_variables` fourni par l'appelant (qui l'emporte en cas de conflit
de clés) :

- **Environnement** — `APP_ENV = "production"`, `APP_DEBUG = "false"`.
- **Connexion à la base de données** — `DB_CONNECTION = "mysql"`,
  `DB_PORT = "3306"`. (`DB_HOST`, `DB_USERNAME`,
  `DB_DATABASE`, `DB_PASSWORD` sont injectés par le socle sous les noms
  natifs Laravel configurés une couche au-dessus — voir §4).
- **Persistance des sessions, du cache et des files d'attente** —
  `SESSION_DRIVER = "database"`, `CACHE_DRIVER = "file"`, `QUEUE_DRIVER = "database"` — les sessions
  et les jobs en file d'attente sont persistés afin de survivre aux redémarrages
  de conteneurs/pods, même avec une seule instance en cours d'exécution.
- **`APP_URL`** — défini à partir de `var.service_url` dès
  qu'il n'est pas vide (le socle exporte toujours une URL de service prédite —
  `CLOUDRUN_SERVICE_URL` sur Cloud Run, l'URL du service GKE sur GKE — que le module
  Application transmet en tant que `service_url`). Se tromper sur ce
  point perturbe la redirection de l'assistant d'installation `/` →
  `/setup` de Snipe-IT.
- **Redis** — lorsque `var.enable_redis` est vrai, définit `REDIS_HOST`
  (sur `var.redis_host` s'il n'est pas vide, sinon sur la référence d'exécution
  `$(REDIS_HOST)` du socle) et `REDIS_PORT`. Ce module transmet
  toujours `enable_redis` de manière inconditionnelle plutôt que de
  conditionner son passage au paramétrage de `redis_host`, conformément
  à la convention d'injection Redis du dépôt.

Les ajustements spécifiques à une plateforme ne sont **pas** réalisés au sein de
`SnipeIT_Common` lui-même — la variable `enable_cloudsql_volume` déclarée ici prend
par défaut la valeur `true` (une valeur par défaut générique de la
couche Common), mais chaque module Application la surcharge indépendamment pour
s'ajuster au modèle de connexion de sa plateforme : `SnipeIT_CloudRun` lui
attribue par défaut **`false`** (atteindre Cloud SQL via le chemin
TCP en IP privée — la convention éprouvée pour cette application Laravel/MySQL,
en accord avec Matomo), tandis que `SnipeIT_GKE` lui attribue par
défaut **`true`** (le conteneur secondaire Cloud SQL Auth Proxy
écoutant sur `127.0.0.1`, requis sur GKE). Les deux variantes reposent sur
la même logique de repli socket-ou-TCP `db-init.sh` décrite au §3.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut sont déclarées une seule fois dans `variables.tf` de
`SnipeIT_Common` et sont **identiques sur les deux variantes de plateforme**
— ni `SnipeIT_CloudRun` ni `SnipeIT_GKE` ne les surchargent :

- **Sonde de démarrage (Startup probe)** — **TCP** sur le port du conteneur,
  délai initial de 30 s, délai d'attente (timeout) de 10 s, période de 15 s,
  seuil d'échec de 20 (soit une fenêtre d'environ 5 minutes) — suffisamment généreux
  pour couvrir la chaîne de jobs `db-init` → `migrate` et la séquence de
  démarrage PHP/Apache lors du premier déploiement.
- **Sonde de vivacité (Liveness probe)** — **HTTP** `GET /`, délai
  initial de 300 s, délai d'attente de 60 s, période de 60 s, seuil d'échec de 3.
  Snipe-IT sert sa page de connexion / configuration à l'adresse
  `/` sans authentification, de sorte qu'un code 200 à cet endroit
  confirme que l'application PHP et sa connexion à la base de données sont saines
  sans nécessiter d'identifiants.

Contrairement aux modules Common dont les variantes GKE et Cloud Run divergent
(par exemple, une plateforme manquant par défaut d'un point de terminaison de
santé précis), le comportement des sondes de Snipe-IT est identique sur les deux
car les deux variantes héritent de ces valeurs par défaut sans modification.

---

## 7. Stockage objet {#7-object-storage}

Un seul bucket **Cloud Storage** dédié est déclaré ici et provisionné par le
socle, qui accorde également l'accès au compte de service de la charge de travail :

- **`snipeit-uploads`** (`name_suffix = "snipeit-uploads"`, `location =
  var.region`,
  `force_destroy = true`).

Ce bucket est distinct du montage NFS (Cloud Filestore) de Snipe-IT — l'arborescence
de téléversement d'exécution pour les images d'actifs, les signatures et les
codes-barres (`/var/lib/snipeit` par défaut) est provisionnée et montée par les
paramètres `enable_nfs`/`nfs_mount_path` du module Application dans
[App_GKE](App_GKE.md)/[App_CloudRun](App_CloudRun.md), et non par
`SnipeIT_Common`.

Lister le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~snipeit-uploads"
```

---

**Remarque concernant les variables déclarées mais non utilisées.**
`variables.tf` de `SnipeIT_Common` déclare `php_memory_limit`,
`upload_max_filesize` et `post_max_size` (conservées, sous un
commentaire `# Wordpress Specific
Variables` résiduel, du modèle de module à partir duquel
celui-ci a été cloné). Aucune des trois n'est référencée nulle part dans
`local.config` — elles sont acceptées pour assurer une parité d'interface
/ de convention avec les modules d'application PHP apparentés, mais n'ont aucun
effet sur le conteneur Snipe-IT déployé, qui conserve les paramètres PHP
intégrés de l'image officielle.

---

Pour la configuration spécifique à Snipe-IT destinée à l'utilisateur (variables par
groupe, sorties et instructions pour explorer chaque service depuis la Console et
la CLI), consultez les guides de plateforme : **[SnipeIT_GKE](SnipeIT_GKE.md)**
et **[SnipeIT_CloudRun](SnipeIT_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Snipe-IT sur Google Cloud Run](SnipeIT_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Snipe-IT sur GKE Autopilot](SnipeIT_GKE.md) — cette configuration déployée sur GKE.
