---
title: "Mealie Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Mealie — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Mealie_Common.md @ 2ea88681 sha256:1251708fdee1 -->

# Mealie Common — Configuration d'application partagée {#mealie-common--shared-application-configuration}

`Mealie_Common` est la **couche application partagée** pour Mealie. Elle n'est pas
déployée seule ; à la place, elle fournit la configuration
spécifique à Mealie sur laquelle s'appuient à la fois [Mealie_GKE](Mealie_GKE.md)
et [Mealie_CloudRun](Mealie_CloudRun.md), afin que les deux variantes de plateforme
se comportent de manière identique là où c'est important.
Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas
d'entrées d'UI de déploiement qui lui soient propres —, mais comprendre ce qu'elle
fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Mealie, consultez les
guides de plateforme ([Mealie_GKE](Mealie_GKE.md), [Mealie_CloudRun](Mealie_CloudRun.md))
et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Mealie_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Référence directement l'image officielle `ghcr.io/mealie-recipes/mealie` — aucun build personnalisé | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** ; définit explicitement `DB_ENGINE=postgres` | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Premier administrateur | Génère le mot de passe et définit le job de configuration `secure-admin` qui l'applique | Sorties `admin_password_secret_id` et `initialization_jobs` |
| Stockage objet | Déclare un bucket GCS `data` (images de recettes) et le monte sur `/app/data` via `gcs_volumes` | Sortie `storage_buckets` |
| Vérifications de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/api/app/about` | §Observability dans les guides de plateforme |

---

## 2. Le mot de passe du premier administrateur {#2-the-first-administrator-password}

Mealie crée `changeme@example.com` avec un mot de passe connu publiquement. Il n'a
**aucun identifiant d'administrateur initial configurable par variable d'environnement** :
à partir de Mealie v3.x, `_DEFAULT_EMAIL`/`_DEFAULT_PASSWORD` sont des champs pydantic-settings privés
sans liaison avec l'environnement.

`Mealie_Common` génère par conséquent un mot de passe, le conserve dans Secret Manager
(sortie `admin_password_secret_id`) et définit le job de configuration `secure-admin`.
Le job s'exécute dans l'image propre à Mealie après `db-init` et avant que le site ne soit
créé ou mis à jour. Sur un nouveau site, il fait en sorte que Mealie crée ses tables et
son administrateur, puis remplace le mot de passe. Sur un site existant, il remplace le
mot de passe uniquement si celui connu publiquement fonctionne toujours ; un mot de passe
choisi par le propriétaire n'est jamais modifié. Si la vérification est incertaine, le
déploiement s'arrête avec une erreur. Une sauvegarde restaurée à partir d'un ancien site
peut réintroduire le mot de passe connu ; le déploiement suivant le remplace.

Le mot de passe de la base de données est généré et géré séparément par le socle.
Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity
utilisés ailleurs dans le catalogue.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Mealie requiert **PostgreSQL** ; le moteur est fixe et `DB_ENGINE=postgres` est
défini explicitement (par défaut, Mealie utilise SQLite intégré sinon). Lors du premier
déploiement, un job unique (`db-init`) s'exécute en utilisant `postgres:15-alpine` et,
de manière idempotente :

1. Détecte le socket Unix de Cloud SQL Auth Proxy et le mappe pour un accès `psql`,
2. Attend que PostgreSQL soit joignable,
3. Crée (ou met à jour) le rôle applicatif avec le mot de passe généré,
4. Crée (ou reconfigure) la base de données applicative avec ce rôle comme propriétaire,
5. S'accorde tous les privilèges sur la base de données,
6. Signale au Cloud SQL Auth Proxy de s'arrêter proprement.

Mealie applique ensuite ses propres migrations internes automatiquement à chaque
démarrage — aucun job de migration séparé ne s'exécute au niveau de la plateforme. Sur un
nouveau site, le job `secure-admin` (§2) crée les tables avant le premier démarrage.

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

---

## 4. Variables d'environnement Postgres discrètes, pas de DSN {#4-discrete-postgres-env-vars-not-a-dsn}

Contrairement à de nombreuses applications Go/GORM de ce catalogue, Mealie lit des
variables d'environnement **discrètes** plutôt qu'une URL de connexion combinée ou une
chaîne GORM au format clé=valeur :

| Variable d'environnement Mealie | Alias depuis (standard de la plateforme) |
|---|---|
| `POSTGRES_SERVER` | `DB_HOST` |
| `POSTGRES_USER` | `DB_USER` |
| `POSTGRES_PASSWORD` | `DB_PASSWORD` |
| `POSTGRES_DB` | `DB_NAME` |
| `POSTGRES_PORT` | `DB_PORT` |

Cet alias est configuré via les variables `db_host_env_var_name` /
`db_user_env_var_name` / `db_password_env_var_name` / `db_name_env_var_name` /
`db_port_env_var_name` du socle, définies au niveau du **module Application**
(`Mealie_CloudRun`/`Mealie_GKE`), et non par cette couche Common. Puisqu'il s'agit
de simples champs clé=valeur (et non d'une URL), **aucun encodage d'URL n'est requis**
pour les caractères spéciaux dans le mot de passe, et **aucun script de point d'entrée personnalisé**
n'est nécessaire — une simplification notable par rapport aux applications qui construisent une chaîne DSN.

---

## 5. Image de conteneur {#5-container-image}

`Mealie_Common` définit `container_image = "ghcr.io/mealie-recipes/mealie"` et
`image_source = "prebuilt"` directement — pas de Dockerfile, pas d'étape Cloud Build.
Mealie publie un véritable tag `latest` (contrairement à plusieurs applications de ce
catalogue qui nécessitent de remapper `"latest"` vers une version de secours épinglée),
si bien que `application_version` passe directement comme tag d'image.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `/api/app/about` — le véritable point de terminaison
d'information non authentifié de Mealie, qui ne répond qu'une fois le serveur
entièrement initialisé.

- **Cloud Run et GKE** utilisent tous deux une sonde HTTP ciblant `/api/app/about` avec
  un délai initial de 30 secondes et un seuil d'échec généreux (30 pour le démarrage).

---

## 7. Stockage objet {#7-object-storage}

Un bucket GCS `data` est déclaré ici et provisionné par le socle pour le
stockage des images de recettes, et ce module déclare également une entrée `gcs_volumes` qui
le monte (sous le nom `gcs-<application_name><tenant-prefix>-data`) sur le chemin `/app/data`
de Mealie — de sorte que les images de recettes importées persistent d'une révision
ou d'un redémarrage à l'autre par défaut. Une liste `gcs_volumes` fournie par l'opérateur
(au niveau du module Application) prend le pas lorsqu'elle n'est pas vide. Les
données textuelles des *recettes* ne sont affectées ni dans un cas ni dans l'autre — elles
sont stockées dans PostgreSQL.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~mealie"
```

---

Pour la configuration spécifique à Mealie et orientée utilisateur (variables par groupe,
sorties, et comment explorer chaque service depuis la console et la CLI), consultez les
guides de plateforme : **[Mealie_GKE](Mealie_GKE.md)** et
**[Mealie_CloudRun](Mealie_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Mealie sur Google Cloud Run](Mealie_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Mealie sur GKE Autopilot](Mealie_GKE.md) — cette configuration déployée sur GKE.
