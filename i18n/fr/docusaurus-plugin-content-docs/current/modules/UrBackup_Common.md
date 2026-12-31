---
title: "UrBackup Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module UrBackup — paramètres de la couche application utilisés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/UrBackup_Common.md @ 2ea88681 sha256:d5cababa7ce1 -->

# UrBackup Common — Configuration partagée de l'application {#urbackup-common--shared-application-configuration}

`UrBackup_Common` est la **couche application partagée** pour UrBackup. Elle n'est pas déployée seule ; à la place, elle fournit la configuration spécifique à UrBackup sur laquelle s'appuie [UrBackup_GKE](UrBackup_GKE.md). Les utilisateurs finaux ne configurent jamais directement cette couche (elle ne possède aucune entrée d'UI de déploiement propre), mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut visibles dans la documentation de la plateforme.

**GKE uniquement.** Le protocole client d'UrBackup nécessite trois ports TCP bruts (backend FastCGI `55413`, interface web directe `55414`, transfert client en mode Internet `55415`) ainsi qu'une diffusion UDP de découverte LAN (`35622`-`35623`) accessibles simultanément. L'ingress de Cloud Run (le GFE) est limité au HTTP(S) sur un seul port et ne peut pas exposer de TCP brut multiport ni le moindre UDP. De véritables clients de sauvegarde s'exécutent sur les propres PC des utilisateurs en dehors de ce projet GCP et se connectent directement sur ces ports — même une variante Cloud Run « interface de gestion uniquement » offrirait peu de valeur, puisque le protocole de transfert de données de sauvegarde réel ne pourrait jamais l'atteindre. Il s'agit du même type de contrainte architecturale que les autres modules **Common + GKE uniquement** de ce catalogue (Kopia, RocketChat, Immich, Temporal, Prowlarr, VictoriaMetrics, Plausible, LobeChat, Supabase, Woodpecker), en pire : il ne s'agit pas d'un verbe ou d'une négociation bloqué(e) (comme l'exigence TLS+ALPN de Kopia ou le rejet WebDAV de GoToSocial `MKCOL`), mais d'une classe entière de ports (TCP multiport et UDP) que le modèle d'ingress de Cloud Run ne peut exprimer sous aucune configuration.

Pour l'infrastructure qui provisionne et exécute réellement UrBackup, consultez le guide de plateforme [UrBackup_GKE](UrBackup_GKE.md) et les guides de socle ([App_GKE](App_GKE.md), [App_Common](App_Common.md)).

> **Non déployé sur un cluster GKE en production.** Ce module a fait l'objet d'une validation statique (`tofu validate`) et son image de conteneur personnalisée a été construite et exécutée localement avec Docker (un montage bind mount explicite à `/var/urbackup`, simulant un volumeMount Kubernetes), ce qui a confirmé que le serveur démarre véritablement et sert une interface web réelle et fonctionnelle. Il n'a cependant pas été déployé sur un cluster GKE en production pendant le développement. Les affirmations comportementales ci-dessous proviennent de la documentation officielle et du code source du projet en amont (`github.com/uroni/urbackup-server-docker`), ainsi de cette vérification locale.

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par UrBackup_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Wrapper léger `FROM uroni/urbackup-server:${URBACKUP_VERSION}` (Docker Hub) plus un point d'entrée redirigeant par liens symboliques ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Magasin de données | Correctif `database_type = "NONE"` — pas de Cloud SQL. Urbackup initialise sa propre base de données SQLite intégrée au premier démarrage | § Comportement de l'application dans le guide de la plateforme |
| Secrets | Un seul : `ADMIN_PASSWORD`, le premier mot de passe généré de l'utilisateur `admin` | Sorties `secret_ids`, `secret_values` et `admin_password_secret_id` |
| Stockage persistant | Déclare un compartiment GCS de secours OPTIONNEL `storage` (non monté par défaut) — ce n'est PAS là que résident les données réelles d'UrBackup, voir la § 3 | Sortie `storage_buckets` |
| Paramètres principaux | Correctifs `container_port = 55414`, dimensionnement à serveur unique (`max_instance_count = 1`), pas de passage à l'échelle à zéro (NOT-scale-to-zero) (`min_instance_count = 1`) | Comportement de l'application dans le guide de la plateforme |
| Tests de santé (health checks) | Fournit des sondes de démarrage/vivacité TCP uniquement sur le port `55414` | § Observabilité dans le guide de la plateforme |

---

## 2. Secrets — le premier mot de passe administrateur {#2-secrets--the-first-administrator-password}

Bien qu'UrBackup n'ait pas d'utilisateur, il ne demande de mot de passe à personne : n'importe quel visiteur de l'interface web (port `55414`) pourrait voir et restaurer toutes les sauvegardes. L'image de base ne possède pas de variable d'environnement documentée pour un compte administrateur.

`UrBackup_Common` génère par conséquent un mot de passe, le conserve dans Secret Manager (sortie `admin_password_secret_id`) et le transmet au conteneur sous la forme de `ADMIN_PASSWORD` par l'intermédiaire des sorties `secret_ids` et `secret_values`. `scripts/first-admin.sh` s'exécute à chaque démarrage du conteneur : si UrBackup n'a pas d'utilisateur, il crée l'utilisateur `admin` à l'aide de l'outil propre d'UrBackup avant que le serveur ne démarre. Un utilisateur existant n'est jamais modifié. Si la réponse est incertaine, le conteneur s'arrête avec une erreur.

---

## 3. Image de conteneur et point d'entrée (entrypoint) {#3-container-image-and-entrypoint}

L'image personnalisée enveloppe `uroni/urbackup-server:<version>` (l'image officielle du Docker Hub, publiée à partir de `github.com/uroni/urbackup-server-docker`) avec un correctif `sed` appliqué au PROPRE point d'entrée de l'image de base et un script de démarrage qui crée le premier administrateur (§ 2). En bref :

```dockerfile
ARG URBACKUP_VERSION=2.5.x
FROM uroni/urbackup-server:${URBACKUP_VERSION}

RUN sed -i \
      -e 's#echo "/backups" > /var/urbackup/backupfolder#mkdir -p /var/urbackup/backups \&\& echo "/var/urbackup/backups" > /var/urbackup/backupfolder#' \
      /usr/bin/entrypoint.sh \
    && grep -q '/var/urbackup/backups' /usr/bin/entrypoint.sh

COPY --chmod=0755 first-admin.sh /usr/bin/first-admin.sh
ENTRYPOINT ["/usr/bin/first-admin.sh"]   # then runs /usr/bin/entrypoint.sh
CMD ["run"]
```

- **ARG de version spécifique à l'application.** Le Dockerfile lit `URBACKUP_VERSION` — et *non* la variable générique `APP_VERSION` injectée par le socle. `application_version =
  "latest"` résout vers la version épinglée `URBACKUP_VERSION=2.5.x`.

**Une version antérieure de ce Dockerfile a tenté une autre approche** — un point d'entrée wrapper séparé qui créait des liens symboliques des deux chemins de données attendus par l'image de base (`/var/urbackup`, `/backups`) vers un volume unique monté au démarrage du conteneur. **Confirmé comme défectueux** via un test local `docker build` + `docker run` : `ln -sfn` ne peut pas remplacer un répertoire existant par un lien symbolique ; il place silencieusement le nouveau lien symbolique *à l'intérieur* du répertoire. L'image de base déclare les deux chemins en tant qu'éléments Docker `VOLUME`, de sorte qu'un simple `docker run` (sans `-v` explicite) les recrée en tant que répertoires avant même que le point d'entrée ne s'exécute, et l'étape de liaison symbolique a échoué exactement de cette manière.

Le correctif modifie à la place un mécanisme sur lequel le conteneur s'appuie déjà : le point d'entrée de base (confirmé en le lisant directement) écrit la destination des données de sauvegarde dans `/var/urbackup/backupfolder` à **chaque démarrage**, de manière inconditionnelle :

```sh
echo "/backups" > /var/urbackup/backupfolder
```

Le fait de modifier cette unique ligne pour écrire `/var/urbackup/backups` au lieu de `/backups` signifie que les données de sauvegarde des clients atterrissent sous le MÊME chemin monté que la base de données, en utilisant un mécanisme de configuration que l'image prend déjà en charge.

**Vérifié localement, pas seulement en théorie :** la construction de cette image et son exécution avec un montage bind mount explicite à `/var/urbackup` (`docker run -v
/tmp/data:/var/urbackup ...` — simulant un volumeMount Kubernetes) ont produit un serveur UrBackup réel et fonctionnel : `backupfolder` a correctement lu `/var/urbackup/backups`, la base de données SQLite s'est initialisée (visible dans les journaux de démarrage sous la forme d'une séquence de lignes « Upgrading database to version N »), et l'interface web a renvoyé une véritable réponse `HTTP 200` intitulée *"UrBackup - Keeps your data safe"* sur le port `55414`.

---

## 4. Stockage persistant — un PVC à `/var/urbackup`, pas GCS {#4-persistent-storage--one-pvc-at-varurbackup-not-gcs}

L'image en amont attend **deux volumes distincts** :

| Chemin | Contenu |
|---|---|
| `/var/urbackup` | La base de données SQLite et la configuration du serveur (emplacement fixé par le `$HOME` de l'utilisateur système `urbackup`, défini dans le script `postinst` du paquet `.deb`) |
| `/backups` (redirigé vers `/var/urbackup/backups` par ce module — voir la § 3) | Les données de sauvegarde de chaque client enregistré (fichiers + images disque optionnelles), dédupliquées entre les sauvegardes incrémentielles de la même arborescence via des **liens physiques (hardlinks)** |

Rien de tout cela ne doit se trouver sur un montage GCS FUSE : gcsfuse ne prend pas en charge les liens physiques dont dépend la déduplication d'UrBackup au sein de l'arborescence des données de sauvegarde, et ses sémantiques de verrouillage de fichiers ne sont pas sûres pour une base de données SQLite en production — le même type de risque de corruption gcsfuse contre SQLite déjà documenté dans le fichier CLAUDE.md de ce catalogue pour d'autres applications. Notez que les liens physiques doivent uniquement fonctionner *au sein* de l'arborescence des données de sauvegarde elle-même (entre différentes sauvegardes incrémentielles) — ils ne **nécessitent pas** que le répertoire de la base de données et le répertoire de sauvegarde partagent le même système de fichiers ; monter les deux sous `/var/urbackup` est une conséquence de la contrainte d'un PVC par StatefulSet du socle, et non une exigence des liens physiques.

`UrBackup_GKE` utilise par conséquent par défaut une réclamation de volume persistant (PVC) de type bloc GKE (`stateful_pvc_enabled = true`) montée directement sur `/var/urbackup`.

Le compartiment GCS `storage` que ce module DÉCLARE (`enable_gcs_storage_volume`, par défaut `false`) est une **voie de secours optionnelle et totalement séparée** — par exemple pour les rapports exportés — et non l'endroit où résident les données réelles d'UrBackup :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
```

---

## 5. Variables d'environnement — PUID/PGID/TZ {#5-environment-variables--puidpgidtz}

Les variables d'environnement documentées de l'image de base sont exposées en tant que variables Common :

| Variable Common | Variable d'env. du conteneur | Valeur par défaut | Objectif |
|---|---|---|---|
| `puid` | `PUID` | `1000` | UID sur lequel le point d'entrée de base applique un chown (sur le PVC monté) `/var/urbackup` |
| `pgid` | `PGID` | `1000` | GID pour le même chown |
| `timezone` | `TZ` | `Etc/UTC` | Affecte la planification et les horodatages des sauvegardes |

Elles sont combinées avec toutes les variables `environment_variables` fournies par l'opérateur.

---

## 6. Serveur unique, non sécurisé pour le passage à l'échelle à zéro (scale-to-zero) {#6-single-server-not-scale-to-zero-safe}

`max_instance_count` doit rester à **1** — la base de données SQLite intégrée et la déduplication basée sur les liens physiques ne disposent d'aucun mécanisme de coordination multi-instance ; des serveurs concurrents corrompraient ou fausseraient l'état des uns et des autres. `min_instance_count` est défini par défaut à **1** (délibérément PAS en scale-to-zero, contrairement à la plupart des applications de type requête/réponse de ce catalogue) — les clients réels d'UrBackup sont des PC distants qui se connectent selon leur propre calendrier de sauvegarde sans surveillance à des moments arbitraires, de sorte qu'un serveur mis à l'échelle à zéro manquerait silencieusement les enregistrements au lieu de servir une page de démarrage à froid lente.

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les sondes par défaut sont de type **TCP** et non HTTP, pointant vers le port `55414` :

- **Sonde de démarrage (startup probe)** — TCP, délai initial de 15 secondes, période de 10 secondes, fenêtre de 10 essais.
- **Sonde de vivacité (liveness probe)** — TCP, délai initial de 30 secondes, période de 30 secondes, fenêtre de 3 essais.

Des tests locaux ont confirmé que le chemin `/` de l'interface web RENVOIE bien une authentique réponse `HTTP 200` non authentifiée — mais comme cette confirmation provient d'un test Docker local et non d'un déploiement GKE en production, le protocole TCP reste le choix retenu ici : dès que le port accepte une connexion, `urbackupsrv` a terminé sa propre séquence de démarrage, indépendamment du comportement de routage HTTP spécifique à la plateforme qui n'a pas été vérifié de bout en bout sur GKE.

---

Pour la configuration spécifique à UrBackup et destinée à l'utilisateur (variables par groupe, sorties, Service dédié d'accès client multiport et méthode d'exploration de chaque ressource depuis la Console et la CLI), consultez le guide de la plateforme : **[UrBackup_GKE](UrBackup_GKE.md)**. Il n'y a pas de `UrBackup_CloudRun` — consultez la remarque en haut de ce guide pour comprendre pourquoi Cloud Run ne peut pas prendre en charge le protocole client multiport d'UrBackup.

<!-- related-guides -->

## Guides associés {#related-guides}

- [UrBackup sur GKE Autopilot](UrBackup_GKE.md) — cette configuration déployée sur GKE.
