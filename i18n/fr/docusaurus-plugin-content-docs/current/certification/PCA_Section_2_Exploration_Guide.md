---
title: "PCA Section 2 Prep : Provisioning Infrastructure"
description: "Preparez-vous à la section 2 de l'examen PCA — gérer et provisionner une infrastructure de solution cloud — avec des labs de déploiement RAD pratiques sur Google Cloud."
---

<!-- translated-from: docs/certification/PCA_Section_2_Exploration_Guide.md @ ab01ef0f sha256:911b1454bbc5 -->

# Guide de préparation à la certification PCA : Section 2 — Gérer et provisionner une infrastructure de solution cloud (~17,5 % de l'examen) {#pca-certification-preparation-guide-section-2--managing-and-provisioning-a-cloud-solution-infrastructure-175-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pca_section2.png" alt="PCA Certification Preparation Guide: Section 2 — Managing and provisioning a cloud solution infrastructure (~17.5% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Architect](https://cloud.google.com/learn/certification/cloud-architect) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Cette section évalue votre capacité à réellement déployer une infrastructure — topologie réseau, configuration du stockage, provisionnement du calcul — ainsi que les deux sous-sections relatives à Gemini Enterprise Agent Platform du guide d'examen actuel. Les modules utilisés sont `Services_GCP` (réseau, bases de données, GKE) ainsi que les deux moteurs de déploiement. Déployez le profil **Lean baseline** depuis la [carte des labs](PCA_Certification_Guide.md), puis activez GKE (profil **GKE architecture**) avant la section 2.3. Les sous-sections 2.4 et 2.5 sont réservées à l'étude.

---

## 2.1 Configuration des topologies réseau {#21-configuring-network-topologies}

> ⏱ ~45 min · 💰 faible — Cloud NAT et une IP statique représentent des coûts mineurs · ⚙️ Nécessite : déploiement Services_GCP par défaut

**Pourquoi l'examen s'y intéresse** — Les questions de topologie s'articulent autour de la direction du trafic et de la confiance : comment les charges de travail privées accèdent-elles à l'internet (NAT, sortant uniquement), comment les services gérés obtiennent-ils une connectivité privée (accès aux services privés), et comment le trafic est-est est-il restreint (règles de pare-feu, balises). L'examen étend ensuite ces notions aux conceptions hybrides et multi-VPC, que vous devez étudier séparément.

**Comment RAD l'implémente** — Voici comment la plateforme l'implémente :

| Élément de topologie | Implémentation |
|---|---|
| VPC en mode personnalisé | un sous-réseau par région dans `availability_regions` (par défaut `["us-central1"]`), blocs CIDR issus de `subnet_cidr_range` (par défaut `["10.0.0.0/22"]`) |
| Internet sortant uniquement | un Cloud Router et un Cloud NAT par région, couvrant tous les sous-réseaux et plages IP |
| Accès privé aux services gérés | une adresse de peering VPC globale ainsi qu'une connexion réseau de services (utilisée par les IP privées de Cloud SQL et Memorystore) |
| Ingress pour les sondes de santé | pare-feu `fw-allow-lb-hc` autorisant `130.211.0.0/22` et `35.191.0.0/16` |
| SSH administrateur sans IP publiques | pare-feu `fw-allow-iap-ssh` autorisant `35.235.240.0/20` sur tcp:22 (plage de transfert IAP TCP) |
| Segmentation par balise | les balises `nfsserver`/`redisserver` ouvrent tcp 111/2049/6379 + udp 2049 uniquement vers les VM balisées ; `httpserver`/`webserver` ouvrent 80/443/8080/8443 |

Du côté de l'application, App_CloudRun utilise **Direct VPC egress** (une interface réseau sur le sous-réseau — pas de connecteur Serverless VPC Access), avec `vpc_egress_setting` (par défaut `PRIVATE_RANGES_ONLY`, ou `ALL_TRAFFIC` pour forcer l'ensemble du trafic via le VPC et le NAT). App_GKE peut ajouter des NetworkPolicies Kubernetes via `enable_network_segmentation` (par défaut `false`) — abordé dans la Section 3.

**Essayez par vous-même**

1. Dans la console (**Console > VPC network > VPC networks**), ouvrez le VPC de la plateforme et examinez les sous-réseaux ; puis allez dans **Console > Network services > Cloud NAT** pour consulter la passerelle NAT.
2. Listez les règles de pare-feu et associez chacune d'elles à une décision de confiance :

```bash
gcloud compute firewall-rules list \
  --filter="network=<vpc-network-name>" \
  --format="table(name,direction,sourceRanges.list(),allowed[].map().firewall_rule().list(),targetTags.list())"
```

3. Dans **Console > Cloud Run**, ouvrez l'onglet **Networking** de votre service et confirmez le paramètre de sortie VPC (VPC egress).
4. Vous saurez que cela fonctionne lorsque vous pourrez expliquer la plage source de chaque règle — sondes de santé de l'équilibreur de charge Google, plage IAP ou intra-VPC — et que l'instance Cloud SQL n'affiche qu'une IP privée.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Des VM situées dans un sous-réseau privé doivent télécharger des paquets de système d'exploitation mais ne doivent jamais accepter de connexions internet entrantes. Quel composant utiliser, et pourquoi éviter les IP externes ?</summary>

A : Cloud NAT — il assure la traduction d'adresse source (SNAT) pour le trafic sortant sans chemin d'entrée, et supprime la surface d'attaque liée aux IP externes par VM. Les IP externes fonctionneraient pour le trafic sortant, mais elles exposeraient chaque VM à des analyses entrantes et violeraient les exigences de sécurité.
</details>

<details>
<summary>Q2 : Pourquoi Cloud SQL a-t-il besoin d'une plage de peering d'"accès aux services privés" (private services access) au lieu de résider simplement dans votre sous-réseau ?</summary>

A : Les instances Cloud SQL s'exécutent dans un VPC producteur géré par Google, et non dans le vôtre. L'accès aux services privés alloue une plage IP de votre VPC et établit un peering avec le réseau du producteur, de sorte que l'instance obtient une adresse RFC-1918 accessible depuis vos sous-réseaux — ce qui permet à ce module de désactiver entièrement l'IP publique et de maintenir la base de données hors de l'internet public.
</details>

<details>
<summary>Q3 : Un auditeur demande comment les administrateurs se connectent en SSH à la VM NFS sans IP publique ni VPN. Quelle est la réponse dans cette topologie ?</summary>

A : Le transfert IAP TCP — la règle `fw-allow-iap-ssh` n'autorise le port tcp:22 qu'à partir de la plage IAP de Google `35.235.240.0/20`, et les administrateurs utilisent `gcloud compute ssh --tunnel-through-iap`. L'identité est vérifiée par IAP avant qu'aucun paquet n'atteigne la VM.
</details>

**Au-delà des modules** — Non implémentés : Shared VPC, peering VPC entre des VPC clients, Cloud VPN / Cloud Interconnect (hybride), Cross-Cloud Interconnect (multicloud), Network Connectivity Center, Cloud DNS, journaux de flux VPC (VPC flow logs), politiques de pare-feu hiérarchiques et protection contre les intrusions (Cloud NGFW Enterprise / Cloud IDS). Ces sujets font l'objet d'un examen approfondi — étudiez "Choisir un produit de connectivité réseau" (arbre de décision Dedicated vs Partner Interconnect vs HA VPN ; un SLA de 99,99 % requiert un VPN HA ou des liaisons Interconnect redondantes) et l'IAM des projets hôtes/services en Shared VPC. Dans un projet brouillon (scratch project), essayez `gcloud compute networks subnets update <subnet> --enable-flow-logs`.

**⚠️ Piège d'examen** — Private Google Access, private services access (accès aux services privés) et Private Service Connect sont trois choses différentes. Ce module utilise l'accès aux *services* privés (peering VPC vers des producteurs de services gérés). Ne choisissez pas des points de terminaison PSC lorsqu'un scénario décrit l'adresse IP privée de Cloud SQL via une plage de peering allouée.

---

## 2.2 Configuration des systèmes de stockage individuels {#22-configuring-individual-storage-systems}

> ⏱ ~60 min · 💰 faible à modéré — le stockage par bucket est bon marché ; Filestore ajoute un minimum d'environ 1 Tio si activé · ⚙️ Nécessite : App_CloudRun avec `create_cloud_storage = true` et une entrée `storage_buckets`

**Pourquoi l'examen s'y intéresse** — Les questions sur la configuration du stockage portent sur la durabilité et les mécanismes de coût : transitions de cycle de vie entre classes de stockage, versionnage d'objets ou sauvegardes, conservation (retention) pour la conformité, et paramètres de sauvegarde/PITR des bases de données. Vous devez être capable de configurer chacun de ces éléments et d'en anticiper l'impact financier.

**Comment RAD l'implémente**

*Stockage d'objets* — la liste `storage_buckets` (disponible sur App_CloudRun et App_GKE) provisionne des buckets GCS via la couche de stockage d'objets de la plateforme. Chaque entrée prend en charge `storage_class` (par défaut `"STANDARD"`), `versioning_enabled` (par défaut `false`), `lifecycle_rules` (âge, nombre de versions plus récentes, transitions de classe de stockage), CORS, `public_access_prevention` (par défaut `"enforced"`) et `uniform_bucket_level_access`. La plateforme configure également une politique de suppression différée (soft-delete) à zéro rétention afin que les destructions ne soient pas bloquées, vide les buckets lors de leur destruction et applique une règle de suppression de cycle de vie sur le bucket de sauvegarde pilotée par `backup_retention_days` (par défaut `7`).

*Protection de la base de données* — PostgreSQL bénéficie de 7 sauvegardes automatisées quotidiennes conservées (04:00 UTC) ainsi que du PITR avec une rétention des journaux de 7 jours ; les disques sont de type PD_SSD avec redimensionnement automatique. Les dumps au niveau de l'application sont gérés séparément : un job Cloud Scheduler (`backup_schedule`, par défaut `"0 2 * * *"`) déclenche un job d'exportation conteneurisé qui écrit les dumps dans le bucket de sauvegarde.

*Stockage de fichiers* — Filestore (`create_filestore_nfs`, `filestore_tier` par défaut `BASIC_HDD`, nom de partage `share`, no-root-squash) vs la VM NFS autogérée avec des instantanés (snapshots) pd-ssd quotidiens et une rétention de 7 jours.

**Essayez par vous-même**

1. Déployez l'application avec une entrée de bucket telle que `{ name_suffix = "media", versioning_enabled = true, lifecycle_rules = [...] }` incluant une transition vers `NEARLINE` après 30 jours.
2. Dans **Console > Cloud Storage > Buckets**, ouvrez l'onglet **Lifecycle** du bucket et vérifiez la règle ; consultez l'onglet **Protection** pour vérifier le versionnage et la prévention de l'accès public (public access prevention).
3. Vérifiez depuis la CLI :

```bash
gcloud storage buckets describe gs://<bucket-name> \
  --format="yaml(lifecycle,versioning,publicAccessPrevention)"
```

4. Dans **Console > Cloud Scheduler**, recherchez le planning de sauvegarde ; déclenchez-le manuellement (« Force run ») et observez le job d'exportation dans **Cloud Run > Jobs**, puis vérifiez que le fichier de dump a bien atterri dans le bucket de sauvegarde.
5. Vous saurez que cela fonctionne lorsque la règle de cycle de vie apparaît dans la sortie de la commande describe et qu'un nouvel objet de dump est présent après l'exécution forcée.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : La conformité exige de conserver les documents téléchargés pendant 90 jours dans un stockage rapide, puis dans un stockage économique pendant 7 ans, avant de les supprimer — le tout sans modifier l'application. Comment faire ?</summary>

A : La gestion du cycle de vie des objets (Object Lifecycle Management) sur le bucket : une transition SetStorageClass (par exemple vers COLDLINE/ARCHIVE) à 90 jours et une action de suppression (Delete) à environ 2 645 jours. Les règles de cycle de vie s'exécutent côté serveur, ce qui évite toute modification de l'application. Si les régulateurs exigent l' *immutabilité*, ajoutez une politique de conservation avec le verrouillage de bucket (Bucket Lock) — le cycle de vie seul n'empêche pas la suppression.
</details>

<details>
<summary>Q2 : L'équipe active le versionnage d'objets "par mesure de sécurité", mais la facture des buckets triple en un mois. Que s'est-il passé et comment y remédier ?</summary>

A : Chaque écrasement ou suppression conserve une version non courante (noncurrent) facturée aux tarifs de stockage complets. Ajoutez des règles de cycle de vie basées sur `num_newer_versions` (ou l'âge des versions non courantes) pour purger les anciennes versions — c'est exactement ce qu'exprime `lifecycle_rules` dans l'entrée `storage_buckets`. Le versionnage protège contre la suppression accidentelle ; ce n'est pas une sauvegarde gérée dotée d'une politique de rétention intégrée.
</details>

**⚠️ Piège d'examen** — Le job de dump SQL planifié et les sauvegardes automatisées de Cloud SQL relèvent de couches différentes : les sauvegardes automatisées et le PITR permettent de restaurer l'*instance* ; les dumps dans GCS sont portables, survivent à la suppression de l'instance et peuvent amorcer des migrations. Un scénario portant sur la "restauration après la suppression de l'instance" requiert l'exportation, et non le PITR.

---

## 2.3 Configuration des systèmes de calcul {#23-configuring-compute-systems}

> ⏱ ~75 min · 💰 modéré — les frais du cluster GKE et les ressources des nœuds/pods prédominent · ⚙️ Nécessite : le profil d'architecture GKE ; essayez `gke_cluster_mode = "STANDARD"` dans un projet brouillon si le budget le permet

**Why the exam cares** — Les questions sur le provisionnement évaluent la surface de configuration de chaque plateforme de calcul : Autopilot vs Standard GKE (qui gère les nœuds, mode de facturation), dimensionnement des machines et des ressources, profils de mise à l'échelle automatique (autoscaling) et paramètres d'exécution sans serveur (serverless). L'examen adore les questions du type « quel mode ou paramètre réduit la charge opérationnelle par rapport au contrôle offert ».

**Comment RAD l'implémente**

*GKE* : `create_google_kubernetes_engine` (par défaut `false`) provisionne 1 à 10 clusters (`gke_cluster_count`, par défaut `1`). `gke_cluster_mode` (par défaut `"AUTOPILOT"`) constitue le compromis principal : Autopilot est une facturation entièrement gérée par réplica de pod avec provisionnement automatique des nœuds ; `"STANDARD"` supprime le pool par défaut et crée un pool de nœuds explicite avec `gke_node_machine_type` (par défaut `e2-standard-4`), un autoscaling `gke_node_min_count` (par défaut `1`) jusqu'à `gke_node_max_count` (par défaut `5`), `gke_node_disk_type` (par défaut `pd-balanced`) et des nœuds protégés (Shielded nodes : secure boot + surveillance de l'intégrité). Les deux modes partagent : Dataplane V2, l'allocation d'adresses IP natives VPC, le canal de l'API Gateway standard, l'autoscaling vertical des pods (VPA), Prometheus géré, le canal de publication `REGULAR` (fixe), l'attribution des coûts et `gke_autoscaling_profile` (par défaut `BALANCED`, ou `OPTIMIZE_UTILIZATION` pour une réduction d'échelle agressive). Notez que ces clusters UTILISENT des adresses IP privées via `private_cluster_config { enable_private_nodes = true }` (les nœuds ne reçoivent pas d'IP externe — requis car les projets gérés par RAD refusent `compute.vmExternalIpAccess`) avec un `master_ipv4_cidr_block` dédié issu de `gke_master_base_cidr` ; seul `enable_private_endpoint` reste `false`, de sorte que le plan de contrôle reste accessible sur son point de terminaison public pour la CI/CD.

*Cloud Run* : `container_resources` (par défaut `cpu_limit = "1000m"`, `memory_limit = "512Mi"`), accélération du processeur au démarrage toujours active (startup CPU boost), `execution_environment` (par défaut `gen2`), `timeout_seconds` (par défaut `300`), affinité de session activée, et sondes de démarrage/vivacité via `startup_probe_config` / `health_check_config`.

*Provisionnement des charges de travail sur GKE* : la même forme `container_resources`, le sidecar Cloud SQL Auth Proxy injecté lorsque `enable_cloudsql_volume = true` (par défaut) et qu'une base de données existe, ainsi que des CronJobs via la liste `cron_jobs`.

**Essayez par vous-même**

1. Dans **Console > Kubernetes Engine > Clusters**, ouvrez le cluster — notez « Mode : Autopilot », le canal de publication et la liste des fonctionnalités activées.
2. Comparez via la CLI :

```bash
gcloud container clusters describe <cluster-name> \
  --location=us-central1 \
  --format="value(autopilot.enabled, releaseChannel.channel, autoscaling.autoscalingProfile)"
```

3. Modifiez `gke_autoscaling_profile` en `OPTIMIZE_UTILIZATION` dans le portail et réappliquez ; réexécutez la commande describe pour observer le changement de profil.
4. Sur Cloud Run, augmentez `container_resources.memory_limit` à `1Gi` et observez le déploiement d'une nouvelle révision dans **Console > Cloud Run > Revisions**.
5. Vous saurez que cela fonctionne lorsque la sortie de la commande describe reflète chaque modification apportée dans le portail sans que vous n'ayez touché à un nœud, une VM ou un fichier YAML.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Une équipe sans expérience en matière d'opérations Kubernetes a besoin de GKE pour son écosystème d'API, mais ne doit pas gérer les nœuds, les mises à niveau ou le tassement des conteneurs (bin-packing). Quel mode choisir, et pourquoi ?</summary>

A : Autopilot (`gke_cluster_mode = "AUTOPILOT"`, le mode par défaut ici). Google gère les nœuds, les réparations et les mises à niveau ; la facturation est basée sur les requêtes de ressources des pods, de sorte que le dimensionnement correct (right-sizing) des requêtes est la seule tâche de capacité restante. Le mode Standard est réservé aux charges de travail nécessitant des types de machines spécifiques, des GPU/SSD locaux ou un contrôle de la planification — la description des variables du module mentionne les charges de travail gRPC sensibles à la latence comme cas d'usage du mode Standard.
</details>

<details>
<summary>Q2 : Sur Autopilot, quel est l'équivalent du levier de coût consistant à "choisir un type de machine plus petit" en mode Standard ?</summary>

A : Les *requêtes* de ressources des pods (`container_resources`) — Autopilot facture ce que les pods demandent, et non les nœuds. Un excès de CPU/mémoire demandé constitue un gaspillage pur et simple ; le VPA (activé au niveau du cluster et exposé par charge de travail via `enable_vertical_pod_autoscaling` dans App_GKE) ajuste la taille des requêtes en fonction de l'utilisation observée. `gke_autoscaling_profile = "OPTIMIZE_UTILIZATION"` permet en outre d'accélérer la réduction de capacité (scale-down).
</details>

<details>
<summary>Q3 : Dans quel cas accepteriez-vous la charge opérationnelle supplémentaire du mode Standard sur cette plateforme ?</summary>

A : Lorsque les charges de travail nécessitent un contrôle explicite des nœuds : une série de machines spécifique (`gke_node_machine_type`), des types de disques particuliers, ou un comportement de planification qu'Autopilot restreint. Le module provisionne alors un pool de nœuds explicite unique avec un autoscaling de 1 à 5 nœuds et des protections Shielded VM — la charge opérationnelle est ainsi échangée contre le contrôle du matériel.
</details>

**Au-delà des modules** — Éléments non provisionnés ici : les modèles d'instances (instance templates) et groupes d'instances gérés (managed instance groups) de Compute Engine pour les niveaux applicatifs, le provisionnement Spot vs standard (le point relatif à la « volatilité du calcul » — les VM Spot et les pods Spot échangent la préemptibilité contre un prix réduit), Google Cloud VMware Engine et sa mise en réseau, ainsi que la gestion des correctifs à l'échelle d'un parc (VM Manager / gestion des correctifs du SE). La VM NFS est la seule charge de travail Compute Engine créée par les modules. Étudiez la documentation sur les VM Spot et créez une VM Spot avec `gcloud compute instances create ... --provisioning-model=SPOT` dans un projet brouillon.

**⚠️ Piège d'examen** — Autopilot ≠ « pas de planification de capacité ». Vous devez toujours définir les requêtes/limites, et les calculs de HPA/quotas s'appliquent — les valeurs de type `quota_memory_requests` d'App_GKE doivent utiliser des suffixes binaires (`"4Gi"`), car une valeur brute `"4"` est interprétée par Kubernetes comme 4 *octets*, ce qui bloque toute planification.

---

## 2.4 Utilisation de Gemini Enterprise Agent Platform pour des workflows ML de bout en bout {#24-leveraging-gemini-enterprise-agent-platform-for-end-to-end-ml-workflows}

> ⏱ ~étude uniquement · 💰 aucun coût de plateforme · ⚙️ Nécessite : aucun élément déployable

**Why the exam cares** — Le guide PCA actuel évalue l'architecture des workflows de machine learning sur Gemini Enterprise Agent Platform : l'utilisation d'Agent Platform Pipelines pour automatiser et orchestrer le cycle de vie du ML, la préparation des données pour l'intégration avec la plateforme, et l'utilisation d'AI Hypercomputer — en intégrant des GPU et des TPU pour l'entraînement et le serving de modèles, en choisissant parmi les différents modèles de consommation, et en exécutant des entraînements à grande échelle.

**Comment RAD l'implémente** — Non implémenté par les modules de socle. La proximité la plus proche est architecturale : un modèle entraîné servi sous forme de conteneur se déployerait sur ces modules comme n'importe quelle autre charge de travail (Cloud Run pour de l'inférence à faible ops et pics variables, GKE pour du serving à haut débit) — mais ni App_CloudRun ni App_GKE n'exposent de paramètres GPU ou TPU.

**Au-delà des modules** — Étudiez Agent Platform Pipelines (les définitions de pipelines orchestrant la préparation des données, l'entraînement, l'évaluation et le déploiement), la méthode d'intégration des données d'entraînement (BigQuery et Cloud Storage comme sources, la gestion des fonctionnalités pour maintenir la cohérence entre l'entraînement et le serving), ainsi qu'AI Hypercomputer : la sélection entre GPU et TPU, et les modèles de consommation tels que la demande (on-demand), Spot et les réservations pour l'entraînement à grande échelle. L'exemple du guide d'examen associe également AI Hypercomputer aux fonctions Cloud Run et à Agent Platform pour les charges de travail ML/IA. Les noms de produits dans ce domaine ayant changé récemment (les fonctionnalités de Vertex AI apparaissent désormais sous Gemini Enterprise Agent Platform), consultez la documentation produit actuelle plutôt que d'anciens supports d'étude.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un modèle donne de bons résultats hors ligne mais se dégrade en production ; l'enquête montre que les fonctionnalités (features) sont calculées différemment au moment du serving. Quel est le problème et quelle est la correction architecturale ?</summary>

A : L'écart entre l'entraînement et le serving (training-serving skew). Centralisez les définitions de fonctionnalités afin que les mêmes valeurs calculées alimentent à la fois l'entraînement (par lot) et la prédiction (en ligne) — via un feature store géré ou une étape de pipeline partagée —, au lieu de dupliquer la logique des fonctionnalités dans le chemin de serving.
</details>

<details>
<summary>Q2 : Une équipe de recherche a besoin de plusieurs semaines de capacité TPU pour un entraînement à grande échelle et ne doit subir aucune interruption. Quel modèle de consommation convient, et lequel ne convient pas ?</summary>

A : La capacité réservée (une réservation ou de la capacité engagée) — elle garantit les accélérateurs pour l'exécution. La capacité Spot est beaucoup moins chère mais peut être récupérée à tout moment, ce qui convient aux jobs tolérants aux pannes et dotés de points de contrôle (checkpoints), et non à une exécution ininterrompue.
</details>

---

## 2.5 Configuration de solutions préétablies ou d'API avec Agent Platform {#25-configuring-prebuilt-solutions-or-apis-with-agent-platform}

> ⏱ ~étude uniquement + lab de gestion des secrets de 20 min · 💰 aucun coût de plateforme · ⚙️ Nécessite : déploiement App_CloudRun par défaut

**Pourquoi l'examen s'y intéresse** — Vous devez savoir différencier les API Google AI (Search, Conversation, Vision, Image, Video et Audio) et choisir la bonne en fonction du cas d'usage plutôt que d'entraîner un modèle personnalisé, intégrer les fonctionnalités de Gemini Enterprise (agents IA et NotebookLM) dans les workflows métier, et intégrer des modèles de Model Garden dans une solution — *en toute sécurité*.

**Comment RAD l'implémente** — Les API d'IA elles-mêmes ne sont pas provisionnées, mais le modèle d'intégration sécurisée est entièrement démontré : `secret_environment_variables` injecte des identifiants dans Cloud Run via des références à Secret Manager (jamais de variables d'environnement en texte clair), et App_GKE matérialise les secrets par le biais de l'add-on CSI Secret Manager de GKE (`SecretProviderClass` + synchronisation des secrets). Une application appelant une API d'IA avec une clé la recevrait exactement de cette manière. L'alternative sans clé (keyless) apparaît dans le module d'application `DataAnalyst_CloudRun` : il appelle un modèle Gemini via Vertex AI en tant que compte de service de son service Cloud Run, auquel est octroyé le rôle `roles/aiplatform.user` via `additional_cloudrun_sa_roles` (une validation refuse une liste sans ce rôle), éliminant ainsi toute clé d'API à stocker ou à faire pivoter.

**Essayez par vous-même**

1. Ajoutez un secret factice à `secret_environment_variables` et redeployez.
2. Dans **Console > Cloud Run > (service) > Revisions > Containers**, confirmez que la variable apparaît sous forme de référence à un secret et non de valeur, puis :

```bash
gcloud run services describe <service-name> --region=us-central1 \
  --format="yaml(spec.template.containers[0].env)"
```

3. Vous saurez que cela fonctionne lorsque l'entrée d'environnement affiche `valueSource.secretKeyRef` plutôt qu'une valeur littérale.

**Lab optionnel** — [Gemini Enterprise](https://docs.radmodules.dev/docs/labs/Gemini_Enterprise) connecte une application à des sources de données, enregistre un agent et active des agents préconstruits. Il permet de s'exercer sur le point du programme « intégrer des fonctionnalités de Gemini Enterprise dans les flux de travail métiers ». Il nécessite votre propre projet, une connexion Google Workspace et un essai Gemini Enterprise.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un produit nécessite une fonction d'OCR sur des factures numérisées ainsi qu'un agent de support conversationnel. Quelles capacités préétablies utiliser, et quand basculer vers un entraînement personnalisé ?</summary>

A : Une capacité de vision (OCR / détection de texte dans les documents, ou Document AI pour les factures structurées) et une capacité de conversation (un agent conversationnel). Ne passez à un entraînement ou à un réglage (tuning) personnalisé que si la qualité du modèle préétabli sur les données de votre domaine s'avère insuffisante. L'approche « préétabli en premier » est la posture par défaut de l'examen.
</details>

<details>
<summary>Q2 : Une application appelle un modèle Gemini depuis Cloud Run. Pourquoi privilégier le rôle IAM du compte de service plutôt qu'une clé d'API stockée dans Secret Manager ?</summary>

A : Le compte de service reçoit automatiquement des identifiants à courte durée de vie, ce qui évite d'avoir un secret à longue durée de vie susceptible d'être divulgué, pivoté ou mal périmé — l'accès est accordé et révoqué via l'IAM (`roles/aiplatform.user`) et apparaît dans les journaux d'audit sous une identité nommée. Une clé d'API dans Secret Manager est sécurisée au repos, mais reste un identifiant de type porteur (bearer).
</details>

**Au-delà des modules** — Étudiez les catégories d'API Google AI mentionnées dans le guide (Search, Conversation, Vision, Image, Video, Audio) et l'objet de chacune, les agents IA et NotebookLM de Gemini Enterprise en tant qu'outils de workflow pour les utilisateurs métier, les options de déploiement de Model Garden (modèles Google, open source et partenaires ; API gérée vs point de terminaison auto-déployé), ainsi que les schémas de mise en correspondance / RAG (grounding). Essayez `gcloud ml vision detect-text <image-path>` dans un projet brouillon pour découvrir une API préétablie en deux minutes.
