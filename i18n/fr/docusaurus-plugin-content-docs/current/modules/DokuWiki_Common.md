---
title: "DokuWiki Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module DokuWiki — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/DokuWiki_Common.md @ 2ea88681 sha256:73b36f621aa9 -->

# DokuWiki Common — Configuration partagée de l'application {#dokuwiki-common--shared-application-configuration}

`DokuWiki_Common` est la **couche application partagée** pour DokuWiki. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à DokuWiki sur laquelle s'appuient à la fois [DokuWiki_GKE](DokuWiki_GKE.md) et [DokuWiki_CloudRun](DokuWiki_CloudRun.md), afin que les deux variantes de plateformes se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais cette couche directement — elle n'a pas d'entrées d'UI de déploiement qui lui soient propres —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement DokuWiki, consultez les guides de plateforme ([DokuWiki_GKE](DokuWiki_GKE.md), [DokuWiki_CloudRun](DokuWiki_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par DokuWiki_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère le mot de passe du premier administrateur (`admin`) dans **Secret Manager** ; le compte est créé avant qu'un nouveau wiki ne soit accessible | Sortie `admin_password_secret` du déploiement de la plateforme |
| Image de conteneur | Build personnalisé léger **FROM `dokuwiki/dokuwiki`** avec un entrypoint enveloppe (wrapper) ; construit via Cloud Build (Kaniko) | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Aucun** (`database_type = "NONE"`). DokuWiki est un wiki basé sur des fichiers plats — pas de Cloud SQL, pas de MySQL, pas de PostgreSQL | §Database dans les guides de plateforme |
| Amorçage de la base de données | **Aucun.** `initialization_jobs = []` — il n'y a pas de schéma à créer | n/a |
| Stockage persistant | Déclare le compartiment de données **Cloud Storage** prenant en charge `/storage` (montage gcsfuse pour Cloud Run). GKE remplace cela par un PVC de type bloc à la place | `storage_buckets` / `gcs_volumes` dans les guides de plateforme |
| Paramètres principaux | Fixe le port du conteneur (`8080`), la source de l'image (`custom`) et le tag de version épinglé de DokuWiki | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de démarrage/vivacité/disponibilité par défaut ciblant `/` | §Observability dans les guides de plateforme |

---

## 2. Un secret, pas de base de données {#2-one-secret-no-database}

DokuWiki est un **wiki léger basé sur des fichiers plats** : il stocke *l'intégralité* de son état — pages, médias, plugins, utilisateurs et configuration — dans un répertoire persistant unique (`/storage` dans l'image `dokuwiki/dokuwiki`). Il n'y a :

- **Pas de base de données externe.** `database_type = "NONE"`, `enable_cloudsql_volume = false`, `initialization_jobs = []`. Aucune instance Cloud SQL n'est provisionnée. Les deux variantes de plateforme comportent une règle de validation au moment du plan qui rejette tout `NONE` non `database_type`.
- **Pas de Redis ou de cache en mémoire.**
- **Un seul secret.** `RAD_ADMIN_PASSWORD`, le mot de passe généré du premier administrateur, stocké sous la forme `secret-<prefix>-<app>-admin-password`. L'entrypoint le lit uniquement tant que le wiki n'a pas d'administrateur (voir §5).

Tout l'état durable réside dans le volume `/storage`.

---

## 3. Image de conteneur et entrypoint {#3-container-image-and-entrypoint}

L'image personnalisée est un **enveloppe légère** (thin wrapper) autour de l'image officielle amont :

```dockerfile
ARG DOKUWIKI_VERSION=2024-02-06b
FROM dokuwiki/dokuwiki:${DOKUWIKI_VERSION}
USER root
COPY dokuwiki-entrypoint.sh /usr/local/bin/dokuwiki-entrypoint.sh
RUN chmod +x /usr/local/bin/dokuwiki-entrypoint.sh
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/dokuwiki-entrypoint.sh"]
```

- **Image de base :** `dokuwiki/dokuwiki` (construite sur l'image officielle `php:apache`), servant Apache sur le **port 8080**.
- **Version épinglée :** `dokuwiki/dokuwiki` publie des tags de version datés (par ex. `2024-02-06b`) ainsi que les alias mobiles `stable`/`latest`. `DokuWiki_Common` associe la valeur par défaut de la campagne `application_version = "latest"` à un **tag daté et épinglé** (`2024-02-06b`) afin que le build ne dépende jamais d'un alias mobile. L'ARG de build est le paramètre `DOKUWIKI_VERSION` spécifique à l'application (et non le paramètre générique `APP_VERSION`, que le socle injecte dans `build_args` et qui écraserait sinon avec `latest`).
- **Entrypoint enveloppe (`dokuwiki-entrypoint.sh`) :** ne remplace *pas* l'entrypoint amont. Il s'assure que le répertoire de données monté (`/storage`) existe et dispose des droits d'écriture — les volumes fraîchement provisionnés peuvent être vides ou appartenir à root —, crée l'administrateur d'un nouveau wiki (voir §5), puis passe la main sans modification à l'entrypoint standard `/dokuwiki-entrypoint.sh`, qui initialise `/storage` avec le contenu de wiki par défaut au premier lancement et démarre Apache sur le port 8080. Si l'entrypoint standard est absent, il se replie sur `docker-php-entrypoint apache2-foreground`.

L'image est construite avec Cloud Build en utilisant Kaniko (voir `scripts/cloudbuild.yaml`) et, par défaut, mise en miroir dans Artifact Registry (`enable_image_mirroring = true`).

---

## 4. Stockage persistant {#4-persistent-storage}

DokuWiki a besoin d'un **répertoire de données durable** à l'emplacement `/storage` qui survit aux redémarrages de conteneurs. Les deux variantes de plateforme le prennent en charge différemment :

- **Cloud Run** — `DokuWiki_Common` déclare un unique compartiment de données **Cloud Storage** et le monte sur `/storage` en tant que volume gcs_volume nommé `dokuwiki-data` via **gcsfuse** (`implicit-dirs`, `stat-cache-ttl=60s`, `type-cache-ttl=60s`). Le nom du compartiment correspond au compartiment réellement créé par le socle : `gcs-${application_name}${tenant_resource_prefix}-data` (portée application). Listez-le avec :
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/       # bucket name is in the platform Outputs
  ```
- **GKE** — la variante GKE remplace `gcs_volumes = []` et monte à la place un **PersistentVolumeClaim de type bloc** sur `/storage` (`stateful_pvc_enabled = true`, `stateful_pvc_mount_path = "/storage"`). Un PVC de type bloc gère le verrouillage des fichiers plats de DokuWiki bien mieux que gcsfuse, de sorte que `module_storage_buckets` est vide sur GKE.

---

## 5. Premier administrateur et sondes de santé {#5-first-administrator-and-health-probes}

- **Premier administrateur.** Sur un wiki sans configuration ni utilisateurs, l'entrypoint exécute le programme d'installation de DokuWiki uniquement sur `127.0.0.1` : l'administrateur `admin` avec le mot de passe généré, lecture autorisée pour tout le monde, écriture autorisée pour les utilisateurs connectés, pas d'auto-inscription. Le résultat est écrit dans `/storage`, de sorte qu'il persiste pendant toute la durée de vie du volume. `/install.php` n'est pas nécessaire. Si le programme d'installation échoue, le conteneur s'arrête et est redémarré. Avec `container_image_source = "prebuilt"` et l'image standard, cette étape ne s'exécute pas et `/install.php` reste ouvert jusqu'à ce que vous l'ayez configuré.
- **Pas de migrations automatiques.** Il n'y a pas de base de données ni de job de migration ; la mise à niveau de l'image déploie simplement le nouveau code du moteur PHP/wiki qui lit les mêmes données `/storage`.
- **Sondes de santé.** Les sondes de démarrage, de vivacité (liveness) et de disponibilité (readiness) par défaut sont toutes des requêtes HTTP ciblant le chemin racine `/` — DokuWiki y sert sa page d'accueil sans authentification, de sorte que la sonde réussit dès qu'Apache est opérationnel et que `/storage` est amorcé. Le démarrage autorise une fenêtre modeste (délai initial de 10s) ; DokuWiki démarre en quelques secondes car il n'y a pas de base de données à migrer.

---

Pour la configuration spécifique à DokuWiki et orientée utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[DokuWiki_GKE](DokuWiki_GKE.md)** et **[DokuWiki_CloudRun](DokuWiki_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [DokuWiki sur Google Cloud Run](DokuWiki_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [DokuWiki sur GKE Autopilot](DokuWiki_GKE.md) — cette configuration déployée sur GKE.
