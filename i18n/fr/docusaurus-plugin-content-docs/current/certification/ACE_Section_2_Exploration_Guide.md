---
title: "Préparation à l'ACE, section 2 : Planification et mise en œuvre de solutions"
description: "Préparez la section 2 de l'examen Associate Cloud Engineer (ACE) — planification et mise en œuvre d'une solution cloud — avec des labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/ACE_Section_2_Exploration_Guide.md @ ab01ef0f sha256:2af4fe69bcf7 -->

# Guide de préparation à la certification ACE : Section 2 — Planification et mise en œuvre d'une solution cloud (~30 % de l'examen) {#ace-certification-preparation-guide-section-2--planning-and-implementing-a-cloud-solution-30-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/ace_section2.png" alt="ACE Certification Preparation Guide: Section 2 — Planning and implementing a cloud solution (~30% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce guide couvre la section 2 de l'examen en utilisant les modules socles de la plateforme RAD comme lab pratique. Les quatre modules socles sont exploités : `Services_GCP` fournit le VPC, les bases de données et (en option) le cluster GKE Autopilot ; `App_CloudRun` et `App_GKE` sont les deux moteurs de déploiement ; la bibliothèque partagée `App_Common` gère le stockage, les secrets et les builds. Déployez d'abord le profil **Serverless application**, puis le profil **Kubernetes application** à partir de la [carte des labs](ACE_Certification_Guide.md).

---

## 2.1 Planification et mise en œuvre des ressources de calcul {#21-planning-and-implementing-compute-resources}

> ⏱ ~90 min · 💰 faible pour Cloud Run (passage à zéro) ; modéré pour GKE Autopilot · ⚙️ Nécessite : le profil Serverless application ; le profil Kubernetes application pour la partie GKE

**Pourquoi l'examen aborde ce sujet** — La compétence majeure de la section 2 est le *choix* de la bonne plateforme de calcul — Compute Engine pour un contrôle total du système d'exploitation, GKE pour l'orchestration de conteneurs, Cloud Run pour les conteneurs sans état orientés requêtes, Cloud Run functions pour les blocs de code pilotés par des événements, Agent Runtime sur Gemini Enterprise Agent Platform (anciennement Vertex AI Agent Engine) pour les agents IA hébergés —, puis la configuration correcte du dimensionnement et des ressources sur chacune. Attendez-vous à des scénarios contrastant les aspects économiques du passage à zéro, les démarrages à froid, la sélection du type de machine (y compris les types de machines personnalisés), la tarification Spot, le choix des disques Compute Engine (Persistent Disk zonal vs régional ou Hyperdisk), OS Login et VM Manager, les configurations de cluster GKE (Autopilot, régional, privé), le traitement piloté par des événements (Pub/Sub, notifications Cloud Storage, Eventarc) et les cas où une charge de travail nécessite des GPU ou des TPU.

**Comment RAD l'implémente** — La même application peut être déployée via `App_CloudRun` ou `App_GKE`, ce qui rend la comparaison concrète :

*Cloud Run* (`App_CloudRun`) :

| Variable | Valeur par défaut | Remarques |
|---|---|---|
| `container_image_source` | `"custom"` | `prebuilt` déploie `container_image` directement ; `custom` compile avec Cloud Build |
| `min_instance_count` | `0` | 0 = passage à zéro ; ≥1 élimine les démarrages à froid |
| `max_instance_count` | `1` | Plafond de coûts (1–1000) |
| `container_resources` | `cpu_limit = "1000m"`, `memory_limit = "512Mi"` | Capacité par réplica |
| `container_port` | `8080` | Port vers lequel Cloud Run route les requêtes |
| `execution_environment` | `"gen2"` | gen2 est requis pour les volumes NFS et GCS Fuse |
| `timeout_seconds` | `300` | Délai d'attente de la requête (timeout), 0–3600 |
| `cpu_always_allocated` | `false` | La facturation par défaut est basée sur les requêtes (processeur facturé uniquement pendant le traitement des requêtes) ; définissez `true` pour maintenir le processeur alloué entre les requêtes |

`enable_image_mirroring` (par défaut `true`) copie d'abord les images publiques dans Artifact Registry (une copie tenant compte du condensé), de sorte que le service ne récupère jamais rien directement depuis Docker Hub.

*GKE* (`App_GKE`) : `min_instance_count` (par défaut `1`) et `max_instance_count` (par défaut `3`) deviennent les réplicas min/max d'un HPA ; `container_resources` devient les requêtes/limites des pods (Autopilot facture selon les requêtes). `workload_type` (par défaut `null`) correspond à un Deployment, mais définir `stateful_pvc_enabled = true` sélectionne automatiquement un StatefulSet avec des PVC par réplica (`stateful_pvc_size`, `stateful_pvc_mount_path` requis) ; combiner explicitement `workload_type = "Deployment"` avec `stateful_pvc_enabled = true` échoue au moment du plan. `enable_vertical_pod_autoscaling` (par défaut `false`) ajoute un VPA. Le cluster lui-même provient de `Services_GCP` : `gke_cluster_mode` (par défaut `AUTOPILOT`, ou `STANDARD` avec un pool de nœuds `e2-standard-4` explicite effectuant une mise à l'échelle automatique de 1 à 5 nœuds via `gke_node_min_count`/`gke_node_max_count`), emplacement régional, nœuds privés (un cluster privé avec sa propre plage de plan de contrôle provenant de `gke_master_base_cidr`), canal de publication REGULAR, Workload Identity et Managed Prometheus.

*Compute Engine apparaît une seule fois :* `create_network_filesystem` (par défaut `true`) exécute une VM Ubuntu `e2-small` à partir d'un modèle d'instance dans un groupe d'instances géré de taille 1, avec un disque de démarrage zonal `pd-standard` et un disque de données avec état `pd-ssd`, OS Login activé dans les métadonnées de l'instance (`enable-oslogin = true`), Shielded VM, des sondes de santé TCP avec auto-réparation (auto-healing) et un calendrier de clichés (snapshots) quotidiens (rétention de 7 jours) — un MIG petit mais réel à inspecter. Le MIG est fixé à une seule instance ; il ne s'adapte pas automatiquement.

*Le traitement piloté par des événements apparaît également une seule fois :* `enable_auto_password_rotation` (par défaut `false`) connecte les notifications de rotation de Secret Manager à un topic Pub/Sub, et un déclencheur Eventarc (`google.cloud.pubsub.topic.v1.messagePublished`) les achemine vers un service de répartition Cloud Run — le modèle Pub/Sub → Eventarc → Cloud Run décrit par l'examen.

**Essayez par vous-même**
1. Déployez le profil Serverless application, puis inspectez le service et ses révisions :
   ```bash
   gcloud run services list --region=us-central1
   gcloud run services describe <service-name> --region=us-central1 \
     --format="yaml(spec.template.spec.containers[0].resources, spec.template.metadata.annotations)"
   ```
   Dans **Cloud Run > service > Revisions**, confirmez que le processeur et la mémoire correspondent à `container_resources`.
2. Modifiez `max_instance_count` par `5` dans le portail et redéployez ; observez l'apparition de la nouvelle révision avec `gcloud run revisions list --service=<service-name> --region=us-central1`.
3. Déployez le profil Kubernetes application, connectez-vous et inspectez la charge de travail :
   ```bash
   gcloud container clusters get-credentials gke-cluster-1 --region=us-central1
   kubectl get deployments,hpa,pods -n <namespace>
   kubectl describe hpa -n <namespace>
   ```
4. Inspectez l'unique VM Compute Engine et son MIG : `gcloud compute instance-groups managed list` et `gcloud compute instances list --filter="name~nfs"`.
5. Vous savez que cela a fonctionné lorsque le HPA affiche `MINPODS 1 / MAXPODS 3` (ou vos valeurs personnalisées) et que la révision Cloud Run affiche vos limites de processeur et de mémoire.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Une API HTTP sans état a un trafic imprévisible et par pics, et l'équipe ne souhaite rien payer pendant les nuits d'inactivité. Cloud Run ou GKE, et quelle variable RAD exprime cette décision ?</summary>

A : Cloud Run avec `min_instance_count = 0` — Cloud Run passe à zéro entre les requêtes et ne facture que pendant le service. Les pods GKE Autopilot (minimum HPA de 1 dans ce module) continuent de facturer leurs demandes de ressources 24h/24. Le compromis est la latence de démarrage à froid sur la première requête après une inactivité.
</details>

<details>
<summary>Q2 : Vous définissez <code>stateful_pvc_enabled = true</code> dans App_GKE sans modifier <code>workload_type</code>. Qu'est-ce qui est déployé et pourquoi ?</summary>

A : Un StatefulSet. Le module sélectionne automatiquement StatefulSet chaque fois que des PVC par réplica sont demandés, car les Deployment ne peuvent pas donner à chaque réplica son propre volume stable et son identité propre. Forcer `workload_type = "Deployment"` en même temps échoue lors de la validation au moment du plan.
</details>

<details>
<summary>Q3 : Sur GKE Autopilot, que se passe-t-il si la configuration d'un conteneur n'a aucune requête de processeur/mémoire, et pourquoi le module les définit-il toujours ?</summary>

A : Autopilot exige des requêtes de ressources — soit il rejette le pod, soit il applique des valeurs par défaut, et il facture par ressource demandée. Le module intègre toujours `container_resources` dans les requêtes/limites afin que la planification et la facturation soient déterministes.
</details>

**Au-delà des modules** — Compute Engine à usage général, Cloud Run functions, Agent Runtime et les accélérateurs ne sont pas implémentés. Pour l'examen :
- Créez vous-même une VM : `gcloud compute instances create test-vm --zone=us-central1-a --machine-type=e2-micro`, puis connectez-vous en SSH avec `gcloud compute ssh test-vm --zone=us-central1-a`. Étudiez les familles de machines (E2/N2/C3), les types de machines personnalisés (`--custom-cpu`/`--custom-memory`), les VM Spot (`--provisioning-model=SPOT`), les politiques de disponibilité (maintenance sur l'hôte, redémarrage automatique), les clés SSH par rapport à OS Login, ainsi que les modèles d'instance et un MIG mis à l'échelle automatiquement (`gcloud compute instance-groups managed set-autoscaling`).
- Stockage Compute Engine : Persistent Disk zonal vs régional (réplication synchrone sur deux zones) vs Google Cloud Hyperdisk (performances provisionnées indépendamment de la taille).
- VM Manager : inventaire du système d'exploitation, gestion des correctifs et politiques du système d'exploitation sur un parc (repose sur l'agent OS Config).
- Cloud Run functions : `gcloud functions deploy` avec un déclencheur HTTP, Pub/Sub ou Cloud Storage ; sachez qu'elles s'exécutent sur Cloud Run et que les événements sont acheminés via Eventarc.
- Agent Runtime sur Gemini Enterprise Agent Platform (anciennement Vertex AI Agent Engine) : comprenez qu'il s'agit de l'option gérée pour héberger des agents IA, et sachez quand la choisir plutôt que d'exécuter un conteneur d'agent sur Cloud Run ou GKE.
- GPU vs TPU : les GPU pour les charges de travail de machine learning et graphiques à usage général (attachables à Compute Engine, GKE et Cloud Run), les TPU pour l'entraînement et l'inférence à grande échelle avec TensorFlow/JAX/PyTorch. Vérifiez d'abord la disponibilité régionale.
- `kubectl` : installez-le (`gcloud components install kubectl gke-gcloud-auth-plugin`, ou il est préinstallé dans Cloud Shell) avant `get-credentials`.
- Opérations de pool de nœuds GKE Standard (`gcloud container node-pools create/resize`) — le cluster RAD utilise par défaut Autopilot où les pools de nœuds sont invisibles.

**⚠️ Piège d'examen** — `max_instance_count` de Cloud Run est défini par défaut sur 1 dans ce module : un test de charge plafonnera rapidement et ce n'est pas une limitation de Cloud Run, juste un plafond de coûts délibéré. À l'examen, les scénarios où « le service arrête de s'adapter » sont généralement un paramètre de max-instances, et non un quota.

---

## 2.2 Planification et mise en œuvre des solutions de stockage et de données {#22-planning-and-implementing-storage-and-data-solutions}

> ⏱ ~75 min · 💰 Cloud SQL représente le coût de base dominant ; Filestore (`BASIC_HDD` 1 Tio) et Redis ajoutent un coût significatif — supprimez-les après le lab · ⚙️ Nécessite : la plateforme de base ; basculez `create_redis` / `create_filestore_nfs` pour ces labs

**Pourquoi l'examen aborde ce sujet** — La section 2.2 teste la sélection de produits : stockage objet (GCS) vs stockage de fichiers (Filestore) vs stockage bloc, relationnel (Cloud SQL/AlloyDB/Spanner) vs NoSQL (Firestore/Bigtable), mise en cache (Memorystore), et déplacement de données (Dataflow, Pub/Sub, Managed Service for Apache Kafka), ainsi que les produits de fichiers plus récents (Google Cloud NetApp Volumes, Google Cloud Managed Lustre). Elle teste également les paramètres de création de base — classes de stockage, disponibilité régionale vs zonale, connectivité privée aux bases de données gérées —, ainsi que le chargement des données et leur redondance entre les régions.

**Comment RAD l'implémente** — `Services_GCP` provisionne la couche de données ; les modules d'application la consomment et la montent.

| Variable (Services_GCP) | Valeur par défaut | Ce qu'elle crée |
|---|---|---|
| `create_postgres` | `false` (les profils définissent `true`) | Cloud SQL PostgreSQL (`postgres_database_version` par défaut `POSTGRES_17`, `postgres_tier` par défaut `db-g1-small`) |
| `postgres_database_availability_type` | `ZONAL` | Définissez `REGIONAL` pour la haute disponibilité avec une base de secours synchrone |
| `create_postgres_read_replica` | `false` | Réplicas de lecture zonaux (`postgres_read_replica_count` par défaut `1`) |
| `create_mysql` | `false` | Cloud SQL MySQL (`mysql_database_version` par défaut `MYSQL_8_4`) |
| `enable_alloydb` | `false` | Cluster AlloyDB + primaire (`alloydb_cpu_count` par défaut `2`) |
| `create_firestore` | `false` | Base de données Firestore (mode Native) |
| `create_redis` | `false` | Memorystore Redis (`redis_tier` par défaut `BASIC`, `redis_memory_size_gb` par défaut `1`, AUTH activé) |
| `create_filestore_nfs` | `false` | Filestore (`filestore_tier` par défaut `BASIC_HDD`, `filestore_capacity_gb` par défaut `1024`) |

L'instance Cloud SQL possède uniquement une adresse IP privée (pas d'IPv4 publique, mode SSL chiffré obligatoire), accessible via Private Services Access, avec des sauvegardes quotidiennes automatisées (7 conservées, 04:00 UTC) et la récupération à un instant T (PITR) activée. La persistance Redis (`redis_persistence_mode`, par défaut `DISABLED`) n'est configurable que sur le palier `STANDARD_HA`, et les préconditions au moment du plan rejettent le palier `BASIC` lorsque `resource_labels.environment = "production"` — et rejettent également `redis_persistence_mode = "DISABLED"` sur une instance de production `STANDARD_HA`, de sorte que les caches de production doivent activer la persistance `RDB` ou `AOF`.

Du côté de l'application, `storage_buckets` (par défaut `[]`, avec `create_cloud_storage` par défaut `true`) provisionne des buckets GCS par entrée — `location` utilisant par défaut la région de déploiement (définissez une multirégion telle que `US` pour une redondance interrégionale), `storage_class` par défaut `STANDARD`, `versioning_enabled` par défaut `false`, `public_access_prevention` par défaut `"enforced"`, ainsi que `lifecycle_rules` et CORS facultatifs (la couche de stockage objet de la plateforme). `gcs_volumes` monte les buckets dans le conteneur via GCS Fuse, `enable_nfs` (par défaut `true`) monte le partage NFS sur `nfs_mount_path` (par défaut `/mnt/nfs`), et `database_type` (par défaut `POSTGRES` ; `MYSQL`/`NONE`) sélectionne le moteur Cloud SQL auquel l'application se connecte, relié par le Cloud SQL Auth Proxy (un volume de socket Unix sur Cloud Run via `enable_cloudsql_volume` par défaut `true` ; un conteneur secondaire proxy sur GKE). Pour charger les données, `enable_backup_import` (par défaut `false`) charge un dump de base de données existant à partir d'un objet GCS dans cette base de données via un job ponctuel (exploré à la section 3.2).

**Essayez par vous-même**
1. Inspectez la base de données à partir de la CLI et confirmez qu'elle n'a pas d'IP publique :
   ```bash
   gcloud sql instances list
   gcloud sql instances describe <instance-name> \
     --format="yaml(settings.availabilityType, settings.ipConfiguration, settings.backupConfiguration)"
   ```
   Notez `pointInTimeRecoveryEnabled: true` et l'absence d'adresse publique.
2. Dans le portail, ajoutez un bucket : `storage_buckets = [{ name_suffix = "media", versioning_enabled = true, storage_class = "NEARLINE" }]`, redéployez, puis vérifiez :
   ```bash
   gcloud storage buckets list --format="table(name, storageClass, versioning_enabled)"
   gcloud storage cp /etc/hostname gs://<bucket-name>/test.txt && gcloud storage ls -L gs://<bucket-name>/test.txt
   ```
3. Définissez `create_redis = true` et `create_filestore_nfs = true` dans Services_GCP, redéployez, puis : `gcloud redis instances list --region=us-central1` et `gcloud filestore instances list`. Vérifiez l'authentification (AUTH) Redis et l'IP privée dans la sortie.
4. Vous savez que cela a fonctionné lorsque le bucket affiche la classe `NEARLINE` avec le versionage activé, et que l'instance SQL affiche `availabilityType: ZONAL` avec les sauvegardes activées.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : L'application a besoin d'un système de fichiers partagé en lecture-écriture monté simultanément par 10 instances Cloud Run. GCS, Filestore ou un disque persistant ?</summary>

A : Filestore (ou le serveur NFS du module) — il s'agit d'un partage de fichiers NFS géré prenant en charge l'accès POSIX multi-écrivain simultané, que RAD monte via `enable_nfs`/`nfs_mount_path`. Les disques persistants sont des périphériques de blocs à écrivain unique ; GCS est un stockage objet (le point de montage GCS Fuse utilise une sémantique d'objets à cohérence éventuelle, et non un système de fichiers POSIX).
</details>

<details>
<summary>Q2 : Revue du lancement en production : l'instance Cloud SQL doit survivre à une panne de zone. Quelle variable unique modifie-t-on, et que fait-elle réellement ?</summary>

A : `postgres_database_availability_type = "REGIONAL"`. Cloud SQL maintient alors une base de secours synchrone dans une deuxième zone de la même région avec basculement automatique. Cela double approximativement le coût de l'instance et n'est pas la même chose qu'un réplica de lecture (asynchrone, zonal dans ce module, sans basculement automatique).
</details>

<details>
<summary>Q3 : Pourquoi le module rejette-t-il <code>redis_tier = "BASIC"</code> lorsque <code>resource_labels.environment = "production"</code> ?</summary>

A : Le palier BASIC est un nœud unique sans réplication et sans SLA — un événement de maintenance ou une panne de nœud vide le cache et provoque une interruption. STANDARD_HA ajoute un réplica avec basculement automatique, et seul STANDARD_HA prend en charge la persistance RDB/AOF dans ce module.
</details>

**Lab optionnel** — [Data Pipeline](https://docs.radmodules.dev/docs/labs/Data_Pipeline) met en pratique les parties BigQuery, Pub/Sub et Dataflow de cet objectif : charger un fichier CSV avec `bq load`, comparer les estimations `--dry_run`, publier des messages sur un topic et exécuter un job Dataflow.

**Au-delà des modules** — Non implémenté par les modules du socle : BigQuery, Spanner, Bigtable, Dataflow, Pub/Sub en tant que bus de messagerie applicative, Google Cloud Managed Service for Apache Kafka, Google Cloud NetApp Volumes, Google Cloud Managed Lustre et Storage Transfer Service. Pour l'examen : charger un CSV dans BigQuery (`bq load` + `bq query --dry_run` pour l'estimation des coûts), créer et supprimer une petite instance Spanner, publier/récupérer un message Pub/Sub (`gcloud pubsub topics create t && gcloud pubsub subscriptions create s --topic=t`), savoir où se placent Dataflow (pipelines Apache Beam gérés), Managed Kafka (streaming compatible Kafka), NetApp Volumes (NFS/SMB géré) et Managed Lustre (système de fichiers parallèle à haut débit pour l'IA/le HPC), comparer les méthodes de chargement de données (`gcloud storage cp` pour le téléchargement en ligne de commande, chargements BigQuery depuis Cloud Storage, Storage Transfer Service pour les transferts volumineux ou récurrents), et passer en revue les classes de stockage GCS (Standard/Nearline/Coldline/Archive avec des durées minimales de 0/30/90/365 jours) ainsi que les emplacements de bucket multirégion (multi-region) et double région (dual-region).

**⚠️ Piège d'examen** — « Sauvegardes activées » ≠ récupération illimitée : PITR (activé ici avec une conservation des journaux de transactions de 7 jours) vous permet de restaurer à un moment précis de la fenêtre ; les sauvegardes quotidiennes seules ne restaurent qu'aux clichés de sauvegarde. MySQL dans ce module possède la journalisation binaire mais aucun bloc de configuration PITR — ne présumez pas d'une parité entre les moteurs.

---

## 2.3 Planification et mise en œuvre des ressources réseau {#23-planning-and-implementing-networking-resources}

> ⏱ ~75 min · 💰 le lab Cloud Armor + équilibreur de charge mondial ajoute un coût de règle de transfert et de politique · ⚙️ Nécessite : la plateforme de base ; `enable_cloud_armor = true` avec un domaine pour le lab de l'équilibreur de charge

**Pourquoi l'examen aborde ce sujet** — Vous devez être capable de créer un VPC en mode personnalisé avec des sous-réseaux, d'écrire des règles de pare-feu VPC avec des priorités et des balises cible (target tags) ainsi que des politiques Cloud Next Generation Firewall (Cloud NGFW) qui ciblent des balises sécurisées (secure Tags) ou des comptes de service, de connecter des réseaux (Cloud VPN, VPC Network Peering, Cloud Interconnect), de distinguer les niveaux de service réseau Premium et Standard, de fournir un accès Internet sortant aux instances privées via Cloud NAT, et de choisir le bon équilibreur de charge (Application LB externe mondial pour HTTP(S), Network LB passthrough pour TCP/UDP). L'accès privé aux services gérés (Private Services Access vs Private Google Access vs Private Service Connect) est un scénario récurrent.

**Comment RAD l'implémente** — `Services_GCP` crée un VPC de mode personnalisé `vpc-network-{prefix}` (les sous-réseaux ne sont pas créés automatiquement) avec un sous-réseau par région dans `availability_regions` (par défaut `["us-central1"]`, plages CIDR issues de `subnet_cidr_range`, par défaut `["10.0.0.0/22"]`), un Cloud Router + Cloud NAT par région (`{network}-nat-gw-{region}`), ainsi qu'une plage de peering d'accès aux services privés (Private Services Access) (`/16`) utilisée par Cloud SQL, Redis et Filestore pour les IP privées. Les règles de pare-feu sont basées sur des tags et des plages : `{network}-fw-allow-lb-hc` autorise les plages de sondes de santé Google `130.211.0.0/22` et `35.191.0.0/16` ; `{network}-fw-allow-iap-ssh` autorise la plage de transfert TCP IAP `35.235.240.0/20` sur tcp:22 ; les règles NFS/Redis ciblent les tags `nfsserver`/`redisserver` ; les règles HTTP ciblent les tags `httpserver`/`webserver` sur les ports 80/443/8080/8443. Les plages secondaires GKE (pods/services) sont extraites de `gke_pod_base_cidr` (par défaut `10.64.0.0/10`) et `gke_service_base_cidr` (par défaut `10.8.0.0/16`) uniquement lorsque le cluster est activé.

Sur la périphérie : dans `App_CloudRun`, `vpc_egress_setting` (par défaut `PRIVATE_RANGES_ONLY`, ou `ALL_TRAFFIC`) contrôle la sortie VPC directe (Direct VPC egress) (le service obtient une interface réseau dans le sous-réseau — aucun connecteur Serverless VPC Access n'est utilisé), et `ingress_settings` (par défaut `all`) contrôle qui peut atteindre le service. `enable_cloud_armor` (par défaut `false`) provisionne un équilibreur de charge d'applications externe mondial — NEG sans serveur (serverless NEG) → service backend avec une politique Cloud Armor (règles OWASP préconfigurées sqli/xss/lfi/rce, limite de débit de 500 req/min/IP, Adaptive Protection) → mappage d'URL → proxy HTTPS → IP statique mondiale — avec `application_domains` en option (un certificat `<ip-dashed>.nip.io` sans configuration est généré lorsqu'il est vide) ; des certificats gérés par Google sont émis par domaine lorsque vous en fournissez un, et `enable_cdn` (par défaut `false`) active Cloud CDN sur le service backend. Dans `App_GKE`, `enable_custom_domain` utilise l'API Gateway (Gateway API) (GatewayClass `gke-l7-global-external-managed`) avec Certificate Manager, `reserve_static_ip` (par défaut `true`) détient une adresse mondiale, et `enable_cloud_armor` active la même Gateway, en recourant par défaut à un certificat HTTPS `<ip>.nip.io` généré lorsqu'aucun domaine personnalisé n'est défini.

**Essayez par vous-même**
1. Parcourez le réseau à partir de la CLI :
   ```bash
   gcloud compute networks list --filter="name~vpc-network"
   gcloud compute networks subnets list --network=<vpc-name>
   gcloud compute routers list
   gcloud compute routers nats list --router=<router-name> --region=us-central1
   gcloud compute firewall-rules list --filter="network~<vpc-name>" \
     --format="table(name, sourceRanges.list(), allowed[].map().firewall_rule().list(), targetTags.list())"
   ```
2. Visualisez Private Services Access : **VPC network > VPC network peering** affiche `servicenetworking-googleapis-com` ; `gcloud compute addresses list --global --filter="purpose=VPC_PEERING"` affiche le /16 réservé.
3. Activez `enable_cloud_armor = true` avec `application_domains = ["app.example.com"]` (un domaine que vous contrôlez), redéployez, puis inspectez l'équilibreur de charge et la politique WAF :
   ```bash
   gcloud compute forwarding-rules list --global
   gcloud compute security-policies list
   gcloud compute security-policies describe <policy-name> --format="table(rules[].priority, rules[].action, rules[].description)"
   ```
4. Basculez `vpc_egress_setting` sur `ALL_TRAFFIC` et observez dans **Cloud Run > service > Networking** que tout le trafic sortant est désormais acheminé par le VPC (et donc sort via Cloud NAT).
5. Vous savez que cela a fonctionné lorsque la liste des pare-feu affiche les plages de sondes de santé et d'IAP ci-dessus, et que la politique de sécurité affiche les règles WAF de refus (deny 403) ainsi qu'une règle de blocage basée sur le débit.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : L'instance Cloud SQL n'a pas d'IP publique, et pourtant Cloud Run s'y connecte. Nommez les deux mécanismes impliqués.</summary>

A : Private Services Access donne à l'instance Cloud SQL une adresse IP privée dans une plage gérée par Google en peering, et Cloud Run atteint cette adresse RFC 1918 par le biais de la sortie VPC directe (`vpc_egress_setting = "PRIVATE_RANGES_ONLY"` achemine le trafic de la plage privée dans le VPC), le Cloud SQL Auth Proxy gérant l'authentification et le chiffrement.
</details>

<details>
<summary>Q2 : Une VM du sous-réseau doit télécharger des paquets de système d'exploitation mais ne doit jamais être accessible depuis Internet. Qu'est-ce qui permet cela, and que vérifieriez-vous si les téléchargements échouent ?</summary>

A : Cloud NAT — il donne aux instances sans IP externe un accès Internet sortant sans exposition entrante. Si les téléchargements échouent, vérifiez que la passerelle NAT couvre le sous-réseau/la région (`gcloud compute routers nats describe`) et qu'aucune règle de pare-feu de refus de sortie (egress-deny) ne surclasse l'autorisation par défaut.
</details>

<details>
<summary>Q3 : Pourquoi l'activation de Cloud Armor dans App_CloudRun détourne-t-elle également le trafic entrant (ingress) de "all" ?</summary>

A : Cloud Armor évalue le trafic au niveau de l'équilibreur de charge. Si le service Cloud Run acceptait toujours le trafic direct `run.app` (`ingress = all`), les attaquants pourraient contourner entièrement le WAF ; restreindre l'accès entrant à `internal-and-cloud-load-balancing` force chaque requête à emprunter le chemin protégé.
</details>

**Au-delà des modules** — Non implémentés : les politiques de pare-feu réseau Cloud NGFW et les balises sécurisées (les modules utilisent les règles de pare-feu VPC classiques avec des balises réseau), le VPC partagé (projets hôtes/de service), le peering VPC entre vos propres VPC, Cloud VPN / Interconnect, la sélection des niveaux de service réseau (Network Service Tiers), et les équilibreurs de charge internes. Pour l'examen : créer une politique de pare-feu réseau mondiale avec une règle ciblant une balise sécurisée (`gcloud compute network-firewall-policies create` / `rules create --target-secure-tags`) et l'associer à un VPC brouillon (scratch VPC), interconnecter en peering deux VPC brouillons et vérifier la non-transitivité, passer en revue HA VPN (SLA de 99,99 %, nécessite Cloud Router/BGP), et savoir que le niveau Premium (par défaut) achemine le trafic sur le réseau de Google tandis que le niveau Standard le confie à l'Internet public près de la région et ne prend en charge que les équilibreurs de charge externes régionaux.

**⚠️ Piège d'examen** — Priorité des règles de pare-feu : le nombre le plus bas l'emporte, les règles par défaut se trouvent à 65534, et une autorisation (« allow ») ne supplante pas un refus (« deny ») de plus haute priorité. Rappelez-vous également que les plages de sondes de santé (`130.211.0.0/22`, `35.191.0.0/16`) doivent être autorisées ou votre équilibreur de charge marquera tous les backends comme non sains — le module crée cette règle pour vous, c'est pourquoi « cela fonctionne tout seul ».

---

## 2.4 Planification et mise en œuvre des ressources à l'aide d'outils {#24-planning-and-implementing-resources-using-tooling}

> ⏱ ~45 min · 💰 aucun coût supplémentaire · ⚙️ Nécessite : n'importe quel profil déployé

**Pourquoi l'examen aborde ce sujet** — L'ACE s'attend à ce que vous compreniez ce que l'IaC vous apporte (état souhaité déclaratif, différences plan-avant-application (diffs), répétabilité, correction de la dérive), le flux de travail Terraform de base (`init → validate → plan → apply`), l'état distant (remote state), et les outils nommés par l'examen : Terraform, Fabric FAST (le framework de zone d'atterrissage Terraform de Google), Config Connector (les ressources GCP en tant qu'objets Kubernetes) et Helm (le gestionnaire de paquets Kubernetes). Le guide répertorie également la planification et la mise en œuvre assistées par IA — Gemini CLI, Google Antigravity, Gemini Cloud Assist et Application Design Center. Vous n'avez pas besoin d'écrire des modules à partir de zéro.

**Comment RAD l'implémente** — L'ensemble de la plateforme RAD *est* de l'IaC : votre portail de déploiement collecte les valeurs des variables et exécute OpenTofu à l'intérieur de Cloud Build (un pipeline de création pour le premier déploiement et un pipeline de mise à jour pour les modifications : `tofu init → plan → apply`). Chaque bouton de bascule du portail dans ce guide est une variable Terraform ; `deploy_application` (par défaut `true`) en est un bon exemple de contrôle déclaratif — définissez-la sur `false` et le apply suivant supprime la charge de travail tout en conservant l'infrastructure de support (VPC, base de données, buckets) intacte. Les modules démontrent également une *politique* au moment du plan : 23 préconditions dans `App_CloudRun` et 32 dans `App_GKE` rejettent les combinaisons invalides (par exemple, le CDN sans domaine personnalisé) avant qu'aucun appel d'API ne soit effectué.

**Essayez par vous-même**
1. Observez le déroulement du workflow IaC de bout en bout : déclenchez n'importe quel déploiement depuis le portail, puis `gcloud builds list --limit=5` et ouvrez le journal du dernier build pour observer l'exécution ordonnée des étapes `init → plan → apply`.
2. Dans la sortie de ce plan, repérez où votre champ de portail (par exemple `min_instance_count`) atterrit sur le service Cloud Run — reliez un bouton de bascule du portail à l'attribut d'API concret qu'il définit.
3. Observez la correction de la dérive (drift correction) : dans la console, modifiez manuellement la limite de mémoire de votre service Cloud Run (**Edit & deploy new revision**), puis déclenchez une mise à jour depuis le portail avec des variables inchangées et observez le plan annuler votre modification manuelle.
4. Relisez les étapes plan/apply du journal de build pour voir exactement quelles actions de création/mise à jour/absence d'action (no-op) le apply a effectuées.
5. Vous savez que cela a fonctionné lorsque la sortie du plan pour l'étape 3 indique que votre modification dans la console est annulée (une mise à jour sur place (in-place) ramenant à `512Mi` ou à votre valeur configurée).

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un coéquipier a « corrigé » la production en modifiant une règle de pare-feu dans la console. Le apply IaC planifié suivant a annulé cette correction. Que s'est-il passé et quel est le workflow correct ?</summary>

A : Terraform réconcilie les ressources réelles avec la configuration déclarée, de sorte que les modifications de console hors bande sont annulées en tant que dérives. Le workflow correct consiste à modifier la variable/configuration dans la source (ou le portail) et à appliquer les changements via le pipeline — les modifications de console sur des ressources gérées par l'IaC doivent être réservées aux urgences de type « briser la vitre en cas d'urgence » (break-glass) et immédiatement rétroportées.
</details>

<details>
<summary>Q2 : Pourquoi `tofu plan` a-t-il de l'importance à l'examen (et sur cette plateforme) avant `apply` ?</summary>

A : `plan` calcule la différence exacte de création/mise à jour/suppression (diff) par rapport à l'état sans rien modifier, vous permettant de repérer les modifications destructrices (par exemple, le remplacement d'une base de données) avant qu'elles ne se produisent. Le pipeline RAD exécute toujours `plan -out=plan.tfplan` et applique ce plan sauvegardé, garantissant que ce qui a été examiné est ce qui s'exécute.
</details>

**Au-delà des modules** — Le portail abstrait la gestion de l'état, exercez-vous donc séparément : configurez un backend GCS avec le versionage pour l'état distant (`terraform { backend "gcs" { bucket = "..." } }`), comprenez pourquoi l'état distant et le verrouillage (locking) sont importants pour les équipes, et parcourez Config Connector (les ressources GCP en tant que CRD Kubernetes), Fabric FAST (une zone d'atterrissage Terraform étagée : organisation, dossiers, réseau, sécurité) et Helm (`helm install` d'un chart dans un cluster GKE — les modules restituent à la place des manifests Kubernetes avec Terraform). Révisez également les équivalents en ligne de commande (CLI) purs que l'examen affectionne : `gcloud compute instances create`, `gcloud container clusters create-auto`, `gcloud run deploy` — les questions d'IaC reviennent souvent à « savez-vous ce que cela automatise ».

*Planification et mise en œuvre assistées par IA (📘)* — aucun de ces outils ne fait partie des modules, mais chacun peut y être appliqué : utilisez **Gemini Cloud Assist** dans la console pour expliquer ou dépanner les ressources créées par votre déploiement ; utilisez **Gemini CLI** (un agent de terminal open-source) ou **Google Antigravity** (un IDE axé sur les agents) pour lire et proposer des modifications à Terraform dans une copie brouillon d'un module ; et parcourez **Application Design Center** pour voir comment il compose des modèles d'application à partir de composants fournis par Google et les déploie. Sachez à quoi sert chacun d'eux, et que leur sortie passe toujours par la même discipline d'examen → plan → apply que l'IaC rédigée à la main.

**⚠️ Piège d'examen** — `terraform destroy` (ainsi que **Delete** dans le portail) supprime *tout ce qui se trouve dans l'état*, et pas seulement les ressources « inutilisées » — tandis que **Purge** dans le portail ne supprime rien dans le cloud et fait simplement oublier le déploiement à RAD. Inversement, les ressources créées en dehors de l'IaC lui sont invisibles — supprimer le déploiement Terraform ne nettoiera pas vos expériences faites dans la console.
