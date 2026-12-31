---
title: "Radicale Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Radicale — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Radicale_Common.md @ 2ea88681 sha256:223b6f7ecb5e -->

# Radicale Common — Configuration d'application partagée {#radicale-common--shared-application-configuration}

`Radicale_Common` est la **couche application partagée** pour Radicale. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Radicale sur laquelle s'appuient à la fois [Radicale_GKE](Radicale_GKE.md) et [Radicale_CloudRun](Radicale_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Radicale, consultez les guides de plateforme ([Radicale_GKE](Radicale_GKE.md), [Radicale_CloudRun](Radicale_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Radicale_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Encapsule `ghcr.io/kozea/radicale` (thin-wrap) avec un build personnalisé pour permettre l'intégration du point d'entrée cloud | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Aucun** — Radicale est un stockage purement basé sur le système de fichiers (`database_type = "NONE"`) | §3 ci-dessous et guides de plateforme |
| Authentification | **Aucun compte administrateur par défaut intégré** — génère un vrai secret `ADMIN_PASSWORD` et le hache dans un fichier htpasswd à chaque démarrage | §2 ci-dessous |
| Stockage objet | Déclare le compartiment (bucket) **Cloud Storage** `storage` qui héberge `/var/lib/radicale` | Sortie `storage_buckets` |
| Alimentation des collections | Définit le job d'initialisation par défaut `seed-default-collections` qui contourne la restriction MKCOL de Cloud Run | §4 ci-dessous |
| Contrôles de santé | Fournit les sondes de démarrage et de vivacité par défaut ciblant `/` | §Observabilité dans les guides de plateforme |

---

## 2. Aucun compte administrateur par défaut — un vrai secret généré {#2-no-default-admin-account--a-real-generated-secret}

Radicale se distingue des applications de ce catalogue par le fait qu'il ne comporte **aucun identifiant par défaut amont sur lequel alerter**. Son paramètre `auth.type` a pour valeur par défaut `denyall` — chaque requête est rejetée — tant qu'un fichier htpasswd n'est pas explicitement configuré. Il n'y a pas de mot de passe "admin/admin" ou de première connexion bien connu intégré dans l'image.

`Radicale_Common` comble cette lacune par lui-même :

- Génère un vrai secret `random_password.admin_password` aléatoire de 24 caractères.
- Le stocke dans Secret Manager en tant que `secret-<wrapper_prefix>-admin-password`.
- L'expose en tant que `secret_ids = { ADMIN_PASSWORD = ... }` (transmis sous la forme de `module_secret_env_vars`) et `secret_values = { ADMIN_PASSWORD = ... }` (transmis sous la forme de `module_explicit_secret_values` / `explicit_secret_values` pour le chemin SecretSync de GKE).
- Injecte également une variable d'environnement en clair `ADMIN_USERNAME`, avec pour valeur par défaut `admin`.

Le point d'entrée cloud (intégré dans l'image personnalisée, voir la §4 des guides de plateforme et `scripts/entrypoint.sh`) hache `ADMIN_PASSWORD` avec **bcrypt** (le module `bcrypt` de Python, déjà inclus dans le venv de l'image officielle) pour en faire une ligne au format htpasswd, et réécrit à la fois le fichier htpasswd et la configuration INI de Radicale **à chaque démarrage du conteneur** — pas seulement au premier démarrage. Radicale ne possède aucune table d'utilisateurs permettant de vérifier si le système est "déjà initialisé" ; la régénération à chaque démarrage constitue donc la conception la plus simple qui (a) autorépare un fichier htpasswd perdu ou corrompu et (b) prend en compte un secret `ADMIN_PASSWORD` pivoté immédiatement lors du redémarrage suivant, sans étape de réconciliation séparée.

```bash
gcloud secrets versions access latest --secret=secret-<wrapper_prefix>-admin-password --project "$PROJECT"
```

---

## 3. Moteur de base de données — aucun {#3-database-engine--none}

Radicale n'utilise **aucune** base de données de quelque nature que ce soit — ni SQL, ni NoSQL, ni embarquée. Chaque calendrier et carnet d'adresses (« collection ») est un simple répertoire sur disque contenant un fichier iCalendar (`.ics`) ou vCard (`.vcf`) par élément, ainsi qu'un fichier de métadonnées JSON `.Radicale.props` décrivant la collection elle-même. Il s'agit du format sur disque documenté et stable de Radicale (le backend de stockage `multifilesystem`), et non d'un détail d'implémentation privé.

Le chemin réel sur disque comporte un segment supplémentaire facile à manquer, confirmé par rapport au paramètre `_get_collection_root_folder()` de `radicale/storage/multifilesystem/base.py` :

```
<filesystem_folder>/collection-root/<username>/<collection-name>/
```

`filesystem_folder` est défini sur `/var/lib/radicale/collections` par le point d'entrée cloud. Par conséquent :

- `database_type = "NONE"` — aucune instance Cloud SQL, base de données ou utilisateur n'est créé pour Radicale.
- Il n'y a **aucun job `db-init`** d'aucune sorte.
- Aucune extension PostgreSQL, aucun plugin MySQL et aucun Redis ne sont impliqués (`enable_redis` est forcé à `false` par les deux modules d'application).

---

## 4. Image de conteneur et build personnalisé {#4-container-image-and-the-custom-build}

Contrairement aux applications de ce catalogue qui déploient directement une image officielle (`container_image_source = "prebuilt"`), `Radicale_Common` utilise un **build d'encapsulation (thin-wrapper) personnalisé** :

```dockerfile
ARG RADICALE_VERSION=3.7.7
FROM ghcr.io/kozea/radicale:${RADICALE_VERSION}

USER root
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh
USER radicale

ENTRYPOINT ["/entrypoint.sh"]
CMD ["--hosts", "0.0.0.0:5232,[::]:5232"]
```

Ce build n'existe **que** pour intégrer le point d'entrée cloud ; aucun autre code d'application n'est modifié.

- **ARG de build spécifique à l'application.** Le Dockerfile lit `RADICALE_VERSION`, et **non** le paramètre générique `APP_VERSION` injecté par le socle (lequel forcerait le tag résolu à `latest`). Lorsque `application_version = "latest"`, la couche Commune épingle le build à `RADICALE_VERSION=3.7.7` ; sinon, la version demandée passe directement.
- **Les tags GHCR n'ont pas de préfixe `v`.** La page des *Releases* GitHub de Radicale affiche des tags tels que `v3.7.7`, mais l'image de conteneur sur `ghcr.io/kozea/radicale` est publiée **sans** le préfixe `v` (`3.7.7`). Un build ciblant le tag préfixé par `v` échoue avec l'erreur `MANIFEST_UNKNOWN` — ce qui a été confirmé lors d'un premier essai de build pour ce module.
- **Responsabilités du point d'entrée cloud.** Radicale ne dispose d'**aucune configuration native par variable d'environnement** — il lit uniquement un fichier de configuration INI, localisé via la variable d'env `RADICALE_CONFIG` (confirmée dans `radicale/__main__.py`) ou via un chemin par défaut compilé. `entrypoint.sh` écrit ce fichier INI ainsi que le fichier htpasswd à chaque démarrage (voir §2), puis passe le relais au point d'entrée CLI propre de l'image (`/app/bin/python /app/bin/radicale`).

---

## 5. Le problème MKCOL / Cloud Run {#5-the-mkcol--cloud-run-problem}

Il s'agit du comportement spécifique à une plateforme le plus lourd de conséquences dans ce module — résultat de trois phases de débogage distinctes en direct pour isoler la cause racine à chaque niveau.

**Le problème.** La création d'*une nouvelle* collection (calendrier ou carnet d'adresses) via le protocole standard CalDAV/CardDAV requiert la méthode HTTP WebDAV `MKCOL`. Confirmé en direct :

- **Sur Cloud Run**, le frontal de Google (GFE) rejette `MKCOL` en périphérie avec une page d'erreur générique "400 Bad Request" de Google — la requête n'atteint jamais le conteneur Radicale. Toutes les autres méthodes testées (GET, PUT, PROPFIND) passent sans problème ; cette restriction est spécifique à MKCOL. Les services Cloud Run ne disposent pas non plus d'**accès shell/exec**, il n'y a donc aucun moyen pour un opérateur de créer manuellement une collection après coup non plus. Sans solution de contournement, un déploiement `Radicale_CloudRun` récent serait incapable de créer *le moindre* calendrier — que ce soit via un client standard (Apple Calendar, Thunderbird, DAVx5) ou même via la propre interface web de Radicale, qui émet également des requêtes MKCOL en interne.
- **Sur GKE**, un service L4 LoadBalancer standard n'a **pas** cette restriction — `MKCOL` fonctionne de manière native (confirmé en direct : `201 Created`).

**La solution — `seed-default-collections`.** `Radicale_Common` définit un job d'initialisation par défaut (`execute_on_apply = true`, exécutant `scripts/seed-default-collections.sh` à l'intérieur d'un conteneur `alpine:3` standard) qui crée un « Default Calendar » et un « Default Address Book » pour l'utilisateur administrateur en écrivant la structure de répertoires et le fichier de métadonnées `.Radicale.props` **directement sur le volume de stockage** — un conteneur simple doté d'un accès direct au système de fichiers, sans aucune couche HTTP/GFE impliquée. Vérifié en direct : une fois ce job exécuté, un appel `PROPFIND` sur le principal de l'utilisateur administrateur liste correctement les deux collections ensemencées avec les types de ressources CalDAV/CardDAV appropriés, et un véritable événement de calendrier (`VEVENT`) peut y être créé (`PUT`) et mis à jour (`GET`) avec succès.

**La subtilité GKE + PVC.** Le job d'ensemencement est un job commun aux modules Cloud-Run et GKE Common qui ne monte que le compartiment GCS `storage` (`mount_gcs_volumes = ["storage"]`) — il ne peut pas se connecter au PVC de type bloc d'un StatefulSet (un job Kubernetes ne peut pas monter un PVC `ReadWriteOnce` déjà détenu par un Pod en cours d'exécution). Par conséquent, sur `Radicale_GKE` avec `stateful_pvc_enabled = true` (le paramètre de production recommandé), les écritures du job d'ensemencement atterrissent dans le compartiment GCS par ailleurs inutilisé et les collections par défaut n'apparaissent **pas** automatiquement. C'est inoffensif (pas d'erreur, pas de plantage) — cela signifie simplement que les opérateurs utilisant GKE+PVC doivent créer leur premier calendrier via un client CalDAV réel ou un appel `curl -X MKCOL` direct (confirmé fonctionnel) au lieu d'attendre les valeurs par défaut pré-ensemencées. Sur GKE **sans** PVC (mode de déploiement basé sur GCS — ce n'est pas la configuration de production recommandée), les écritures du job d'ensemencement atterrissent dans le même compartiment que celui utilisé par l'application, de sorte que les valeurs par défaut y apparaissent également.

Les jobs que vous ajoutez s'exécutent en parallèle de celui-ci. Pour modifier ou ignorer l'ensemencement, fournissez un job portant le même nom ; il remplacera celui intégré.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage et de vivacité émettent toutes deux une requête **HTTP GET `/`**. Radicale ne dispose d'aucun point de terminaison de santé dédié ; le chemin racine renvoie une redirection non authentifiée `302` vers son interface web (`/.web`) — confirmé en direct — et à la fois Cloud Run et Kubernetes considèrent toute réponse 2xx–3xx comme un résultat de sonde sain.

- **Sonde de démarrage** — `initial_delay = 15s`, `timeout = 5s`, `period = 10s`, `failure_threshold = 10`.
- **Sonde de vivacité (liveness)** — `initial_delay = 30s`, `timeout = 5s`, `period = 30s`, `failure_threshold = 3`.

---

## 7. Stockage objet et fonctionnement à instance unique {#7-object-storage-and-single-instance-operation}

Un unique compartiment **Cloud Storage** est déclaré ici et provisionné par le socle :

- **`name_suffix = "storage"`**, classe de stockage **STANDARD**, avec `public_access_prevention = "enforced"`.
- Sur Cloud Run, il prend toujours en charge `/var/lib/radicale` via GCS FUSE.
- Sur GKE, il prend en charge `/var/lib/radicale` via GCS FUSE **sauf si** `stateful_pvc_enabled = true`, auquel cas un véritable PVC de type bloc prend le relais sur le même chemin de montage (`enable_gcs_storage_volume` est automatiquement défini sur `false` pour éviter un double montage) et le compartiment GCS n'est plus utilisé comme point de montage (bien que le job d'ensemencement puisse continuer d'y écrire — voir §5).

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~radicale"
```

**Pourquoi le fonctionnement à instance unique importe ici.** Le backend de stockage `multifilesystem` de Radicale utilise **un verrouillage de fichiers au niveau du système d'exploitation**, que GCS FUSE ne prend pas en charge de manière fiable. `max_instance_count` est épinglé à `1` sur les deux plates-formes précisément pour que cela ne devienne jamais un véritable problème de concurrence — Radicale lui-même documente une variante de stockage `multifilesystem_nolock` comme étant explicitement réservée à un processus unique, confirmant qu'il s'agit d'une authentique contrainte amont, et non d'une précaution par défaut de la plateforme. Pour un déploiement de production, préférez `Radicale_GKE` avec `stateful_pvc_enabled = true`, qui offre à Radicale de véritables verrouillages de fichiers POSIX au lieu des sémantiques plus faibles de GCS FUSE.

---

Pour la configuration spécifique à Radicale et orientée utilisateur (variables par groupe, sorties, et méthode pour explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Radicale_GKE](Radicale_GKE.md)** et **[Radicale_CloudRun](Radicale_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Radicale sur Google Cloud Run](Radicale_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Radicale sur GKE Autopilot](Radicale_GKE.md) — cette configuration déployée sur GKE.
