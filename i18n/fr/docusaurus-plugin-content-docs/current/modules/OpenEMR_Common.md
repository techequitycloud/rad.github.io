---
title: "OpenEMR Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module OpenEMR — paramètres de la couche application utilisés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/OpenEMR_Common.md @ 2ea88681 sha256:aac33b21ff55 -->

# OpenEMR Common — Configuration partagée de l'application {#openemr-common--shared-application-configuration}

`OpenEMR_Common` est la **couche application partagée** pour OpenEMR. Elle n'est pas déployée
de manière autonome ; elle fournit plutôt la configuration spécifique à OpenEMR sur laquelle
s'appuient à la fois [OpenEMR_GKE](OpenEMR_GKE.md) et [OpenEMR_CloudRun](OpenEMR_CloudRun.md),
afin que les deux variantes de plateforme se comportent de manière identique là où cela compte.
Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède pas
ses propres entrées d'interface de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer
les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement OpenEMR, consultez les guides
de plateforme ([OpenEMR_GKE](OpenEMR_GKE.md), [OpenEMR_CloudRun](OpenEMR_CloudRun.md)) et
les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par OpenEMR_Common | Où cela apparaît |
|---|---|---|
| Identifiant administrateur | Génère le mot de passe administrateur OpenEMR (`OE_PASS`) et le stocke dans **Secret Manager** | Récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Build une image Alpine 3.20 personnalisée avec Apache, PHP 8.3 FPM et le code source d'OpenEMR | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** comme le seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job `db-init` qui crée la base de données MySQL, l'utilisateur et accorde les privilèges | Sortie `initialization_jobs` |
| Initialisation NFS | Définit le job `nfs-init` qui prépare la structure de répertoires `sites/` et restaure éventuellement une sauvegarde | Sortie `initialization_jobs` |
| Installation du schéma | Définit le job `openemr-install` qui exécute `auto_configure.php` en mode autorité pour installer le schéma de base de données et écrire `$config=1` sur NFS | Sortie `initialization_jobs` |
| Stockage objet | Ne déclare aucun bucket GCS par défaut — NFS couvre le stockage des documents des patients | La sortie `storage_buckets` est toujours `[]` |
| Paramètres principaux | Définit l'environnement OpenEMR de base (port MySQL, utilisateur admin, stockage de sessions Redis, désactivation du mode swarm, omission de l'accès root à la base de données) | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la configuration par défaut des sondes de démarrage (TCP) et de vivacité (page de connexion HTTP) | §Observability dans les guides de plateforme |

---

## 2. Identifiant administrateur dans Secret Manager {#2-admin-credential-in-secret-manager}

Le mot de passe administrateur d'OpenEMR est généré automatiquement sous la forme d'une chaîne
alphanumérique de 20 caractères et stocké en tant que secret Secret Manager — il n'est jamais défini
en clair. Récupérez-le après le déploiement :

```bash
# The secret ID is reported in the admin_password_secret_id deployment output.
# List secrets filtered by the resource prefix and retrieve the value:
gcloud secrets list --project "$PROJECT" --filter="name~admin-password"
gcloud secrets versions access latest \
  --secret=<admin-password-secret-id> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de
son secret est indiqué dans la sortie de déploiement `database_password_secret` (injecté
en tant que `MYSQL_PASS`). Voir [App_Common](App_Common.md) pour le secret partagé et
le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

OpenEMR requiert **MySQL 8.0** ; le moteur est figé et PostgreSQL n'est pas pris en charge.
Lors du premier déploiement, trois jobs uniques s'exécutent :

1. **`nfs-init`** — monte le partage NFS et crée la structure de répertoires
   `sites/`. Si `BACKUP_FILEID` est défini (en fournissant `backup_uri` dans le module
   de plateforme), il télécharge et extrait la sauvegarde depuis GCS ou Google Drive.
   Il effectue une restauration uniquement dans un dossier sans site, et ne supprime ni ne remplace jamais de fichiers.

2. **`db-init`** — se connecte à Cloud SQL via Auth Proxy et
   crée de manière idempotente la base de données et l'utilisateur OpenEMR, puis accorde à l'utilisateur tous les privilèges.

3. **`openemr-install`** — s'exécute après les deux premiers sur les deux plateformes. Il lance
   le conteneur OpenEMR en mode `K8S=admin`, ce qui exécute `auto_configure.php` pour
   installer le schéma de base de données et créer le compte administrateur, puis écrit `$config=1`
   dans `sqlconf.php` sur NFS et se termine. Pour un site qui est déjà installé, le job
   met à niveau la base de données lorsque l'image contient un OpenEMR plus récent. Le conteneur du service principal attend
   `$config=1` avant de démarrer Apache, il ignore donc l'installateur à chaque démarrage ultérieur.

Tous les jobs sont idempotents et peuvent être relancés en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

### Quand OpenEMR est installé, et quand il s'arrête {#when-openemr-is-installed-and-when-it-stops}

L'installateur d'OpenEMR supprime toutes les tables. `auto_configure.php` ne le démarre par conséquent que sur un site
qui est assurément nouveau :

| Base de données | Dossier `sites` partagé | Au démarrage |
|---|---|---|
| Vide | Vide | Installe OpenEMR |
| Pleine | `sqlconf.php` indique qu'il est installé | Démarre normalement |
| Pleine | Vide, ou `sqlconf.php` manquant ou non configuré | S'arrête avec un message, ne modifie rien |
| Vide | Contient des fichiers tels que des documents de patients | S'arrête avec un message, ne modifie rien |
| Injoignable pendant 5 minutes | `sqlconf.php` manquant ou non configuré | S'arrête ; le prochain démarrage réessaie |

Une installation qui a été interrompue n'est redémarrée que s'il n'y a ni patient ni
deuxième utilisateur. Si plusieurs conteneurs démarrent en même temps, l'un s'installe et les autres attendent.

Le message commence par `[setup] STOPPED`. Pour récupérer, remettez le dossier `sites` et la
base de données qui vont ensemble, issus de la même sauvegarde.

---

## 4. Paramètres principaux de l'application {#4-core-application-settings}

`OpenEMR_Common` établit l'environnement OpenEMR de base afin que l'application s'initialise
correctement au premier démarrage :

- **Port MySQL** — `MYSQL_PORT=3306` est toujours défini.
- **Utilisateur admin** — `OE_USER=admin` définit le nom du compte administrateur par défaut utilisé par
  `auto_configure.php`. Le mot de passe provient du secret Secret Manager `OE_PASS`.
- **Configuration automatique** — `MANUAL_SETUP=no` active le chemin d'installation
  piloté par `auto_configure.php`. Ne surchargez pas ceci.
- **Mode instance unique** — `SWARM_MODE=no` désactive le mécanisme de coordination
  de verrouillage de fichiers multi-instance. Dans Kubernetes, la variable d'environnement `K8S=yes`
  fournit à la place le bon chemin de démarrage.
- **Stockage de sessions Redis** — `ENABLE_REDIS`, `REDIS_SERVER` et `REDIS_PORT` sont définis
  à partir des variables de plateforme `enable_redis`, `redis_host` et `redis_port`. Lorsque
  `redis_host` est vide, `REDIS_SERVER=$(NFS_SERVER_IP)` est utilisé comme paramètre d'espace réservé
  que `openemr.sh` développe en l'IP réelle du serveur NFS au démarrage du conteneur.
- **Omission de l'accès root à la base de données** — `MYSQL_ROOT_PASS=BLANK` indique à OpenEMR de ne pas tenter
  d'authentification de base de données root. Cloud SQL Auth Proxy gère tout l'accès à MySQL.

Ajustements spécifiques à la plateforme :

- **GKE** injecte en outre `K8S=yes` dans le pod principal, ce qui demande à `openemr.sh`
  d'utiliser le chemin de démarrage compatible avec Kubernetes (en évitant les opérations récursives lentes de `chown`
  qui provoqueraient des dépassements de délai au démarrage).
- **Cloud Run** ne définit pas `K8S`, donc `openemr.sh` suit son chemin de démarrage
  non-Kubernetes.

Sur les deux plateformes, le conteneur principal démarre un serveur Web PHP intégré temporaire qui
répond par HTTP 200 sur le chemin de la sonde pendant que l'installation s'exécute, et l'arrête avant qu'Apache ne lie le même port.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes par défaut sont ajustées pour l'installation de premier démarrage d'OpenEMR qui prend plusieurs minutes :

- **Sonde de démarrage — TCP.** Un test d'ouverture de port TCP sur le port 80 avec un seuil
  de 24 échecs à des intervalles de 10 secondes permet d'allouer jusqu'à 240 secondes pour le démarrage du conteneur.
  TCP est utilisé car l'application peut se trouver dans la phase d'installation alors qu'Apache n'a
  pas encore accepté de connexions HTTP.

  Lors du premier déploiement avec une grande base de données, envisagez d'augmenter `failure_threshold` à 30
  ou plus pour permettre l'installation complète du schéma.

- **Sonde de vivacité — HTTP `GET /interface/login/login.php`.** La page de connexion d'OpenEMR
  ne renvoie HTTP 200 que lorsque Apache, PHP-FPM et la connexion à la base de données MySQL sont
  tous pleinement opérationnels. Un seuil de 10 échecs à des intervalles de 30 secondes permet jusqu'à
  5 minutes de temps de récupération avant que le conteneur ne soit redémarré.

Les comportements des deux sondes sont cohérents sur GKE et Cloud Run étant donné qu'OpenEMR/Apache
n'émet pas de redirections HTTP→HTTPS qui casseraient les sondes HTTP (contrairement aux applications PHP
derrière des équilibreurs de charge effectuant la terminaison TLS).

---

## 6. Image de conteneur {#6-container-image}

`OpenEMR_Common` build une image personnalisée à partir de son `Dockerfile` plutôt que d'utiliser une
image pré-construite. OpenEMR 8 utilise **Alpine 3.23**
et PHP 8.4 ; OpenEMR 7.0.4 utilise Alpine 3.20 et PHP 8.3. L'image comprend :

- Apache 2 avec PHP FPM et toutes les extensions requises par OpenEMR (`pdo_mysql`,
  `mysqli`, `redis`, `gd`, `soap`, `ldap`, `opcache`, `apcu` et d'autres)
- Le code source OpenEMR de la version choisie, avec les dépendances Composer
  installées et les assets front-end buildés avec npm
- Le script d'orchestration de démarrage `openemr.sh`, qui gère le mappage des variables,
  les fichiers dans `sites/default`, le serveur de sonde de santé temporaire, l'installation du schéma et
  le démarrage d'Apache/PHP-FPM
- `rad-site.php`, qui écrit les identifiants actuels de la base de données dans `sqlconf.php`, compare la
  version de la base de données avec le code et exécute la mise à niveau de la base de données d'OpenEMR
- Des utilitaires de récupération : `/root/unlock_admin.sh` (réactive un compte administrateur verrouillé)
  et `/root/devtoolsLibrary.source` (utilitaires de sauvegarde, de restauration et multi-site)

L'image est buildée par Cloud Build et poussée vers Artifact Registry dans le cadre de chaque
déploiement. Explorez l'image buildée :

```bash
gcloud artifacts docker images list \
  <region>-docker.pkg.dev/<project>/<repository> \
  --project "$PROJECT"
```

---

## 7. Dossier `sites/` NFS et documents des patients {#7-nfs-sites-directory-and-patient-documents}

Le partage NFS monté sur `/var/www/localhost/htdocs/openemr/sites` est le composant
de stockage persistant le plus critique. Il contient :

- `sites/default/sqlconf.php` — signale la fin de l'installation (`$config=1`). Le
  pod principal vérifie ce fichier au démarrage et attend qu'il apparaisse avant de démarrer
  Apache.
- `sites/default/documents/` — les fichiers et pièces jointes téléchargés par les patients
- `sites/default/edi/`, `sites/default/era/` — les données de facturation électronique
- `sites/default/onsite_portal_documents/` — les documents du portail patient
- Les caches de templates Twig et Smarty

Ce répertoire étant partagé entre tous les réplicas via NFS, les documents des patients
téléchargés sur un pod sont immédiatement visibles par tous les autres. Listez les instances NFS :

```bash
gcloud filestore instances list --project "$PROJECT"
```

---

Pour la configuration spécifique à OpenEMR et orientée utilisateur (variables par groupe, sorties, et
comment explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[OpenEMR_GKE](OpenEMR_GKE.md)** et **[OpenEMR_CloudRun](OpenEMR_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [OpenEMR sur Google Cloud Run](OpenEMR_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [OpenEMR sur GKE Autopilot](OpenEMR_GKE.md) — cette configuration déployée sur GKE.
