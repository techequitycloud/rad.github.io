---
title: "Element Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Element — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Element_Common.md @ 2ea88681 sha256:97de4ba869aa -->

# Element Common — Configuration d'application partagée {#element-common--shared-application-configuration}

`Element_Common` est la **couche application partagée** d'Element, le client web Matrix. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Element sur laquelle s'appuient à la fois [Element_GKE](Element_GKE.md) et [Element_CloudRun](Element_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Element, consultez les guides de plateforme ([Element_GKE](Element_GKE.md), [Element_CloudRun](Element_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Element_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Encapsule l'image officielle `vectorim/element-web` avec un point d'entrée personnalisé qui génère `config.json` ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Épinglage de version | Associe `application_version = "latest"` à un tag connu et validé (`v1.12.38`) via un ARG de build `ELEMENT_VERSION` spécifique à l'application | `container_build_config.build_args` |
| Configuration du homeserver à l'exécution | Écrit `/app/config.json` au démarrage du conteneur à partir de `HOMESERVER_URL` / `HOMESERVER_NAME` | Comportement de l'application dans les guides de plateforme |
| Moteur de base de données | Définit `database_type = "NONE"` — Element est un client statique sans stockage côté serveur | §Base de données dans les guides de plateforme |
| Secrets | **Aucun** — `secret_ids` et `secret_values` sont des maps vides | — |
| Stockage objet | **Aucun** — `storage_buckets` est une liste vide | Sortie `storage_buckets` |
| Paramètres de base | Port du conteneur `80`, limites de ressources, limites de mise à l'échelle, valeurs par défaut sans télémétrie | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de démarrage / de vivacité / de disponibilité (readiness) par défaut ciblant `/` | §Observabilité dans les guides de plateforme |

---

## 2. Pas de secrets, pas de base de données, pas de stockage {#2-no-secrets-no-database-no-storage}

Contrairement aux applications avec état, Element est une **application monopage statique** (single-page application) servie par nginx. Le navigateur communique directement avec un homeserver Matrix via HTTPS, de sorte que le conteneur ne contient rien qui doive être conservé ou protégé :

- **Pas de secrets Secret Manager.** `Element_Common` n'en génère aucun. À la fois `secret_ids` (map variable d'environnement → ID de secret) et `secret_values` (valeurs brutes pour le pilote CSI Secret Store de GKE) sont des maps vides. Il n'y a pas de clé de chiffrement, de secret JWT ou de mot de passe de base de données à gérer ou à faire pivoter.
- **Pas de base de données.** `database_type = "NONE"` et `enable_cloudsql_volume = false`. Aucune instance Cloud SQL, aucun job `db-init`, et aucune migration de schéma — `initialization_jobs` est vide.
- **Pas de stockage persistant.** `storage_buckets = []` et `gcs_volumes = []`. Rien de ce qu'Element sert ne nécessite un bucket GCS, un montage NFS ou un PVC.

C'est pourquoi les variables de base de données, de Redis, de sauvegarde et (sur GKE) StatefulSet/NFS dans les guides de plateforme sont documentées comme **héritées mais inertes** — elles n'existent que pour satisfaire la mise en miroir des variables du socle et n'ont aucun effet pour Element.

---

## 3. Image de conteneur et point d'entrée {#3-container-image-and-entrypoint}

L'image personnalisée encapsule `vectorim/element-web:<version>` avec un point d'entrée POSIX-shell léger (`element-entrypoint.sh`) qui s'exécute avant le démarrage de nginx :

- **Génère `/app/config.json`** — Element lit sa configuration d'exécution à partir de ce fichier. Étant donné que Cloud Run et GKE ne peuvent pas monter un fichier hôte, le point d'entrée l'écrit au démarrage du conteneur à partir des variables d'environnement `HOMESERVER_URL` et `HOMESERVER_NAME`, de sorte qu'une seule image peut pointer vers n'importe quel homeserver Matrix sans nécessiter de nouveau build.
- **Applique des valeurs par défaut sûres** — lorsque les variables d'environnement ne sont pas définies, il utilise par défaut `https://matrix-client.matrix.org` / `matrix.org`, ainsi que `brand: "Element"`, `disable_guests: false` et `default_theme: "light"`.
- **Passe le relais à nginx** — exécute le point d'entrée nginx standard `element-web` s'il est présent, sinon `nginx -g 'daemon off;'`. Dans les deux cas, nginx écoute sur le port 80, ce qui correspond à `container_port`.

Le build est défini par `scripts/Dockerfile` et poussé par `scripts/cloudbuild.yaml` (un build Kaniko). Le tag de version est défini via un **ARG de build `ELEMENT_VERSION` spécifique à l'application** plutôt que par le générique `APP_VERSION` — le socle injecte `APP_VERSION` et écraserait sinon le tag avec `latest`, ce qui n'est pas un tag `element-web` valide. `Element_Common` résout `application_version = "latest"` vers le tag `v1.12.38` épinglé avant de définir l'ARG.

---

## 4. Paramètres de base de l'application {#4-core-application-settings}

`Element_Common` établit l'environnement d'exécution de base d'Element afin que le client démarre correctement au premier lancement :

- **Image de conteneur** — `vectorim/element-web`, `image_source = "custom"` (acheminé via Cloud Build / Artifact Registry).
- **Port** — `container_port = 80` (nginx).
- **Base de données** — `database_type = "NONE"` ; `enable_cloudsql_volume = false`.
- **Ressources** — `cpu_limit` / `memory_limit` transmis par le module appelant (`1000m` / `512Mi` sur Cloud Run ; `500m` / `512Mi` sur GKE).
- **Mise à l'échelle** — `min_instance_count` / `max_instance_count` transmis par le module appelant. Cloud Run fusionne `min = 0` (mise à l'échelle à zéro) ; GKE fusionne `min = 1`.
- **Homeserver** — le module Application transmet `HOMESERVER_URL` / `HOMESERVER_NAME` en tant que `module_env_vars`, que le point d'entrée écrit dans `config.json` au moment de l'exécution.

Ajustements spécifiques à la plateforme gérés par le module appelant :

- **Cloud Run** fusionne `min_instance_count = 0` et l'associe à une facturation basée sur les requêtes (`cpu_always_allocated = false`) — un serveur statique est gratuit lorsqu'il est inactif.
- **GKE** fusionne `min_instance_count = 1` (GKE ne passe pas à zéro) et s'exécute en tant que `Deployment` sans état (`session_affinity = None`).

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes par défaut ciblent le chemin racine `/` — nginx y répond immédiatement avec le shell SPA statique et sans authentification, ce qui en fait un signal de vivacité valide et économique sur l'une ou l'autre des plateformes. Element démarre en moins de 5 secondes (pas de migrations de base de données ni de pools de connexions), les délais initiaux sont donc intentionnellement courts.

- **Cloud Run** utilise des sondes HTTP ciblant `/` — démarrage avec un délai initial de 10 secondes et une fenêtre de 6 échecs, vivacité avec un délai de 15 secondes.
- **GKE** utilise les mêmes sondes HTTP `/` ; le pod devient Ready dès que nginx lie le port 80. Le chemin `/` est public et non authentifié, de sorte que les types de sondes HTTP et TCP sont tous deux viables.

| Sonde | Type | Chemin | Délai initial | Période | Seuil d'échec |
|---|---|---|---|---|---|
| Démarrage | HTTP | `/` | 10 s | 10 s | 6 |
| Vivacité | HTTP | `/` | 15 s | 30 s | 3 |
| Disponibilité (readiness) | HTTP | `/` | 10 s | 10 s | 3 |

---

## 6. Sorties {#6-outputs}

| Sortie | Type | Description |
|---|---|---|
| `config` | `object` | Objet de configuration complète de l'application (image, port, variables d'environnement, sondes, limites de ressources, mise à l'échelle). |
| `secret_ids` | `map(string)` | Toujours vide — Element ne nécessite aucun secret. |
| `secret_values` | `map(string)` | Toujours vide (sensible) — Element ne nécessite aucun secret. |
| `storage_buckets` | `list` | Toujours vide — Element est sans état. |
| `path` | `string` | Chemin absolu du système de fichiers vers le répertoire du module `Element_Common`. Utilisé pour résoudre `scripts_dir`. |

---

## 7. Scripts {#7-scripts}

| Fichier | Objectif |
|---|---|
| `scripts/Dockerfile` | Build personnalisé léger `FROM vectorim/element-web:${ELEMENT_VERSION}` qui intègre le point d'entrée et expose le port 80. |
| `scripts/element-entrypoint.sh` | Génère `/app/config.json` à partir de `HOMESERVER_URL` / `HOMESERVER_NAME`, puis passe le relais à nginx. |
| `scripts/cloudbuild.yaml` | Pipeline Cloud Build basé sur Kaniko qui construit et pousse l'image personnalisée vers Artifact Registry. |

---

Pour la configuration spécifique à Element et orientée utilisateur (variables par groupe, sorties et comment explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Element_GKE](Element_GKE.md)** et **[Element_CloudRun](Element_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Element sur Google Cloud Run](Element_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Element sur GKE Autopilot](Element_GKE.md) — cette configuration déployée sur GKE.
