---
title: "Migrate to Containers on GKE"
description: "Référence de configuration pour le module RAD Migrate to Containers sur Google Cloud — variables, architecture, mise en réseau et opérations du jour 2."
---

<!-- translated-from: docs/modules/Container_Migration.md @ 2ea88681 sha256:aa99378ca000 -->

# Migrate to Containers on GKE {#migrate-to-containers-on-gke}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Container_Migration.png" alt="Migrate to Containers on GKE" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce module déploie un environnement pratique complet pour s'exercer à **Google Cloud Migrate to Containers (M2C)** — la méthode automatisée pour transformer des charges de travail Linux basées sur des VM en conteneurs sur Google Kubernetes Engine (GKE) sans modifier le code source de l'application. C'est un **module autonome** : il crée son propre VPC, ses VM sources, une workstation de migration et un cluster GKE cible, et ne dépend d'aucune infrastructure de socle partagée.

Lors de l'apply, le module déploie deux VM sources Ubuntu exécutant de vraies applications (PostgreSQL 14 et Apache Tomcat 10 hébergeant l'application Spring PetClinic), une workstation CLI Migrate to Containers préchargée avec la chaîne d'outils de migration et un cluster GKE multi-nœud prêt à recevoir les charges de travail migrées. À partir de là, un opérateur parcourt manuellement le cycle de vie de M2C : évaluation de chaque VM avec la CLI `mcdc`, copie et analyse des systèmes de fichiers avec la CLI `m2c`, génération de Dockerfiles et de manifests Kubernetes, migration des données persistantes vers des PersistentVolumes GKE, et déploiement des conteneurs résultants avec Skaffold.

Ce guide se concentre sur les services cloud provisionnés par le module et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Le guide complet de l'opérateur se trouve dans le [guide de lab](https://docs.radmodules.dev/docs/labs/Container_Migration).

Toutes les ressources partagent le préfixe `mig-<id>-`, où `<id>` est le suffixe de déploiement (par ex. `mig-8b56-postgres`, `mig-8b56-tomcat`, `mig-8b56-m2c`, `mig-8b56-gke-cluster`, `mig-8b56-vpc`).

---

## 1. Vue d'ensemble {#1-overview}

Le module interconnecte un ensemble ciblé de services Google Cloud pour créer un bac à sable de migration autonome :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Outils de migration | Migrate to Containers (CLI `mcdc` + `m2c`) | Préinstallés sur une VM workstation dédiée ; pilotés par l'opérateur, non provisionnés en tant que service managé |
| Charges de travail sources | VM Compute Engine | Une VM PostgreSQL 14 et une VM Tomcat 10 / Spring PetClinic, toutes deux sous Ubuntu 22.04 |
| Workstation de migration | VM Compute Engine | VM à grand disque avec `m2c`, Docker, `kubectl`, Skaffold et le plug-in d'authentification GKE |
| Plateforme cible | GKE (zonal, standard) | Cluster multi-nœud (3 nœuds par défaut) qui reçoit les conteneurs migrés |
| Réseau | VPC + règles de pare-feu | VPC en mode automatique avec des règles internes / SSH / ICMP ainsi qu'une règle pour Tomcat (port 8080) |

**À savoir au préalable :**

- **Il s'agit d'un environnement d'apprentissage / de démonstration, et non d'un pipeline de migration de production.** La migration elle-même est effectuée manuellement par l'opérateur sur la VM workstation après le provisionnement de l'infrastructure — le module n'exécute pas la migration à votre place.
- **Les VM sources exécutent de vraies applications fonctionnelles.** La VM PostgreSQL héberge une base de données `petclinic` ; la VM Tomcat compile et sert l'application Spring PetClinic par-dessus. Vous pouvez parcourir PetClinic sur la VM Tomcat avant de migrer quoi que ce soit (sortie `petclinic_url`).
- **Les scripts de démarrage des VM prennent plusieurs minutes.** Chaque VM installe et configure ses logiciels au premier démarrage (configuration de PostgreSQL, build Maven de PetClinic, téléchargement de la chaîne d'outils de migration). Prévoyez environ 5 à 10 minutes après le déploiement avant que les outils ne soient prêts ; vérifiez `/var/log/startup-script.log` sur chaque VM.
- **La chaîne d'outils de migration est téléchargée au démarrage.** `mcdc`, `m2c`, `kubectl` et Skaffold sont récupérés à partir de points de terminaison de publication publics pendant le démarrage de la VM. Des scripts utilitaires (`/assess_mcdc.sh`, `/install_container_tools.sh` et autres) sont écrits sur chaque VM pour piloter les étapes du lab.
- **Le cluster GKE est zonal.** Il est créé dans la `zone` configurée, avec un plan de contrôle et un unique pool de nœuds. Il n'y a pas d'option de cluster régional dans ce module.
- **Les images de conteneurs que vous construisez pendant le lab ne sont pas gérées par le module.** Les images poussées vers Artifact Registry / Container Registry et tous les PersistentVolumeClaims que vous créez persistent jusqu'à ce que vous les supprimiez manuellement (les PVC sont supprimés lorsque le cluster est détruit).

---

## 2. Services Google Cloud et méthodes d'exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT`, `REGION` et `ZONE` sont définis pour correspondre à votre déploiement. Les noms de ressources sont indiqués dans les [sorties](#5-outputs) du déploiement.

### A. Migrate to Containers (les outils de migration) {#a-migrate-to-containers-the-migration-tooling}

Migrate to Containers est fourni sous la forme de deux outils en ligne de commande plutôt que comme un service cloud managé. La CLI **`mcdc`** s'exécute sur chaque VM source pour collecter des données système et produire un rapport d'adéquation à la conteneurisation (évaluant la charge de travail pour les parcours GKE, GKE Autopilot, Cloud Run et Compute Engine). La CLI **`m2c`** s'exécute sur la VM workstation pour copier le système de fichiers d'une VM source, l'analyser pour en faire un plan de migration, migrer les données persistantes vers GKE et générer les Dockerfiles et les manifests Kubernetes. Les deux sont préinstallés par les scripts de démarrage du module.

- **Console :** il n'y a pas d'interface de console dédiée pour le flux de travail en ligne de commande. Suivez la progression via les VM sources (Compute Engine) et les charges de travail résultantes (Kubernetes Engine → Workloads).
- **CLI (exécutée sur la VM workstation via SSH) :**
  ```bash
  # Connect to the workstation, then verify the toolchain:
  gcloud compute ssh <m2c-cli-vm> --project "$PROJECT" --zone "$ZONE"
  sudo /install_container_tools.sh        # checks m2c, kubectl, skaffold, docker, auth plugin
  m2c version
  # Core migration commands (see the Lab Guide for the full sequence):
  m2c copy gcloud -p "$PROJECT" -z "$ZONE" -n <source-vm> -o <out-dir> --filters /root/filters.txt
  m2c analyze -s <copied-fs> -p linux-vm-container -o ./migration
  m2c migrate-data -i migration -n default
  m2c generate -i ./migration -o ./artifacts
  ```

### B. Compute Engine — VM sources et workstation {#b-compute-engine--source-vms-and-workstation}

Trois VM Compute Engine sont provisionnées, toutes sous Ubuntu 22.04 avec des IP publiques pour l'accès SSH :

- la **VM source PostgreSQL** (étiquetée `postgres`) exécutant PostgreSQL 14 avec une base de données pré-initialisée `petclinic`,
- la **VM source Tomcat** (étiquetée `tomcat`) exécutant Apache Tomcat 10 avec l'application Spring PetClinic, accessible sur le port 8080, et
- la **VM workstation de migration** dotée d'un grand disque de démarrage pour stocker les copies des systèmes de fichiers sources.

- **Console :** Compute Engine → VM instances. Utilisez le bouton SSH ou ouvrez la console série pour observer le script de démarrage.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT"
  gcloud compute ssh <vm-name> --project "$PROJECT" --zone "$ZONE"
  # Confirm a VM's startup script finished:
  gcloud compute ssh <vm-name> --project "$PROJECT" --zone "$ZONE" \
    --command 'tail -5 /var/log/startup-script.log'
  ```

### C. GKE — la cible de migration {#c-gke--the-migration-target}

Un cluster GKE zonal et standard reçoit les conteneurs migrés. Son pool de nœuds par défaut est remplacé par un pool géré par le module, dimensionné par `gke_node_count` (par défaut 3) et `gke_node_machine_type` (par défaut `e2-medium`), les nœuds étant dotés de la portée `cloud-platform` pour pouvoir extraire des images et communiquer avec d'autres API Google Cloud. Le cluster utilise la mise en réseau native VPC avec des plages de pods et de services attribuées automatiquement.

- **Console :** Kubernetes Engine → Clusters pour le cluster et le pool de nœuds ; Workloads et Services & Ingress pour les applications migrées une fois déployées.
- **CLI :**
  ```bash
  gcloud container clusters list --project "$PROJECT"
  gcloud container clusters get-credentials <cluster-name> --zone "$ZONE" --project "$PROJECT"
  kubectl get nodes
  kubectl get pods,svc,pvc -n default     # migrated workloads land in the default namespace
  ```

### D. Réseau VPC et pare-feu {#d-vpc-network--firewall}

Le module crée un VPC en mode automatique et les règles de pare-feu nécessaires au lab : trafic interne entre les instances, SSH (22) et ICMP depuis n'importe où, et HTTP sur le port 8080 vers les instances étiquetées `tomcat` afin que l'application PetClinic soit accessible. La workstation de migration accède aux VM sources via ce réseau interne pour copier leurs systèmes de fichiers.

- **Console :** VPC network → VPC networks pour le réseau ; VPC network → Firewall pour les règles.
- **CLI :**
  ```bash
  gcloud compute networks list --project "$PROJECT"
  gcloud compute firewall-rules list --project "$PROJECT" --filter="network~mig-"
  ```

---

## 3. Comportement {#3-behaviour}

**Ce qui est provisionné lors d'un apply.** Un seul apply construit l'environnement complet : le VPC et les règles de pare-feu, les trois VM Compute Engine (chacune dotée d'un script de démarrage qui installe et configure son logiciel) et le cluster GKE avec son pool de nœuds. Les API de projet requises (Compute, GKE, Artifact Registry, Container Registry, IAM, Resource Manager, Storage, Logging, Monitoring) sont activées automatiquement lorsque `enable_services` est laissé sur actif.

**Configuration au premier démarrage.** Les scripts de démarrage des VM effectuent un travail réel et prennent du temps :

- La VM PostgreSQL installe PostgreSQL 14, crée la base de données `petclinic`, définit le mot de passe utilisateur `postgres`, ouvre le serveur aux connexions distantes et installe la CLI d'évaluation `mcdc` ainsi qu'un assistant `/assess_mcdc.sh`.
- La VM Tomcat installe Java 17, Maven et Tomcat 10, clone et compile le WAR Spring PetClinic, le déploie, et installe `mcdc` et `/assess_mcdc.sh`. Elle pointe l'application vers la VM PostgreSQL en ajoutant son IP interne à `/etc/hosts` en tant que `petclinic-postgres`.
- La VM workstation installe Docker, la CLI `m2c`, `kubectl`, Skaffold et le plug-in d'authentification GKE, et écrit des scripts utilitaires (`/install_container_tools.sh`, une règle d'exclusion de copie `filters.txt` et un répertoire de travail).

**Le flux de travail de migration (piloté par l'opérateur).** Une fois l'infrastructure en place, l'opérateur effectue la migration manuellement depuis la VM workstation. Le parcours de bout en bout est le suivant :

1. **Évaluer** chaque VM source avec `mcdc` (exécuter `/assess_mcdc.sh`) pour confirmer l'aptitude à la conteneurisation et identifier les ports utilisés par chaque charge de travail.
2. **Copier** le système de fichiers d'une VM source vers la workstation avec `m2c copy` (utilise rsync via SSH — la VM source continue de tourner et n'est jamais modifiée).
3. **Analyser** la copie avec `m2c analyze` pour produire un plan de migration, puis le personnaliser (nom de l'image, points de terminaison exposés, chemins des volumes persistants).
4. **Migrer les données** pour les charges de travail avec état (stateful) avec `m2c migrate-data`, ce qui crée et remplit un PersistentVolumeClaim GKE.
5. **Générer** les Dockerfiles, les manifests Kubernetes et une configuration Skaffold avec `m2c generate`.
6. **Déployer** sur GKE avec `skaffold run`, puis exploiter les charges de travail à l'aide des fonctionnalités natives de Kubernetes (mise à l'échelle, Horizontal Pod Autoscaling, mises à jour progressives).

**Suivi manuel effectué par l'opérateur.** Toutes les étapes M2C ci-dessus sont manuelles et sont documentées en détail dans le guide de lab. Le module fournit uniquement l'environnement et les scripts utilitaires ; il n'orchestre pas la migration.

**Comportement lors du nettoyage.** La destruction du module supprime tout ce qu'il a créé — les VM, le cluster GKE et son pool de nœuds, les règles de pare-feu et le VPC. Deux éléments ne sont **pas** nettoyés automatiquement : les images de conteneurs que vous avez poussées vers Artifact Registry / Container Registry pendant le lab (supprimez-les manuellement) et tous les PersistentVolumeClaims que vous avez créés (ceux-ci sont supprimés lorsque le cluster est détruit, mais doivent être supprimés à la main si vous conservez le cluster).

**Notes sur l'exécution.** Les versions de la chaîne d'outils de migration sont récupérées depuis des points de terminaison publics au démarrage ; si un point de terminaison est brièvement indisponible, une étape d'installation peut être ignorée silencieusement, vérifiez donc avec `/install_container_tools.sh` avant de commencer. L'application Tomcat rétablit d'elle-même sa connexion à la base de données une fois que PostgreSQL a terminé son initialisation, de sorte qu'une erreur de connexion transitoire immédiatement après le déploiement est normale.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement.

### Groupe 1 — Projet et emplacement {#group-1--project--location}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. Doit déjà exister. |
| `tenant_id` | `demo` | Métadonnées uniquement — acceptées et validées (1 à 20 lettres minuscules, chiffres, tirets) mais non référencées par une ressource de ce module. Les noms de ressources utilisent `deployment_id`, et non `tenant_id`. |
| `region` | `us-central1` | Métadonnées uniquement — aucune ressource de ce module ne fait référence à `region`. Chaque ressource est placée par `zone`. |
| `zone` | `us-central1-a` | Zone pour les VM et le cluster GKE. C'est la seule saisie d'emplacement qui a un effet. |

### Groupe 3 — Réseau {#group-3--network}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_vpc` | `true` | Crée un nouveau VPC en mode automatique pour le lab. Définissez `false` uniquement si un VPC nommé `mig-<id>-vpc` existe déjà. |
| `create_default_firewall_rules` | `true` | Crée les règles allow-internal, allow-SSH et allow-ICMP. Désactivez si des règles équivalentes existent déjà. |
| `internal_traffic_cidr` | `10.128.0.0/9` | Plage source pour la règle allow-internal. Correspond à la plage de sous-réseau en mode automatique ; à remplacer pour un VPC en mode personnalisé. |

### Groupe 4 — VM sources {#group-4--source-vms}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `postgres_machine_type` | `e2-medium` | Type de machine pour la VM source PostgreSQL 14. |
| `postgres_disk_size_gb` | `20` | Taille du disque de démarrage (Go) pour la VM PostgreSQL ; 20 Go minimum recommandés. |
| `tomcat_machine_type` | `e2-medium` | Type de machine pour la VM source Tomcat 10 / PetClinic. |
| `tomcat_disk_size_gb` | `20` | Taille du disque de démarrage (Go) pour la VM Tomcat ; 20 Go minimum recommandés. |

### Groupe 5 — VM workstation Migrate to Containers {#group-5--migrate-to-containers-cli-vm}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `m2c_machine_type` | `e2-standard-4` | Type de machine pour la VM workstation. Nécessite suffisamment de processeur/mémoire pour copier et analyser les systèmes de fichiers sources. |
| `m2c_disk_size_gb` | `200` | Taille du disque de démarrage (Go). Doit contenir les copies des systèmes de fichiers des VM sources ainsi que l'espace de travail ; la valeur par défaut généreuse est intentionnelle. |

### Groupe 6 — Cluster GKE {#group-6--gke-cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `gke_node_machine_type` | `e2-medium` | Type de machine pour le pool de nœuds GKE qui exécute les charges de travail migrées. |
| `gke_node_count` | `3` | Nombre de nœuds ; 3 permet d'exécuter à la fois un StatefulSet et un Deployment pendant le lab. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer l'environnement.

| Sortie | Description |
|---|---|
| `deployment_id` | Le suffixe de déploiement utilisé dans tous les noms de ressources. |
| `project_id` | ID du projet GCP. |
| `gke_cluster_name` | Nom du cluster GKE qui reçoit les charges de travail migrées. |
| `gke_cluster_location` | Zone où le cluster GKE est déployé. |
| `postgres_vm_name` | Nom d'instance de la VM source PostgreSQL. |
| `postgres_vm_internal_ip` | IP interne de la VM source PostgreSQL. |
| `tomcat_vm_name` | Nom d'instance de la VM source Tomcat. |
| `tomcat_vm_external_ip` | IP externe de la VM Tomcat (parcourir PetClinic sur le port 8080). |
| `m2c_cli_vm_name` | Nom d'instance de la VM workstation de migration. |
| `petclinic_url` | URL complète dans le navigateur pour l'application PetClinic sur la VM Tomcat. |
| `vpc_name` | Nom du réseau VPC créé pour le lab. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `deployment_id` | défini une fois | Critique | Intégré dans chaque nom de ressource. Le modifier après le déploiement force la recréation du VPC, des VM et du cluster GKE. |
| `create_vpc` | `true` | Élevé | Définir `false` nécessite un VPC préexistant nommé exactement `mig-<id>-vpc` — il n'y a pas de variable pour pointer vers un réseau nommé différemment, l'apply échoue donc s'il est absent. |
| `zone` | zone valide et disponible | Élevé | Chaque VM et le cluster GKE se déploient dans `zone` ; une zone invalide ou dont la capacité est saturée fait échouer l'apply. `region` est inerte, un `zone` en dehors de `region` est donc sans conséquence. |
| `m2c_disk_size_gb` | `200` | Élevé | Un disque de workstation trop petit ne peut pas contenir les systèmes de fichiers sources copiés, et `m2c copy` échoue en cours de route. |
| `enable_services` | `true` | Élevé | Si les API requises ne sont pas déjà activées et que ceci vaut `false`, la création de ressources échoue immédiatement. Ne désactivez que lorsque toutes les API requises sont confirmées comme activées. |
| `gke_node_count` | `3` | Moyen | Moins de 3 nœuds peuvent empêcher un StatefulSet et un Deployment migrés d'être planifiés simultanément pendant le lab. |
| `create_default_firewall_rules` | `true` | Moyen | Sans la règle allow-internal, la workstation ne peut pas atteindre les VM sources pour copier leurs systèmes de fichiers ; sans allow-SSH, vous ne pouvez pas vous connecter pour piloter le lab. |
| `postgres_disk_size_gb` / `tomcat_disk_size_gb` | `20`+ | Moyen | Des disques de démarrage sous-dimensionnés peuvent manquer d'espace pendant la configuration de PostgreSQL ou le build Maven de PetClinic. |
| Portée du pare-feu SSH / Tomcat | restreindre pour les projets partagés | Moyen | SSH (22) et Tomcat (8080) sont ouverts à `0.0.0.0/0` par défaut — acceptable pour un lab de courte durée, mais restreignez les plages sources dans les projets de longue durée ou partagés. |
| Images créées pour le lab et PVC | nettoyer manuellement | Low | Les images poussées pendant le lab et les PVC conservés ne sont pas supprimés par destroy et continuent d'engendrer des coûts de stockage jusqu'à leur suppression. |

---

Pour consulter le guide complet de l'opérateur — évaluation, copie/analyse, migration des données, génération de manifests, déploiement GKE et opérations du jour 2 —, reportez-vous au **[guide de lab](https://docs.radmodules.dev/docs/labs/Container_Migration)**.
