---
title: "Homebox Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Homebox — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Homebox_Common.md @ 2ea88681 sha256:4b245507bcc1 -->

# Homebox Common — Configuration partagée de l'application {#homebox-common--shared-application-configuration}

`Homebox_Common` est la **couche application partagée** pour Homebox. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Homebox sur laquelle s'appuient à la fois [Homebox_GKE](Homebox_GKE.md) et [Homebox_CloudRun](Homebox_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'UI de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Homebox, consultez les guides de plateforme ([Homebox_GKE](Homebox_GKE.md), [Homebox_CloudRun](Homebox_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Homebox_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Référence l'image officielle `ghcr.io/sysadminsmedia/homebox` via un petit Dockerfile qui ajoute le script de démarrage | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** ; définit explicitement `HBOX_DATABASE_DRIVER=postgres` | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les droits | Sortie `initialization_jobs` |
| Stockage objet | Déclare un bucket GCS `data` (photos/pièces jointes d'articles) et le monte sur `/data` via `gcs_volumes` | Sortie `storage_buckets` |
| Tests de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `/api/v1/status` | §Observability dans les guides de plateforme |
| Secrets | Génère `HBOX_AUTH_API_KEY_PEPPER`, un véritable secret utilisé par Homebox pour saler le hachage des clés API | Sortie `secret_ids` |

---

## 2. Le premier compte {#2-the-first-account}

**Le premier compte est créé avant que le site ne soit public.** Sur un site sans aucun compte, le script de démarrage crée le compte `admin_email` (par défaut `admin@example.com`) avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. Les comptes existants ne sont jamais modifiés ; s'ils ne peuvent pas être lus, le serveur web ne démarre pas. L'inscription est fermée sur un nouveau site ; un site existant conserve son paramètre. L'entrée `registration` décide : `auto`, `open` ou `closed`. Les utilisateurs peuvent toujours s'inscrire via un lien d'invitation.

Le mot de passe de la base de données et le secret `HBOX_AUTH_API_KEY_PEPPER` sont générés et gérés respectivement par le socle et ce module — consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity utilisés ailleurs dans le catalogue.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Homebox nécessite **PostgreSQL** ; le moteur est figé et `HBOX_DATABASE_DRIVER=postgres` est défini explicitement (par défaut, Homebox utilise SQLite intégré, dont le DSN par défaut force `journal_mode=WAL` — non sécurisé sur NFS/gcsfuse, la même classe de risque que Karakeep/UptimeKuma dans ce catalogue). Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant `postgres:15-alpine` et, de manière idempotente :

1. Détecte le socket Unix Cloud SQL Auth Proxy et le mappe pour un accès `psql`,
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour) le rôle applicatif avec le mot de passe généré,
4. Crée (ou reconfigure) la base de données applicative avec ce rôle comme propriétaire,
5. Accorde tous les privilèges sur la base de données,
6. Signale au Cloud SQL Auth Proxy de s'arrêter proprement.

L'ORM Ent de Homebox applique ensuite ses propres migrations internes automatiquement à chaque démarrage — aucun job de migration séparé ne s'exécute au niveau de la plateforme.

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

---

## 4. Variables d'environnement Postgres distinctes, et non un DSN {#4-discrete-postgres-env-vars-not-a-dsn}

Homebox lit des variables d'environnement **distinctes** plutôt qu'une URL de connexion combinée :

| Variable d'env Homebox | Alias de (standard de plateforme) |
|---|---|
| `HBOX_DATABASE_HOST` | `DB_HOST` |
| `HBOX_DATABASE_USERNAME` | `DB_USER` |
| `HBOX_DATABASE_PASSWORD` | `DB_PASSWORD` |
| `HBOX_DATABASE_DATABASE` | `DB_NAME` |
| `HBOX_DATABASE_PORT` | `DB_PORT` |

Cet aliasing est configuré via les variables du socle `db_host_env_var_name` / `db_user_env_var_name` / `db_password_env_var_name` / `db_name_env_var_name` / `db_port_env_var_name`, définies au niveau du **module d'application** (`Homebox_CloudRun`/`Homebox_GKE`), et non par cette couche commune. Comme il s'agit de simples champs key=value (et non d'une URL), **aucun encodage d'URL n'est nécessaire** pour les caractères spéciaux du mot de passe, et **aucun script de point d'entrée personnalisé** n'est requis — une simplification appréciable par rapport aux applications qui construisent une chaîne DSN.

---

## 5. Image de conteneur {#5-container-image}

`Homebox_Common` définit `container_image = "ghcr.io/sysadminsmedia/homebox"` et `image_source = "custom"` : Cloud Build ajoute le script de démarrage. Homebox publie un véritable tag `latest` (contrairement à plusieurs applications de ce catalogue qui nécessitent de rémapper `"latest"` vers une valeur de repli épinglée), de sorte que `application_version` passe directement comme tag d'image.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `/api/v1/status` — le véritable point de terminaison d'état non authentifié de Homebox, confirmé par la propre instruction `HEALTHCHECK` du Dockerfile officiel (`wget ... http://localhost:7745/api/v1/status`).

- **Cloud Run et GKE** utilisent tous deux une sonde HTTP ciblant `/api/v1/status` avec un délai initial de 30 secondes et un seuil d'échec généreux (30 pour le démarrage).

---

## 7. Stockage objet {#7-object-storage}

Un bucket GCS `data` est déclaré ici et provisionné par le socle, pour le stockage des photos et pièces jointes d'articles, et ce module déclare également une entrée `gcs_volumes` qui le monte (en tant que `gcs-<application_name><tenant-prefix>-data`) sur le chemin `/data` de Homebox — de sorte que les photos et pièces jointes d'articles importées persistent par défaut d'une révision/redémarrage à l'autre. `enable_gcs_storage_volume = false` supprime ce montage ; `Homebox_GKE` le définit chaque fois que `stateful_pvc_enabled = true`, car un PVC monté sur le même chemin `/data` entrerait en collision avec celui-ci. Une liste fournie par l'opérateur `gcs_volumes` (au niveau du module d'application) prévaut sur l'entrée de ce module lorsqu'elle n'est pas vide. Les *métadonnées* des articles (noms, emplacements, quantités) ne sont affectées dans aucun des deux cas — elles sont stockées dans PostgreSQL.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~homebox"
```

---

## 8. Secrets {#8-secrets}

`Homebox_Common` génère un secret réel et toujours actif :

| Secret | Rôle |
|---|---|
| `HBOX_AUTH_API_KEY_PEPPER` | Une valeur aléatoire de 32 caractères qui sale le hachage des clés API de Homebox. Véritablement lue par l'application au moment de l'exécution. |

Contrairement à certains modules communs de ce catalogue qui génèrent un secret qu'une application en amont ignore par la suite, celui-ci est réel et critique — il est injecté en tant que variable d'environnement secrète et consommé directement par Homebox.

---

Pour la configuration spécifique à Homebox et orientée utilisateur (variables par groupe, sorties et guide d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Homebox_GKE](Homebox_GKE.md)** et **[Homebox_CloudRun](Homebox_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Homebox sur Google Cloud Run](Homebox_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Homebox sur GKE Autopilot](Homebox_GKE.md) — cette configuration déployée sur GKE.
