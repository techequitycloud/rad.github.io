---
title: "NocoDB Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module NocoDB — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/NocoDB_Common.md @ 2ea88681 sha256:79559370fe9f -->

# NocoDB Common — Configuration d'application partagée {#nocodb-common--shared-application-configuration}

`NocoDB_Common` est la **couche application partagée** pour NocoDB. Elle n'est pas déployée de manière isolée ; elle fournit plutôt la configuration spécifique à NocoDB sur laquelle s'appuient à la fois [NocoDB_GKE](NocoDB_GKE.md) et [NocoDB_CloudRun](NocoDB_CloudRun.md), afin que les deux variantes de la plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune entrée d'interface utilisateur de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement NocoDB, consultez les guides de plateforme ([NocoDB_GKE](NocoDB_GKE.md), [NocoDB_CloudRun](NocoDB_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par NocoDB_Common | Où cela apparaît |
|---|---|---|
| Identifiant JWT | Génère `NC_AUTH_JWT_SECRET` et le stocke dans **Secret Manager** | Injecté à l'exécution ; récupéré via Secret Manager |
| Mot de passe du premier administrateur | Génère le premier mot de passe de `admin@example.com` et le stocke dans **Secret Manager** | Sortie `admin_password_secret_id` |
| Image de conteneur | Éingle l'image officielle `nocodb/nocodb` et le Dockerfile personnalisé | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Utilise par défaut **Cloud SQL for PostgreSQL 15** ; `NocoDB_Common` intègre lui-même `POSTGRES_15` | Section Database dans les guides de plateforme |
| Amorçage de la base de données | Définit le job `db-init` du premier déploiement qui crée la base de données et l'utilisateur | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket `uploads` **Cloud Storage** et le monte sur `/usr/app/data`, où NocoDB conserve les pièces jointes | Sortie `storage_buckets`, `config.gcs_volumes` |
| Paramètres principaux | Correspondance des variables d'env NC_DB_*, port de conteneur 8080, injection de `GCS_BUCKET_NAME` (non consommé par le point d'entrée) | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Sonde de démarrage/vivacité par défaut pointant vers `/api/v1/health` | Section Observability dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

**Mot de passe du premier administrateur.** Sur une nouvelle instance NocoDB, le premier compte devient le super administrateur. `NocoDB_Common` génère un mot de passe et le transmet au conteneur sous la forme de `FIRST_ADMIN_PASSWORD`. À chaque démarrage, `scripts/nocodb-entrypoint.sh` compte les utilisateurs : tant qu'il n' y en a aucun, il transmet à NocoDB l'adresse `admin@example.com` et ce mot de passe, et NocoDB crée le compte avant de répondre aux visiteurs. Les comptes existants ne sont jamais modifiés. Si les utilisateurs ne peuvent pas être lus, le conteneur s'arrête avec une erreur. Si vous définissez `NC_ADMIN_EMAIL` vous-même, le comportement propre à NocoDB s'applique à la place. La sortie `admin_password_secret_id` nomme le secret ; les guides de plateforme le restituent en tant que `admin_password_secret`.

**Identifiant JWT.**

Le secret JWT de NocoDB (`NC_AUTH_JWT_SECRET`) est généré automatiquement et stocké en tant que secret dans Secret Manager — il n'est jamais défini en texte clair. Récupérez-le après le déploiement :

```bash
# List secrets and read the JWT secret:
gcloud secrets list --project "$PROJECT" --filter="name~jwt"
gcloud secrets versions access latest --secret=<jwt-secret-name> --project "$PROJECT"
```

> **Ne faites pas pivoter ce secret après le premier déploiement.** NocoDB l'utilise pour signer toutes les sessions utilisateur et tous les tokens API. Faire pivoter la valeur invalide immédiatement chaque session et chaque token actifs ; tous les utilisateurs sont déconnectés de force.

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et amorçage {#3-database-engine-and-bootstrap}

NocoDB utilise par défaut **PostgreSQL 15** — `NocoDB_Common/main.tf` intègre en dur `database_type = "POSTGRES_15"` dans la configuration qu'il renvoie. **Ceci n'est modifiable que sur `NocoDB_GKE`**, dont le `nocodb.tf` réintègre `var.database_type` dans la configuration du module lorsqu'il est défini, de sorte que `MYSQL_8_0` y fonctionne. Le `nocodb.tf` de `NocoDB_CloudRun` ne dispose pas de la modification équivalente, si bien que sur Cloud Run, la variable `database_type` du module de plateforme est ignorée en silence et Postgres 15 est toujours provisionné, peu importe ce que définit l'opérateur. Lors du premier déploiement, un job `db-init` unique se connecte à Cloud SQL et effectue de manière idempotente les actions suivantes :

1. crée la base de données NocoDB (si elle est absente),
2. crée l'utilisateur de l'application avec le mot de passe généré,
3. accorde à l'utilisateur tous les privilèges sur cette base de données.

Le job peut être relancé sans risque. NocoDB exécute ensuite ses propres migrations de schéma au démarrage — aucune étape de migration externe n'est nécessaire. Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur figurent dans les sorties de déploiement de la plateforme.

---

## 4. Correspondance des variables d'environnement NC_DB_* {#4-nc_db_-environment-variable-mapping}

NocoDB attend les détails de connexion sous forme de variables d'environnement `NC_DB_*`, et non sous les noms standard `DB_*` injectés par le socle. `NocoDB_Common` gère cela de deux manières :

- **Image personnalisée (par défaut, `container_image_source = "custom"`).** Un Dockerfile wrapper situé dans `scripts/` s'appuie sur l'image officielle `nocodb/nocodb`. Un script de point d'entrée lit les variables standard `DB_*` injectées par le socle et les réexporte sous la forme de `NC_DB_*` avant de démarrer NocoDB. Aucune configuration manuelle n'est requise.
- **Image pré-construite (`container_image_source = "prebuilt"`).** La correspondance n'est pas appliquée. Configurez les variables `NC_DB_*` manuellement via `environment_variables` dans le module de plateforme.

Les noms de variables d'environnement supplémentaires exposés par le biais du module de plateforme — `db_host_env_var_name`, `db_port_env_var_name`, `db_name_env_var_name`, `db_user_env_var_name`, `db_password_env_var_name` et `service_url_env_var_name` — ont respectivement pour valeurs par défaut `NC_DB_HOST`, `NC_DB_PORT`, `NC_DB_NAME`, `NC_DB_USER`, `NC_DB_PASSWORD` et `NC_PUBLIC_URL`.

---

## 5. Modèle de connexion Cloud SQL {#5-cloud-sql-connection-model}

Le constructeur d'URL interne de NocoDB n'accepte pas les chemins de socket Unix, de sorte que le socket standard Cloud SQL Auth Proxy ne peut pas être utilisé. Les valeurs par défaut du module de plateforme diffèrent selon les variantes :

- **Cloud Run :** `enable_cloudsql_volume = false` (par défaut). NocoDB se connecte à Cloud SQL via son **adresse IP privée** via Direct VPC Egress. L'IP privée est injectée en tant que `DB_HOST` (et `NC_DB_HOST`).
- **GKE :** `enable_cloudsql_volume = true` (par défaut) — le sidecar est injecté mais NocoDB utilise toujours la **connexion TCP par IP privée** plutôt que le chemin du socket.

Ne forcez pas le chemin du socket de l'Auth Proxy avec l'une ou l'autre des variantes — NocoDB ne parviendra pas à analyser l'URL de connexion.

---

## 6. Stockage objet — les pièces jointes sont conservées dans le bucket uploads {#6-object-storage--attachments-are-kept-in-the-uploads-bucket}

Un bucket **Cloud Storage** (sortie `storage_buckets`, `name_suffix = "uploads"`) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Son nom est `gcs-<application_name><prefix>-uploads`. `config.gcs_volumes` le monte sur `/usr/app/data` avec GCS Fuse, sur Cloud Run et sur GKE. NocoDB écrit les fichiers téléchargés sous ce chemin, de sorte que les pièces jointes sont conservées dans le bucket et s'y trouvent toujours après un redémarrage.

- **Ce qui a été testé.** Sur un déploiement GKE le 25 décembre 2026, un fichier joint était toujours présent, identique, après un redémarrage et un nouvel apply. Le fait que les fichiers soient perdus sans le point de montage est le comportement par défaut documenté de NocoDB ; nous ne l'avons pas testé.
- **Déploiements existants : téléchargez les pièces jointes avant la mise à jour.** Les fichiers téléchargés avant la création de ce montage se trouvent à l'intérieur du conteneur. La mise à jour remplace le conteneur et ils sont perdus. Rien ne les copie dans le bucket.
- **Le `gcs_volumes` d'un propriétaire est ajouté à ce montage.** Un volume supplémentaire ne le supprime pas.
- **Le montage est omis uniquement lorsqu'un autre élément se trouve sur `/usr/app/data` :** l'entrée `gcs_volumes` d'un propriétaire avec ce `mount_path`, le disque partagé (`enable_nfs` avec `nfs_mount_path` à ce chemin), ou sur GKE un disque persistant (`stateful_pvc_enabled` avec `stateful_pvc_mount_path` à ce chemin). Les pièces jointes se trouvent alors sur ce montage à la place. Cette règle a été vérifiée dans un plan, et non sur un site en cours d'exécution.
- **Les liens vers les pièces jointes sont temporaires.** NocoDB les signe, si bien qu'un lien enregistré cesse de fonctionner. Ouvrez à nouveau l'enregistrement pour en obtenir un nouveau.
- **Plus d'une instance.** Toutes les instances montent le même bucket, elles voient donc les mêmes fichiers. Cela n'a pas été testé.
- `NocoDB_Common/scripts/nocodb-entrypoint.sh` ne lit jamais `GCS_BUCKET_NAME` (ni aucune autre variable S3/GCS). Les deux variantes l'injectent avec le nom du bucket `uploads`, mais NocoDB accède au bucket par le montage, et non par l'API Cloud Storage.

Listez le bucket provisionné avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~uploads"
```

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les deux sondes ciblent l'endpoint de santé dédié de NocoDB, qui renvoie HTTP 200 lorsque l'application est entièrement initialisée :

| Sonde | Type | Chemin | Délai initial | Période | Seuil d'échec |
|---|---|---|---|---|---|
| Startup | HTTP | `/api/v1/health` | 30 s | 10 s | 30 |
| Liveness | HTTP | `/api/v1/health` | 30 s | 30 s | 3 |

Contrairement à certaines applications PHP qui nécessitent des ajustements de sondes entre Cloud Run et GKE (par exemple, TCP vs HTTP), l'endpoint de santé de NocoDB n'émet pas de redirection et fonctionne comme une sonde HTTP sur les deux plateformes.

---

Pour la configuration spécifique à NocoDB orientée utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[NocoDB_GKE](NocoDB_GKE.md)** et **[NocoDB_CloudRun](NocoDB_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [NocoDB sur Google Cloud Run](NocoDB_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [NocoDB sur GKE Autopilot](NocoDB_GKE.md) — cette configuration déployée sur GKE.
