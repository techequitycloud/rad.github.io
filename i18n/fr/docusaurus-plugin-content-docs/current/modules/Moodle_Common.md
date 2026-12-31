---
title: "Moodle Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Moodle — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Moodle_Common.md @ 2ea88681 sha256:93c99180e992 -->

# Moodle Common — Configuration d'application partagée {#moodle-common--shared-application-configuration}

`Moodle_Common` est la **couche application partagée** pour Moodle. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à Moodle sur laquelle s'appuient [Moodle_GKE](Moodle_GKE.md) et [Moodle_CloudRun](Moodle_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne comporte aucune saisie d'interface de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Moodle, consultez les guides de plateforme ([Moodle_GKE](Moodle_GKE.md), [Moodle_CloudRun](Moodle_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Moodle_Common | Où cela apparaît |
|---|---|---|
| Identifiant de cron | Génère le mot de passe du cron Moodle (32 caractères) et le stocke dans **Secret Manager** | Intégré dans l'URL du job Cloud Scheduler provisionné automatiquement |
| Identifiant SMTP | Génère un mot de passe SMTP initial (24 caractères) et le stocke dans **Secret Manager** | Non utilisé par Moodle ; configurez les e-mails sortants dans les pages d'administration de Moodle |
| Image de conteneur | Construit une image PHP 8.3/Apache entièrement personnalisée à partir d'Ubuntu 24.04 | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** comme le seul moteur pris en charge | §Database dans les guides de plateforme |
| Extension PostgreSQL | Active `pg_trgm` pour la recherche en texte intégral de Moodle | Appliqué par le job `db-init` lors du premier apply |
| Bootstrap de la base de données | Définit le job `db-init` qui crée la base de données, l'utilisateur et l'extension | `initialization_jobs` dans les guides de plateforme |
| Initialisation NFS | Définit le job `nfs-init` qui crée les sous-dossiers `moodledata` avec les droits d'propriété corrects | Sortie `nfs_setup_job` des guides de plateforme |
| Paramètres principaux | Configure le port 8080, la construction d'image personnalisée et l'environnement Moodle de base | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit `/health.php` comme point de terminaison de sonde par défaut pour le démarrage et la vivacité | §Observability dans les guides de plateforme |

---

## 2. Identifiants dans Secret Manager {#2-credentials-in-secret-manager}

Deux identifiants sont générés automatiquement et stockés en tant que secrets Secret Manager — ils ne sont jamais définis en texte clair. Récupérez-les après le déploiement :

```bash
# List all secrets for the deployment:
gcloud secrets list --project "$PROJECT" --filter="name~moodle"
# Read a specific secret:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

| Secret | Objectif | Action requise |
|---|---|---|
| `<prefix>-cron-password` | Authentifie le job cron Cloud Scheduler provisionné automatiquement ciblant `/admin/cron.php` | Aucune — intégré automatiquement dans l'URL du job du planificateur |
| `<prefix>-smtp-password` | Identifiant SMTP initial injecté en tant que `MOODLE_SMTP_PASSWORD` | Non utilisé par Moodle ; configurez les e-mails sortants dans les pages d'administration de Moodle |

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Moodle nécessite **PostgreSQL 15** ; le moteur est figé et MySQL n'est pas pris en charge.
Lors du premier déploiement, un job unique `db-init` se connecte à Cloud SQL via le proxy d'authentification et de manière idempotente :

1. crée l'utilisateur de l'application Moodle avec les privilèges `CREATEDB`,
2. crée la base de données Moodle avec l'encodage UTF-8 et la locale `en_US.UTF-8`,
3. accorde à l'utilisateur tous les privilèges sur la base de données et le schéma public,
4. active l'extension `pg_trgm` en tant que superutilisateur (nécessaire pour la recherche en texte intégral de Moodle).

Le job peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateurs se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Paramètres principaux de l'application {#4-core-application-settings}

`Moodle_Common` établit l'environnement Moodle de base afin que l'application démarre correctement au premier lancement :

- **Port de conteneur 8080** — Apache est configuré pour écouter sur `$PORT` (par défaut 8080), ce qui correspond à la sonde de santé de la plateforme et à la configuration de l'ingress.
- **Build personnalisé à partir d'Ubuntu 24.04** — PHP 8.3 avec toutes les extensions Moodle requises (`gd`, `pgsql`, `curl`, `intl`, `mbstring`, `zip`, `soap`, `ldap`, `redis`) est compilé à partir de zéro. Il n'y a pas d'image Docker Moodle en amont ; le build est géré par Cloud Build en utilisant le `Dockerfile` dans `Moodle_Common/scripts/`.
- **Paramètres SMTP** — Les variables `MOODLE_SMTP_*` sont injectées, mais Moodle ne les lit pas. Configurez les e-mails sortants dans les pages d'administration de Moodle.
- **Prise en charge des sessions Redis** — lorsque `MOODLE_REDIS_ENABLED = "true"`, `config.php` configure Moodle pour utiliser Redis pour le stockage des sessions (`\core\session\redis`), avec un préfixe de clé unique pour l'installation afin que les sites partageant un même Redis n'acceptent pas les connexions des uns et des autres. `RAD_REDIS_DATABASE` sélectionne la base de données Redis lorsque la plateforme la définit ; sinon 0.
- **Dérivation `wwwroot`** — `config.php` résout `wwwroot` à partir de `APP_URL`, avec un repli sur `CLOUDRUN_SERVICE_URL` (Cloud Run) ou `GKE_SERVICE_URL` (GKE). Sur Cloud Run, `APP_URL` est défini à partir de l'URL du service prédite avant le déploiement.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes par défaut ciblent `/health.php`, un point de terminaison minimal intégré dans l'image du conteneur qui renvoie un code HTTP 200 et le corps `"OK"` dès que PHP est opérationnel. C'est plus précis pour la disponibilité (readiness) de Moodle que de sonder une page complète, car :

- `/health.php` renvoie 200 immédiatement après le démarrage de PHP, que le bootstrap complet de Moodle soit terminé ou non — fournissant des signaux de vivacité rapides.
- La sonde de démarrage (startup probe) utilise une fenêtre de 10 minutes (`failure_threshold = 20`, `period_seconds = 30`) pour laisser le temps à la création du schéma au premier démarrage et à l'enregistrement des plugins sur une base de données propre.

**GKE et Cloud Run utilisent tous deux des sondes HTTP** vers `/health.php`. Contrairement à certains déploiements PHP où Apache émet une redirection HTTP→HTTPS qui casse les sondes de type HTTP de Cloud Run, la configuration Apache de Moodle écoute sur le port 8080 sans redirection, de sorte que les sondes HTTP fonctionnent de manière fiable sur les deux plates-formes.

---

## 6. Initialisation NFS et stockage objet {#6-nfs-initialisation-and-object-storage}

**Le NFS est obligatoire** — le répertoire `moodledata` de Moodle doit être un système de fichiers partagé inscriptible accessible sur toutes les instances ou tous les pods. Avant que l'application ne démarre, le job `nfs-init` crée quatre sous-dossiers requis sur le partage NFS :

| Répertoire | Objectif |
|---|---|
| `filedir` | Fichiers téléchargés et contenu des cours |
| `temp` | Fichiers temporaires pendant le traitement |
| `cache` | Données du cache de l'application |
| `localcache` | Cache local par instance |

Tous les répertoires appartiennent à l'UID/GID 33 (`www-data`) avec les permissions `2770` (setgid pour que les nouveaux fichiers héritent du groupe). Sans cette configuration, Moodle ne parvient pas à écrire au premier démarrage.

Un bucket de données Cloud Storage supplémentaire est toujours provisionné via le module de plateforme. Le bucket est disponible pour les sauvegardes, les montages de plugins/thèmes GCS Fuse ou d'autres besoins de stockage. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Moodle et orientée utilisateur (variables par groupe, sorties et comment explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Moodle_GKE](Moodle_GKE.md)** et **[Moodle_CloudRun](Moodle_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Moodle sur Google Cloud Run](Moodle_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Moodle sur GKE Autopilot](Moodle_GKE.md) — cette configuration déployée sur GKE.
