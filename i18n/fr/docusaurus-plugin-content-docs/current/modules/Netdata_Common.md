---
title: "Netdata Common — Configuration applicative partagée"
description: "Référence de configuration partagée pour le module Netdata — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Netdata_Common.md @ 2ea88681 sha256:1bbaca9a2a40 -->

# Netdata Common — Configuration applicative partagée {#netdata-common--shared-application-configuration}

`Netdata_Common` est la **couche application partagée** pour Netdata. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à Netdata sur laquelle s'appuient à la fois [Netdata_GKE](Netdata_GKE.md) et [Netdata_CloudRun](Netdata_CloudRun.md), de sorte que les deux variantes de plateforme se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Netdata est un agent de surveillance des infrastructures et des applications en temps réel et open source. Il collecte des milliers de métriques par seconde et dessert des tableaux de bord d'une granularité à la seconde ainsi qu'une API REST sur le port **19999**. Il ne possède **aucune base de données externe** — il stocke ses métriques, son journal des alertes et son état de santé sur le disque local sous `/var/lib/netdata` — et ne requiert **aucun assistant de premier démarrage ni amorçage de schéma**.

Pour l'infrastructure qui provisionne et exécute réellement Netdata, consultez les guides de plateforme ([Netdata_GKE](Netdata_GKE.md), [Netdata_CloudRun](Netdata_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Netdata_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Wrapper léger `FROM netdata/netdata:<version>` construit via Cloud Build (Kaniko) et mis en miroir dans **Artifact Registry** | Sortie `container_image` du déploiement de la plateforme |
| Épinglage de version d'image | Argument de build `NETDATA_VERSION` spécifique à l'application (vaut par défaut `v2.13.1` lorsque `application_version = "latest"`) | Configuration du build |
| Moteur de base de données | **Aucun** — `database_type = "NONE"` ; Netdata conserve ses métriques dans sa propre dbengine sur disque | § Database dans les guides de plateforme |
| Amorçage de la base de données | **Aucun** — aucun job `db-init` n'est injecté ; seuls les scripts `initialization_jobs` fournis par l'utilisateur s'exécutent | Sortie `initialization_jobs` |
| Stockage objet | Déclare un bucket de données **Cloud Storage** (suffixe `storage`) qui assure la persistance de `/var/lib/netdata` sur Cloud Run | Sortie `storage_buckets` |
| Volume de persistance | Monte le bucket de stockage en tant que volume **GCS FUSE** sur `/var/lib/netdata` (`enable_gcs_storage_volume`), désactivé sur GKE lorsqu'un PVC de type bloc est utilisé | § Persistence |
| Connexion au tableau de bord | Lorsque `enable_admin_password = true` (valeur par défaut), génère un mot de passe de 32 caractères dans **Secret Manager** et l'injecte sous la forme `NETDATA_ADMIN_PASSWORD` ; un proxy dans l'image le demande | Sorties `secret_ids` / `secret_values` |
| Paramètres de base | Définit `NETDATA_LISTENER_PORT = "19999"` (correspond à `container_port`) | Comportement de l'application |
| Contrôles de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/api/v1/info` | § Observability dans les guides de plateforme |

---

## 2. Image de conteneur et build {#2-container-image-and-build}

Netdata est une **image amont pré-construite**, mais ce module la fait tout de même transiter par le chemin Cloud Build du socle afin que l'image soit mise en miroir dans l'Artifact Registry du déploiement (évitant ainsi un pull au moment de l'exécution depuis Docker Hub). Le `Dockerfile` est un wrapper léger :

```dockerfile
ARG NETDATA_VERSION=v2.13.1
FROM netdata/netdata:${NETDATA_VERSION}
```

- **`image_source = "custom"`** avec `container_build_config.enabled = true`.
- **`NETDATA_VERSION` est un argument de build spécifique à l'application**, délibérément *et non* le paramètre générique `APP_VERSION` injecté par le socle. Lorsque `application_version = "latest"`, le wrapper épingle `v2.13.1` (un vrai tag) plutôt qu'un build de wrapper `netdata:latest` inexistant ; tout paramètre `application_version` explicite est respecté tel quel.
- Aucun point d'entrée (entrypoint) personnalisé n'est superposé — le propre point d'entrée de l'image amont démarre l'agent.

Inspectez l'image construite / mise en miroir :

```bash
gcloud artifacts docker images list \
  <region>-docker.pkg.dev/$PROJECT/<repo>/netdata --project "$PROJECT"
```

---

## 3. Pas de base de données, pas de job d'amorçage {#3-no-database-no-bootstrap-job}

Netdata n'utilise **pas** Cloud SQL, MySQL, PostgreSQL ou une quelconque base de données gérée :

- `database_type = "NONE"`, `enable_cloudsql_volume = false`, `db_name`/`db_user` sont vides dans la configuration Common (les variables `db_name`/`db_user` sur les variantes n'existent que pour la compatibilité avec le socle et ne sont pas référencées).
- **Aucun job `db-init` n'est injecté.** La liste `initialization_jobs` est vide à moins qu'un opérateur ne fournisse des jobs personnalisés (par exemple, pour initialiser la configuration ou migrer des données) ; Netdata n'en a pas besoin pour démarrer.
- Il n'y a **aucune migration de schéma** au démarrage — l'agent écrit sa base de données de métriques circulaire directement sur le disque.

---

## 4. Persistance et stockage objet {#4-persistence-and-object-storage}

Netdata conserve sa base de données de métriques (dbengine) et son journal des alertes sous **`/var/cache/netdata`**, ainsi que son identité, ses désactivateurs d'alertes et les paramètres effectués dans sa page web sous **`/var/lib/netdata`**. La façon dont ils sont sauvegardés diffère selon la plateforme, et cette couche connecte les deux :

- **Cloud Run** — le bucket Cloud Storage déclaré est monté en tant que volume **GCS FUSE** sur `/var/lib/netdata` (`enable_gcs_storage_volume = true`). Un bucket de données est déclaré dans la sortie `storage_buckets` (suffixe `storage`, classe `STANDARD`, `force_destroy = true`, `public_access_prevention = enforced`). Son emplacement est laissé vide afin que le socle le place dans la région de déploiement découverte automatiquement.
- **GKE** — un **PVC de type bloc** (StatefulSet) par pod est monté sur `/var/cache/netdata`, et le script de démarrage y maintient également `/var/lib/netdata` ; le wrapper définit `enable_gcs_storage_volume = false` dans ce cas. Le stockage par bloc est requis sur GKE car GCS FUSE ne peut pas fournir la sémantique de système de fichiers dont ont besoin les fichiers SQLite/dbengine de Netdata.

Répertoriez le bucket de données :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~netdata"
```

---

## 5. La connexion au tableau de bord {#5-the-login-of-the-dashboard}

Netdata n'a pas de système de connexion propre. Avec `enable_admin_password = true` (valeur par défaut), cette couche :

1. Génère un mot de passe aléatoire de **32 caractères** (`random_password`, sans caractères spéciaux),
2. Le stocke dans Secret Manager sous la forme `secret-<wrapper_prefix>-netdata-admin-password`,
3. L'injecte dans le conteneur en tant que variable d'environnement **`NETDATA_ADMIN_PASSWORD`**. Le proxy présent dans l'image du module (`scripts/rad-auth-entrypoint.sh`) demande ensuite à chaque visiteur l'utilisateur `admin` et ce mot de passe, sauf sur `/api/v1/info`, dont les contrôles de santé ont besoin.

Le chemin d'injection diffère selon la plateforme : **Cloud Run** l'injecte via le mécanisme `module_secret_env_vars` du socle (Secret Manager → variable d'environnement secrète), tandis que **GKE** l'injecte via `explicit_secret_values` (un Secret Kubernetes natif) afin que les deux variantes fournissent la même valeur brute. Lorsque `enable_admin_password = false`, aucun secret n'est créé, la sortie `secret_ids` est vide et le tableau de bord est accessible à toute personne y accédant.

Récupérez-le après le déploiement :

```bash
# Find the secret (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~netdata-admin-password"

# Read the current value:
gcloud secrets versions access latest \
  --secret=secret-<wrapper_prefix>-netdata-admin-password --project "$PROJECT"
```

Un sous-module de nettoyage des secrets orphelins s'exécute en premier afin qu'un nouveau déploiement après une suppression préalable ne crée pas de collision sur le nom du secret.

---

## 6. Paramètres de base, port et sondes de santé {#6-core-settings-port-and-health-probes}

`Netdata_Common` établit l'environnement de base afin que l'agent démarre correctement lors du premier lancement :

- **Port d'écoute** — `NETDATA_LISTENER_PORT = "19999"`, correspondant à `container_port` vers lequel le socle achemine le trafic. Netdata dessert à la fois le tableau de bord et l'API REST sur ce port unique.
- **Chemin de santé** — les sondes par défaut de démarrage et de vivacité ciblent **`/api/v1/info`**, qui renvoie un corps JSON `200` une fois que l'agent est entièrement initialisé et continue de le faire pendant son exécution. La sonde de démarrage autorise un délai initial de 15 secondes et une fenêtre de 10 essais ; la sonde de vivacité effectue un test toutes les 30 secondes après un délai de 30 secondes.
- **Mise à l'échelle** — `min_instance_count = 1` / `max_instance_count = 1` par défaut. Netdata est un agent de surveillance **par instance** : chaque réplica conserve sa propre base de données de métriques locale, il n'est donc pas conçu pour le partage d'état horizontal à grande échelle — l'exécution d'une seule instance est la norme.
- **Variables d'environnement supplémentaires** fournies via `environment_variables` sont fusionnées par-dessus la configuration de base ; il n'y a pas d'autres paramètres applicatifs obligatoires.

---

Pour la configuration spécifique à Netdata et destinée à l'utilisateur (variables par groupe, sorties et instructions pour explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Netdata_GKE](Netdata_GKE.md)** et **[Netdata_CloudRun](Netdata_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Netdata sur Google Cloud Run](Netdata_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Netdata sur GKE Autopilot](Netdata_GKE.md) — cette configuration déployée sur GKE.
