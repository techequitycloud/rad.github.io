---
title: "Seerr Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Seerr — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Seerr_Common.md @ 2ea88681 sha256:9a66c31287c2 -->

# Seerr Common — Configuration d'application partagée {#seerr-common--shared-application-configuration}

`Seerr_Common` est la **couche application partagée** pour Seerr. Elle n'est pas
déployée seule ; à la place, elle fournit la configuration
spécifique à Seerr sur laquelle s'appuient à la fois [Seerr_GKE](Seerr_GKE.md)
et [Seerr_CloudRun](Seerr_CloudRun.md), afin que les deux variantes de plateforme
se comportent de manière identique là où cela compte.
Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas
ses propres entrées d'UI de déploiement — mais comprendre ce qu'elle fournit explique
les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Seerr, consultez les guides
de plateforme ([Seerr_GKE](Seerr_GKE.md), [Seerr_CloudRun](Seerr_CloudRun.md))
et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce qu'est Seerr {#1-what-seerr-is}

Seerr est la **fusion de février 2026 entre Jellyseerr et Overseerr** en un
seul projet — une interface de demandes sous licence MIT, affichant environ 11,9k étoiles
(chiffre pré-fusion), qui se place devant un serveur média Jellyfin, Plex ou Emby. Les
utilisateurs parcourent et demandent des titres ; un administrateur approuve la demande, et
Seerr appelle les API de Sonarr et Radarr pour déclencher l'acquisition. L'image officielle
est `ghcr.io/seerr-team/seerr` — ce catalogue utilise correctement ce chemin
et non l'ancien, désormais remplacé `ghcr.io/fallenbagel/jellyseerr`.

## 2. Ce que fournit cette couche {#2-what-this-layer-provides}

| Zone | Fourni par Seerr_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | L'image authentiquement pré-construite `ghcr.io/seerr-team/seerr` — aucun build personnalisé | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | PostgreSQL 15, avec la variable d'environnement `DB_TYPE=postgres` définie inconditionnellement | §3 ci-dessous |
| Authentification | Génère le mot de passe de l'administrateur dans **Secret Manager** et remplace la commande de démarrage du conteneur, ce qui crée l'administrateur avant que Seerr n'écoute et ferme l'assistant de configuration public | Sortie `admin_password_secret` du déploiement de la plateforme ; §8 ci-dessous |
| Stockage objet | Déclare le bucket **Cloud Storage** `storage` qui prend en charge `/app/config`, avec un correctif de permissions spécifique à GKE | Sortie `storage_buckets` ; §5 ci-dessous |
| Tests de santé | Fournit les sondes de démarrage / de vivacité par défaut ciblant `/api/v1/status` | §6 ci-dessous |

## 3. Le piège DB_TYPE {#3-the-db_type-trap}

La logique de sélection de la source de données de Seerr, confirmée par la lecture de `/app/dist/datasource.js`
à l'intérieur de l'image en cours d'exécution :

```js
exports.isPgsql = process.env.DB_TYPE === 'postgres';
```

Si `DB_TYPE` n'est pas défini exactement sur `postgres`, Seerr bascule
silencieusement sur un fichier de base de données SQLite interne au conteneur — aucune erreur,
aucun avertissement, et un déploiement qui semble par ailleurs complètement sain. Chaque écriture,
y compris chaque paramètre que vous modifiez, va dans un fichier effacé lors du redémarrage
suivant ou d'un démarrage à froid. C'est la même catégorie de bug « le déploiement semble réussi,
les données disparaissent silencieusement sans persistance » que ce catalogue a documentée
dans d'autres modules (`SYMFONY__ENV__DATABASE_DRIVER` de Wallabag, vérifications faibles « est-ce installé ? » de
Nextcloud et Twenty).

`Seerr_Common` comble cette lacune de manière inconditionnelle :

```hcl
environment_variables = merge(
  { DB_TYPE = "postgres" },
  var.environment_variables
)
```

`DB_TYPE` est listé en premier dans l'appel `merge()` afin que
les propres paramètres `environment_variables` d'un appelant ne puissent pas le supprimer
silencieusement, à moins qu'il ne définisse explicitement `DB_TYPE` sur
autre chose.

Les variables de connexion de Seerr suivent par ailleurs la nomenclature standard du socle —
`DB_HOST` / `DB_PORT` (valeur par défaut `5432`) / `DB_USER` / `DB_NAME`
(valeur par défaut `seerr`) — **à l'exception du mot de passe**, que Seerr lit sous
le nom `DB_PASS` et non `DB_PASSWORD` (confirmé par la même source
`datasource.js`). Les deux modules d'application définissent `db_password_env_var_name = "DB_PASS"`
pour faire correspondre les deux.
Les migrations s'exécutent automatiquement : le fichier `dist/index.js` de Seerr appelle
`dbConnection.runMigrations()` à chaque démarrage, il n'y a donc **pas de job de migration / `db-init`
séparé dans ce module.**

## 4. Deux éléments d'état distincts {#4-two-distinct-pieces-of-state}

C'est le fait le plus important et le moins évident concernant le modèle de stockage
de Seerr, découvert par inspection directe du conteneur plutôt que par la
documentation :

```bash
docker exec <container> ls /app/config
# settings.json  settings.old.json  db/  logs/
```

Même avec PostgreSQL entièrement configuré et connecté, Seerr écrit toujours ses
**propres paramètres d'application** — serveurs médias connectés (Jellyfin/Plex/Emby),
curseurs de découverte, agents de notification — dans un simple fichier `settings.json`
situé sous `CONFIG_DIRECTORY` (valeur par défaut `/app/config`). PostgreSQL détient
les données des utilisateurs et des demandes ; `settings.json` détient tout le reste,
et cela est vrai **quel que soit le moteur de base de données**. Un volume persistant
sur `/app/config` est requis en plus de la connexion Postgres, sous peine de perdre
chaque choix de configuration au niveau de l'application lors du prochain démarrage à froid,
même si l'historique des demandes dans Postgres reste intact.

`Seerr_Common` monte un volume basé sur GCS à cet emplacement chaque fois
que `enable_gcs_storage_volume = true` (valeur par défaut sur les deux plateformes).

## 5. Le bug UID/GID de GKE GCS-FUSE {#5-the-gke-gcs-fuse-uidgid-bug}

Le conteneur de Seerr s'exécute en tant que `uid=1000/gid=1000` (l'utilisateur `node` —
confirmé via `docker run ghcr.io/seerr-team/seerr id`) et tente au premier démarrage
`mkdir '/app/config/logs/'`.

- **Sur Cloud Run**, l'intégration gcsfuse native de la plateforme applique
  automatiquement `uid:1000/gid:1000` au volume monté — cela fonctionne sans
  configuration supplémentaire.
- **Sur GKE**, le **pilote CSI GCS FUSE n'attribue pas par défaut un UID inscriptible.**
  Sans correction explicite, le point de montage appartient à root et le conteneur non-root
  entre dans une boucle de plantage (crash-loop) avec `EACCES: permission denied`.

`Seerr_Common` résout ce problème uniformément pour les deux plateformes avec des
options `mount_options` explicites sur le volume de stockage qu'il déclare :

```hcl
locals {
  _seerr_extra_storage_volumes = var.enable_gcs_storage_volume ? [
    {
      name       = "storage"
      mount_path = "/app/config"
      read_only  = false
      mount_options = [
        "implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
        "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775",
      ]
    }
  ] : []
}
```

Les options `uid`/`gid`/`file-mode`/`dir-mode` sont sans effet (no-op)
sur Cloud Run et cruciales sur GKE. C'est une catégorie de bugs connue dans ce catalogue —
le constat généralisé à toute la flotte « GKE gcsfuse UID/GID permission denied » a
été rencontré et corrigé précédemment sur les variantes GKE de Paperless, CodeServer et
CloudBeaver ; Seerr est la dernière instance confirmée, corrigée désormais à ce niveau
de la couche partagée pour que les deux modules d'application en héritent de manière identique.

## 6. Valeurs par défaut des sondes de santé {#6-health-probe-defaults}

Les sondes de démarrage et de vivacité ciblent toutes deux **`GET /api/v1/status`**, qui
renvoie une réponse non authentifiée `200` au format JSON (`{"version":...,"commitTag":...}`)
une fois que l'application est prête — ce qui a été confirmé via des tests locaux de
conteneur et un déploiement actif sur les deux plateformes.

- **Sonde de démarrage (startup probe)** — `initial_delay = 20s`, `timeout = 10s`, `period = 15s`,
  `failure_threshold = 20`.
- **Sonde de vivacité (liveness probe)** — `initial_delay = 30s`, `timeout = 5s`, `period = 30s`,
  `failure_threshold = 3`.

## 7. Image pré-construite — pas de build personnalisé {#7-prebuilt-image--no-custom-build}

Contrairement aux applications de ce catalogue qui superposent un Dockerfile personnalisé
mince sur une image en amont, `Seerr_Common` définit `image_source = "prebuilt"` et
`container_build_config.enabled = false`. Il n'y a ni Dockerfile ni étape de build.
Le socle déploie `ghcr.io/seerr-team/seerr` directement avec le tag `application_version` demandé.
L'image n'est pas modifiée ; seule sa commande de démarrage est remplacée (voir la section §8).

## 8. L'administrateur {#8-the-administrator}

Un nouveau site Seerr affiche son assistant de configuration à n'importe quel visiteur.
Quiconque se connecte en premier avec un compte Plex, Jellyfin ou Emby devient administrateur,
et tant qu'aucun serveur média n'est connecté, un visiteur peut nommer son propre serveur.

`Seerr_Common` résout ce problème. Il génère le mot de passe de l'administrateur, le stocke dans
Secret Manager (`secret-<resource-prefix>-<application-name>-admin-password`) et définit la commande de démarrage du conteneur
sur un petit script, `seerr-first-admin.js`. Le script s'exécute avant que Seerr n'écoute
et lance ensuite Seerr, de sorte que rien n'est accessible avant que l'administrateur n'existe :

- **Un site sans utilisateur.** Le script crée un administrateur local avec l'e-mail
  situé dans `admin_email` et le mot de passe généré. Il marque le site comme configuré
  avec le type de serveur média dans `media_server_type` (`jellyfin`, `emby` ou `plex`)
  et désactive la connexion via un serveur média. L'assistant de configuration public n'est
  plus proposé.
- **Un site configuré par ce script, sans serveur connecté pour l'instant.** Le type de
  serveur média suit `media_server_type`, ce qui permet de le modifier et de l'appliquer
  à nouveau. Une fois qu'un serveur est connecté, la variable est ignorée.
- **Tout autre site** (il possède des utilisateurs et sa propre configuration). Rien n'est modifié.

Après l'installation, le propriétaire lit le mot de passe
(`gcloud secrets versions access latest --secret=<admin_password_secret>`), se connecte
sur `/login` avec l'e-mail et le mot de passe (connexion « Compte Seerr »),
et renseigne le serveur média sous Paramètres. Pour Jellyfin ou Emby, il s'agit de l'adresse
du serveur et d'une clé API créée dans le tableau de bord du serveur média ; jusque-là, la
clé stockée est un texte fictif. Pour permettre aux utilisateurs du serveur média de se connecter,
le propriétaire active ensuite la connexion via le serveur média sous Paramètres → Utilisateurs.

La connexion d'un serveur Plex avec cet administrateur local n'a pas été testée.

## 9. Concurrence à écriture unique {#9-single-writer-concurrency}

La propre variable `max_instance_count` de `Seerr_Common` a pour valeur par défaut `1`,
car `settings.json` est un fichier mutable unique plutôt qu'une base de données avec
des écritures transactionnelles — des instances simultanées risquent une course d'écriture perdue
sur ce fichier.

**Cette valeur par défaut n'est cependant pas celle qui atteint réellement un déploiement** :
les propres variables `max_instance_count` de `Seerr_CloudRun` et `Seerr_GKE`
ont toutes deux pour valeur par défaut `5`, et chaque variante transmet
`var.max_instance_count` dans `Seerr_Common`, remplaçant sa valeur par défaut interne
de `1`. Les opérateurs qui ont besoin du comportement conservateur
sûr avec un seul écrivain doivent définir `max_instance_count = 1` explicitement au niveau du module d'application.

---

Pour la configuration spécifique à Seerr orientée utilisateur (variables par groupe,
sorties et comment explorer chaque service depuis la Console et la CLI), consultez les guides
de plateforme : **[Seerr_GKE](Seerr_GKE.md)** et
**[Seerr_CloudRun](Seerr_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Seerr sur Google Cloud Run](Seerr_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Seerr sur GKE Autopilot](Seerr_GKE.md) — cette configuration déployée sur GKE.
