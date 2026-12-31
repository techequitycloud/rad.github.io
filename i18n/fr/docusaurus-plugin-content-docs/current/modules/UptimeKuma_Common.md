---
title: "Uptime Kuma Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Uptime Kuma — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/UptimeKuma_Common.md @ 2ea88681 sha256:0603157260dc -->

# Uptime Kuma Common — Configuration d'application partagée {#uptime-kuma-common--shared-application-configuration}

`UptimeKuma_Common` est la **couche application partagée** pour Uptime Kuma. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Uptime Kuma sur laquelle s'appuient à la fois [UptimeKuma_CloudRun](UptimeKuma_CloudRun.md) et la variante GKE, afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas d'entrées d'UI de déploiement propres —, mais comprendre ce qu'elle fournit permet de saisir les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Uptime Kuma, consultez le guide de plateforme ([UptimeKuma_CloudRun](UptimeKuma_CloudRun.md)) et les guides de socle ([App_CloudRun](App_CloudRun.md), [App_GKE](App_GKE.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par UptimeKuma_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Construit une **image personnalisée** légère `FROM louislam/uptime-kuma:<tag>` (tag `1.23.17`, une version exacte de la branche stable v1) via Cloud Build, en modifiant le mode journal en dur de SQLite pour assurer la sécurité avec NFS (voir la section §2), avec la mise en miroir Artifact Registry activée | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **`database_type = "NONE"`** — Uptime Kuma v1 utilise une base de données SQLite intégrée sous `/app/data` ; pas de Cloud SQL, pas d'Auth Proxy | Section §Database dans le guide de plateforme |
| Secrets | Un seul : `ADMIN_PASSWORD`, le premier mot de passe généré de l'utilisateur `admin`. Tous les autres identifiants résident dans la base de données SQLite | Sorties `secret_ids`, `secret_values` et `admin_password_secret_id` |
| Stockage objet | Expose une **liste `storage_buckets` vide** — la persistance provient du volume NFS du socle, et non de GCS | Sortie `storage_buckets` |
| Jobs d'initialisation | Aucun par défaut — Uptime Kuma crée son schéma SQLite au premier démarrage ; les jobs fournis par l'utilisateur sont pris en compte s'ils sont renseignés | `initialization_jobs` dans la configuration |
| Port du conteneur | `3001` — le port d'écoute natif d'Uptime Kuma | Câblage du service et des sondes |
| Sondes de santé | Sondes HTTP de démarrage (`/`, délai initial de 30 s, 30 échecs à 10 s) et de vivacité (`/`, délai de 30 s, 3 échecs à 30 s) par défaut sur le port 3001 | Section §Observability dans le guide de plateforme |

---

## 2. Image de conteneur — un build personnalisé modifie SQLite pour la sécurité NFS {#2-container-image--custom-build-patches-sqlite-for-nfs-safety}

`UptimeKuma_Common` définit `image_source = "custom"` ainsi qu'un véritable `container_build_config` (`enabled = true`, `dockerfile_path = "Dockerfile"`, `context_path = "."`) pointant vers `UptimeKuma_Common/scripts/Dockerfile`. Ce Dockerfile est une couche légère `FROM louislam/uptime-kuma:${APPLICATION_VERSION}` qui modifie une ligne à la source : Uptime Kuma définit inconditionnellement `PRAGMA journal_mode = WAL` à chaque démarrage (codé en dur dans `server/database.js`, non configurable via une variable d'environnement). Le mode WAL repose sur un verrouillage de plage d'octets en mémoire partagée entre le fichier de base de données et son fichier auxiliaire `-wal`, que le volume `/app/data` adossé à NFS utilisé par cette application pour la durabilité ne prend pas en charge de manière fiable — cette combinaison a produit des erreurs `SQLITE_CORRUPT` constatées. Le build modifie le PRAGMA pour utiliser plutôt le mode `DELETE`, qui ne nécessite qu'un verrouillage standard sur l'ensemble du fichier, géré correctement par NFS (au prix d'un fsync par commit — un compromis acceptable pour une application de surveillance à faibles écritures). Les éléments `ENTRYPOINT`/`CMD` de l'image de base restent par ailleurs inchangés. `enable_image_mirroring = true` pousse ensuite l'image construite dans l'Artifact Registry du projet afin que les tirages en production ne dépendent jamais de la disponibilité de Docker Hub ou de ses limites de taux.

Le `application_version` par défaut est `1.23.17`, une version exacte de la branche stable v1, qui stocke tout l'état dans une base SQLite intégrée. Inspectez l'image construite et mise en miroir :

```bash
gcloud artifacts repositories list --project "$PROJECT" --location "$REGION"
gcloud artifacts docker images list "$REGION-docker.pkg.dev/$PROJECT/<repo>" \
  --filter="package~uptime-kuma"
```

---

## 3. Pas de base de données, un seul secret {#3-no-database-one-secret}

Uptime Kuma v1 conserve tout — moniteurs, historique des tests, paramètres de notification, pages de statut et utilisateur administrateur — dans une **base de données SQLite intégrée** sous `/app/data`. Par conséquent, cette couche :

- fixe `database_type = "NONE"` et `enable_cloudsql_volume = false` (pas d'instance Cloud SQL, pas de sidecar Auth Proxy, pas de job `db-init`) ;
- génère le premier mot de passe de l'utilisateur `admin`, le conserve dans Secret Manager (sortie `admin_password_secret_id`) et le transmet au conteneur sous la forme `ADMIN_PASSWORD` via `secret_ids` et `secret_values`. `scripts/first-admin.js` s'exécute à chaque démarrage du conteneur : si Uptime Kuma n'a pas encore d'utilisateur, il lance Uptime Kuma sur une adresse accessible uniquement par le conteneur et crée l'utilisateur. Un utilisateur existant n'est jamais modifié. Si le résultat est incertain, le conteneur s'arrête avant que le site ne soit public.

Listez le secret et confirmez qu'aucune instance SQL n'existe pour le déploiement :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~uptimekuma"
gcloud sql instances list --project "$PROJECT"
```

---

## 4. Persistance — SQLite sur le volume NFS {#4-persistence--sqlite-on-the-nfs-volume}

L'état résidant dans un fichier SQLite, la durabilité dépend de **l'endroit où ce fichier réside**. Les modules d'application utilisent par défaut `enable_nfs = true` avec `nfs_mount_path = "/app/data"`, de sorte que le socle monte un partage Cloud Filestore (NFS) sur le répertoire de données d'Uptime Kuma. La base de données, les fichiers importés et les paramètres survivent ainsi aux redémarrages, aux nouvelles révisions et aux événements de mise à l'échelle.

Deux règles opérationnelles découlent directement de l'utilisation de SQLite sur NFS :

1. **Le chemin de montage doit rester `/app/data`.** Tout autre chemin amènerait Uptime Kuma à écrire sur le disque éphémère du conteneur — entraînant une perte de données totale au redémarrage suivant.
2. **N'exécutez qu'un seul rédacteur.** SQLite est une base de données à rédacteur unique qui compte sur le serveur NFS pour honorer les verrous de fichiers ; maintenez `max_instance_count = 1` en production pour éviter les conflits de verrouillage ou la corruption.

```bash
gcloud filestore instances list --project "$PROJECT"
gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" \
  --format="yaml(spec.template.spec.volumes)"
```

---

## 5. Valeurs par défaut du runtime {#5-runtime-defaults}

Les ressources et les paramètres de mise à l'échelle par défaut de la couche sont dimensionnés pour une charge de travail de surveillance typique :

- **CPU/mémoire** — `1000m` / `512Mi` par instance ; largement suffisant pour des dizaines de moniteurs.
- **Mise à l'échelle** — `min_instance_count = 1` / `max_instance_count = 10` à cette couche ; la variante CloudRun surcharge ces valeurs (`min = 0`, `max = 3`) — consultez la section Pièges du guide de plateforme pour comprendre pourquoi la surveillance de production requiert `min = 1` et `max = 1`.
- **CPU toujours alloué** — défini dans la variante de plateforme (`cpu_always_allocated = true`) : le planificateur de tests d'Uptime Kuma s'exécute au sein du processus sans requête entrante, le CPU ne doit donc pas être bridé entre les requêtes.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les deux sondes sont des requêtes HTTP `GET /` sur le port `3001` — Uptime Kuma sert sa racine sans authentification avec un code HTTP 200 dès que le serveur Node.js est opérationnel.

- **Sonde de démarrage (startup)** — HTTP `/`, délai initial de 30 s, période de 10 s, seuil d'échec de 30. Cela autorise jusqu'à 30 + (30 × 10) = 330 secondes à compter du démarrage du conteneur, ce qui couvre la création du schéma SQLite au premier démarrage sur un montage NFS froid.
- **Sonde de vivacité (liveness)** — HTTP `/`, délai initial de 30 s, période de 30 s, seuil d'échec de 3.

Il n'y a pas d'autre point de terminaison de santé authentifié à configurer — le chemin racine est public, les sondes fonctionnent donc sans traitement particulier sur Cloud Run comme sur GKE.

---

Pour la configuration spécifique à Uptime Kuma et destinée à l'utilisateur (variables par groupe, sorties et méthodes d'exploration de chaque service depuis la console et la CLI), consultez le guide de plateforme :
**[UptimeKuma_CloudRun](UptimeKuma_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Uptime Kuma sur Google Cloud Run](UptimeKuma_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Uptime Kuma sur GKE Autopilot](UptimeKuma_GKE.md) — cette configuration déployée sur GKE.
