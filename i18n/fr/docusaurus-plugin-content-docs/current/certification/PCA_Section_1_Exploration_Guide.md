---
title: "PCA Section 1 Prep: Designing Cloud Architecture"
description: "Préparez la section 1 de l'examen PCA — conception et planification d'une architecture de solution Cloud — à l'aide de labs de déploiement RAD pratiques sur Google Cloud."
---

<!-- translated-from: docs/certification/PCA_Section_1_Exploration_Guide.md @ ab01ef0f sha256:21a4257c5ada -->

# Guide de préparation à la certification PCA : Section 1 — Conception et planification d'une architecture de solution Cloud (~25 % de l'examen) {#pca-certification-preparation-guide-section-1--designing-and-planning-a-cloud-solution-architecture-25-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pca_section1.png" alt="PCA Certification Preparation Guide: Section 1 — Designing and planning a cloud solution architecture (~25% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Architect](https://cloud.google.com/learn/certification/cloud-architect) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Il s'agit de la section du PCA qui a la plus forte pondération, et elle porte sur les *choix* : quelle plateforme de calcul, quel palier de disponibilité, quel type de stockage — et pourquoi. Les quatre modules socles y sont sollicités. Déployez d'abord le profil **Lean baseline** depuis la [carte des labs](PCA_Certification_Guide.md), puis appliquez les profils **Resilient data tier** et **GKE architecture** au fur et à mesure que vous atteignez les points 1.2 et 1.3, afin de pouvoir comparer l'architecture économique et l'architecture résiliente au sein du même projet.

---

## 1.1 Conception d'une infrastructure de solution Cloud répondant aux exigences métier {#11-designing-a-cloud-solution-infrastructure-that-meets-business-requirements}

> ⏱ ~60 min · 💰 faible — profil de base uniquement · ⚙️ Nécessite : le profil Lean baseline

**Pourquoi l'examen s'y intéresse** — Les scénarios du PCA débutent par des contraintes métier, et non techniques : « minimiser les coûts », « l'équipe de sécurité exige un accès Zero Trust », « la direction a besoin d'une visibilité sur les dépenses ». Vous êtes évalué sur votre capacité à traduire ces exigences en décisions de plateforme (mise à l'échelle à zéro ou capacité préchauffée, accès fondé sur l'identité ou sur le réseau, budgets et alertes en guise de garde-fous financiers) et à identifier quelle exigence dicte tel ou tel paramètre.

**Comment RAD l'implémente**

| Exigence métier | Variable (valeur par défaut) | Module |
|---|---|---|
| Minimiser les coûts d'inactivité | `min_instance_count` (par défaut `0`) — Cloud Run passe à l'échelle à zéro | App_CloudRun |
| Plafonner les dépenses maximales de calcul | `max_instance_count` (par défaut `1`) | App_CloudRun |
| Compromis de facturation du processeur (CPU) | `cpu_always_allocated` (par défaut `false` — facturation par requête) — définissez `true` pour maintenir le CPU alloué entre les requêtes pour des tâches de fond en cours de traitement | App_CloudRun |
| Garde-fous financiers | `create_billing_budget` (par défaut `false`), `budget_amount` (par défaut `100`), `budget_alert_thresholds` (par défaut `[0.5, 0.9, 1.0]`) | Services_GCP |
| Accès Zero Trust pour les applications internes | `enable_iap` (par défaut `false`) + `iap_authorized_users` / `iap_authorized_groups` | App_CloudRun |
| Visibilité pour les parties prenantes | `support_users` — devient les canaux de notification par e-mail Cloud Monitoring | App_CloudRun / App_GKE |

Les choix de plateforme ayant un impact sur les coûts se trouvent également dans Services_GCP : la base de données des profils est une unique instance régionale (zonal) `db-g1-small` PostgreSQL 17 (`create_postgres = true`, `postgres_tier`), et le système de fichiers partagé par défaut est une unique VM `e2-small` (`create_network_filesystem`, valeur par défaut `true`) plutôt qu'un service Filestore géré — un choix délibéré privilégiant le coût au détriment de la résilience, que vous inverserez dans la section 1.2.

**Essayez par vous-même**

1. Déployez le profil Lean baseline. Dans **Console > Cloud Run**, ouvrez votre service et confirmez que l'option « Min instances: 0 » est définie dans les détails du service.
2. Observez le nombre d'instances retomber à zéro après une période d'inactivité dans l'onglet **Metrics** du service, puis envoyez une requête et observez le démarrage à froid (cold start).
3. Vérifiez les limites de mise à l'échelle depuis la CLI :

```bash
gcloud run services describe <service-name> \
  --region=us-central1 \
  --format="yaml(spec.template.scaling)"
```

4. Définissez `create_billing_budget = true` sur le déploiement Services_GCP et inspectez **Console > Billing > Budgets & alerts**.
5. Vous savez que cela a fonctionné lorsque l'onglet Metrics indique que le nombre d'instances atteint zéro et qu'un budget doté de seuils à 50 % / 90 % / 100 % existe.

**Vérifiez vos acquis**
<details>
<summary>Q1 : Une startup exécute un outil d'administration interne utilisé quelques heures par jour et souhaite la facture la plus basse possible sans l'exposer à Internet. Quels sont les deux paramètres de cette plateforme qui répondent à ces deux exigences ?</summary>

A : `min_instance_count = 0` (la mise à l'échelle à zéro élimine les coûts de calcul liés à l'inactivité) et `enable_iap = true` associé à une liste d'utilisateurs autorisés (accès Zero Trust fondé sur l'identité plutôt qu'un VPN ou une liste d'adresses IP autorisées). IAP authentifie chaque requête au niveau de la périphérie (edge) de Google avant qu'elle n'atteigne le service, éliminant ainsi le besoin d'une infrastructure réseau permanente.
</details>

<details>
<summary>Q2 : Le service financier souhaite être averti avant, et non après, l'épuisement du budget Cloud mensuel. Que configurez-vous ?</summary>

A : Un budget de facturation doté de plusieurs seuils d'alerte — ici, `budget_alert_thresholds = [0.5, 0.9, 1.0]` envoie une notification à 50 % et 90 % de `budget_amount`, avant d'atteindre la barre des 100 %. Les budgets envoient des alertes mais ne bloquent pas les dépenses ; associez-les à des plafonds `max_instance_count` si des limites strictes s'avèrent nécessaires.
</details>

**Au-delà des modules** — L'examen évalue également des compétences d'analyse métier que les modules ne peuvent pas illustrer : séparer les exigences fonctionnelles des exigences non fonctionnelles, définir des KPI et des mesures de réussite (ROI, métriques), structurer l'approche CapEx/OpEx, calculer le coût total de possession (TCO), planifier la continuité d'activité, identifier les modèles d'intégration avec des systèmes externes, et déterminer le cycle de vie d'une charge de travail (créer, acheter, modifier ou décommissionner). Étudiez le simulateur de coût Google Cloud (pricing calculator), la documentation sur les « rapports de facturation Cloud » (Cloud Billing reports) et le pilier d'optimisation des coûts du Framework d'architecture (Well-Architected Framework). Testez `gcloud billing accounts list` et explorez la section **Billing > Reports** regroupée par SKU (référence article) dans un projet de test (scratch project).

**⚠️ Piège d'examen** — Les budgets ne *stoppent* jamais les dépenses ; ils se contentent d'envoyer des notifications. Si un scénario exige une *limitation effective* des dépenses, la solution implique des quotas, des plafonds d'instances ou une automatisation programmatique en réponse aux budgets — et non le budget seul.

---

## 1.2 Conception d'une infrastructure de solution Cloud répondant aux exigences techniques {#12-designing-a-cloud-solution-infrastructure-that-meets-technical-requirements}

> ⏱ ~90 min · 💰 élevé — Cloud SQL en mode RÉGIONAL (REGIONAL) double grossièrement le coût de l'instance ; Redis en haute disponibilité (HA) et un réplica en lecture augmentent encore la facture · ⚙️ Nécessite : le profil Resilient data tier (+ le profil GKE architecture pour les étapes HPA/PDB)

**Pourquoi l'examen s'y intéresse** — Les exigences de haute disponibilité, de scalabilité et de fiabilité (« 99,95 % de disponibilité », « tolérer la panne d'une zone », « absorber un trafic multiplié par 10 lors du Black Friday ») correspondent chacune à un mécanisme précis associé à un coût spécifique. L'examen s'attend à ce que vous sachiez qu'un passage de Cloud SQL zonal à régional apporte un basculement de zone automatique, que les réplicas en lecture augmentent le débit en lecture mais *pas* la haute disponibilité, et que Redis au niveau BASIC ne propose aucune réplication.

**Comment RAD l'implémente**

| Exigence | Mécanisme | Variable (valeur par défaut) |
|---|---|---|
| La base de données tolère la panne d'une zone | Cloud SQL RÉGIONAL (REGIONAL) = instance de secours synchrone dans une seconde zone, basculement (failover) automatique | `postgres_database_availability_type` (par défaut `ZONAL`) |
| Passage à l'échelle en lecture | Réplicas en lecture — toujours ZONAUX dans ce module | `create_postgres_read_replica` (par défaut `false`), `postgres_read_replica_count` (par défaut `1`) |
| Restauration à un instant dans le passé (PITR) | PITR avec conservation des journaux de transactions (transaction logs) pendant 7 jours, et conservation de 7 sauvegardes quotidiennes à partir de 04:00 UTC | toujours activé pour PostgreSQL |
| Le cache tolère la panne d'une instance | Memorystore `STANDARD_HA` = réplica + basculement automatique | `redis_tier` (par défaut `BASIC`) |
| Le cache survit à un redémarrage | Instantanés (snapshots) RDB ou AOF | `redis_persistence_mode` (par défaut `DISABLED`) |
| L'application s'adapte au trafic (GKE) | HPA ciblant 70 % d'utilisation du processeur / 80 % de la mémoire — créé uniquement lorsque `max_instance_count` > 1 et `enable_vertical_pod_autoscaling = false` | `min_instance_count` (par défaut `1`), `max_instance_count` (par défaut `3`) dans App_GKE |
| Protection contre les perturbations volontaires | PodDisruptionBudget, ignoré lorsque `max_instance_count = 1` | `enable_pod_disruption_budget` (par défaut `true`), `pdb_min_available` (par défaut `"1"`) |

Un garde-fou digne d'intérêt : la couche Redis de la plateforme comporte deux conditions préalables évaluées au moment du plan (plan-time) — l'une **bloque `redis_tier = "BASIC"` lorsque `resource_labels.environment = "production"`**, et la seconde **bloque `redis_persistence_mode = "DISABLED"` sur une instance de production `STANDARD_HA`**, si bien que les caches de production doivent activer `RDB` ou `AOF`. C'est la leçon de l'examen selon laquelle « le niveau BASIC n'est pas de qualité production » — et « l'état en cache doit survivre au basculement » — matérialisée sous forme de règles de validation.

**Essayez par vous-même**

1. Appliquez le profil Resilient data tier. Dans **Console > SQL**, ouvrez l'instance : la vue d'ensemble indique la haute disponibilité (régional) ainsi qu'une option de basculement.
2. Confirmez depuis la CLI et identifiez la zone de l'instance de secours (standby) :

```bash
gcloud sql instances describe <instance-name> \
  --format="value(settings.availabilityType, gceZone, secondaryGceZone)"
```

3. Dans **Console > Memorystore > Redis**, vérifiez que le niveau (tier) de l'instance indique Standard.
4. Sur le profil GKE, inspectez l'autoscaler :

```bash
kubectl get hpa -n <namespace> -o wide
```

5. Vous savez que cela a fonctionné lorsque `availabilityType` renvoie `REGIONAL` avec un champ `secondaryGceZone` renseigné, et que `kubectl get hpa` affiche des cibles d'utilisation de 70 % (CPU) et 80 % (mémoire).

**Vérifiez vos acquis**
<details>
<summary>Q1 : La base de données d'un site e-commerce doit tolérer la panne d'une zone sans intervention manuelle, et les requêtes lourdes de l'équipe de reporting ralentissent le processus de paiement. Quelles sont les deux modifications à apporter ?</summary>

A : Définissez la disponibilité de l'instance sur RÉGIONAL (REGIONAL) (l'instance de secours synchrone et le basculement automatique gèrent la panne de zone) et ajoutez un réplica en lecture, en redirigeant la charge de travail de reporting vers celui-ci (pour décharger les lectures). L'un ne remplace pas l'autre : la réplication vers un réplica en lecture est asynchrone et ne comporte pas de basculement automatique, tandis qu'une instance de secours RÉGIONALE ne traite aucun trafic de lecture.
</details>

<details>
<summary>Q2 : Un cache de sessions sur Memorystore de niveau BASIC perd toutes ses données lors d'une opération de maintenance, ce qui interrompt les connexions des utilisateurs. Quelle est la solution la plus économique qui résiste à la fois à la maintenance et à la panne d'une instance ?</summary>

A : Passez à `STANDARD_HA`, ce qui ajoute un réplica et un basculement automatique — exactement ce que le garde-fou de production du module impose. La persistance (`RDB`/`AOF`) offre en outre une protection contre les redémarrages complets. Le niveau BASIC ne dispose d'aucun réplica, de sorte que le moindre incident provoque un cache à froid.
</details>

<details>
<summary>Q3 : Pourquoi le module n'initialise-t-il pas de PodDisruptionBudget lorsque `max_instance_count = 1` ?</summary>

A : Un PDB doté de `minAvailable: 1` sur une charge de travail à réplica unique rendrait ce pod unique impossible à évincer (evictable), bloquant indéfiniment le vidage des nœuds (node drains) et les mises à niveau de GKE. Les PDB n'ont de sens que lorsque des réplicas de secours peuvent continuer à assurer le service pendant une perturbation volontaire — une règle de validation dans App_GKE exige par ailleurs que `pdb_min_available` soit inférieur à `max_instance_count` (les pourcentages étant exemptés).
</details>

**Au-delà des modules** — Deux objectifs de la section 1.2 ne possèdent pas d'équivalent direct dans les modules. (1) **Le Framework d'architecture Google Cloud (Google Cloud Well-Architected Framework)** — le guide actuel en fait une exigence clé ; étudiez les six piliers (excellence opérationnelle, sécurité, fiabilité, optimisation des performances, optimisation des coûts, durabilité) et soyez capable d'associer la contrainte d'un scénario au pilier correspondant. (2) **Gemini Cloud Assist** — l'assistant IA de Google pour concevoir, exploiter, dépanner et optimiser les charges de travail Google Cloud ; sachez à quoi il sert pour l'identifier comme option de réponse, et testez-le depuis le panneau Gemini dans la console d'un projet de test.

**⚠️ Piège d'examen** — Les sauvegardes $\neq$ PITR $\neq$ Haute disponibilité (HA). Les sauvegardes permettent de restaurer l'état à un moment précis (snapshot), le PITR réapplique les journaux de transactions à n'importe quel moment de la période de conservation, et la Haute Disponibilité RÉGIONALE prévient la panne dès l'origine. Un scénario demandant de « restaurer la base de données à 14h30 hier » requiert le PITR ; « zéro interruption lors d'une panne de zone » requiert le mode RÉGIONAL ; aucun des deux ne résout le problème de l'autre.

---

## 1.3 Conception des ressources réseau, de stockage et de calcul {#13-designing-network-storage-and-compute-resources}

> ⏱ ~90 min · 💰 modéré — Le minimum de 1 024 Go de Filestore et le cluster GKE constituent les principaux moteurs de coûts · ⚙️ Nécessite : le profil GKE architecture, et éventuellement `create_filestore_nfs = true`

**Pourquoi l'examen s'y intéresse** — C'est la sous-section consacrée au choix des produits : disposition du VPC et modes d'accès privé, stockage de fichiers vs objets vs blocs vs relationnel, et arbitrage entre calcul sans serveur (serverless) et Kubernetes. L'examen valorise la maîtrise des *critères de décision* — les sémantiques POSIX exigent du stockage de fichiers, un état persistant par pod exige un StatefulSet, et la simplicité opérationnelle penche en faveur de Cloud Run.

**Comment RAD l'implémente**

*Réseau* : un VPC en mode personnalisé (les sous-réseaux ne sont pas créés automatiquement) avec un sous-réseau par entrée dans `availability_regions` (par défaut `["us-central1"]`) dimensionné par `subnet_cidr_range` (par défaut `["10.0.0.0/22"]`) ; un Cloud Router et un Cloud NAT par région (couvrant tous les sous-réseaux et plages IP) afin que les charges de travail privées disposent d'un accès Internet sortant uniquement ; et un accès aux services privés (une plage d'adresses de peering VPC globale plus une connexion de mise en réseau de services) acheminant le trafic Cloud SQL et Memorystore de manière privée — l'instance PostgreSQL n'a pas d'adresse IP publique et utilise exclusivement des connexions SSL chiffrées. Les clusters GKE sont natifs VPC (alias-IP), avec des plages secondaires de pods/services dérivées par cluster de `gke_pod_base_cidr` (par défaut `10.64.0.0/10`) et `gke_service_base_cidr` (par défaut `10.8.0.0/16`).

*Stockage* — l'ensemble des modules forme une matrice de sélection de stockage :

| Besoins | Service | Variable (valeur par défaut) |
|---|---|---|
| Relationnel, transactionnel | Cloud SQL PostgreSQL/MySQL, AlloyDB | `create_postgres` (par défaut `false`), `create_mysql` (`false`), `enable_alloydb` (`false`) |
| Document / NoSQL | Firestore (mode Native, édition Enterprise) | `create_firestore` (par défaut `false`) |
| Système de fichiers POSIX partagé, géré | Filestore (`BASIC_HDD`/`BASIC_SSD`/`ENTERPRISE`) | `create_filestore_nfs` (par défaut `false`), `filestore_capacity_gb` (par défaut `1024`) |
| Système de fichiers POSIX partagé, économique | NFS autogéré sur un groupe d'instances géré (MIG) `e2-small` doté d'un disque de données pd-ssd persistant, auto-réparation (auto-healing), instantanés quotidiens | `create_network_filesystem` (par défaut `true`), `network_filesystem_capacity` (par défaut `10` Go) |
| Stockage d'objets | Buckets GCS avec versionnement, règles de cycle de vie, CMEK | Liste `storage_buckets` dans App_CloudRun / App_GKE |
| Cache en mémoire | Memorystore Redis | `create_redis` (par défaut `false`) |
| Stockage par blocs par pod | PVC StatefulSet (GKE uniquement) | `stateful_pvc_enabled`, `stateful_pvc_size` |

Le duo Filestore vs VM NFS illustre l'arbitrage classique entre service géré et autogéré : Filestore coûte plus cher (minimum de 1 Tio sur les niveaux BASIC) mais supprime la gestion des correctifs, la réparation et la gestion des instantanés ; la VM est économique mais constitue une unique instance zonale dont la résilience repose uniquement sur l'auto-réparation du MIG et les instantanés de disque quotidiens. La couche de découverte NFS de la plateforme privilégie Filestore lorsque les deux options coexistent.

*Calcul* — la même configuration App_Common s'applique à l'un ou l'autre moteur. Cloud Run : piloté par les requêtes, `execution_environment` par défaut `gen2` (requis — et validé — pour les montages NFS et GCS Fuse), `timeout_seconds` par défaut `300`, pas de volumes persistants par instance. GKE : `workload_type` (par défaut `null`) se résout automatiquement — `stateful_pvc_enabled = true` sélectionne un StatefulSet, sinon un Deployment ; définir `workload_type = "Deployment"` *en même temps* que `stateful_pvc_enabled = true` échoue au moment du plan, car les Deployments ne prennent pas en charge les modèles de revendication de volume par réplica (volume claim templates).

**Essayez par vous-même**

1. Dans **Console > VPC network > VPC networks**, ouvrez le VPC de la plateforme ; notez le mode de sous-réseau personnalisé ainsi que les deux plages secondaires du sous-réseau GKE.
2. Affichez la liste des allocations d'accès aux services privés :

```bash
gcloud compute addresses list --global --filter="purpose=VPC_PEERING"
gcloud services vpc-peerings list --network=<vpc-network-name>
```

3. Déployez App_GKE avec `stateful_pvc_enabled = true`, `stateful_pvc_size = "10Gi"` et un paramètre `stateful_pvc_mount_path` ; laissez `workload_type` non défini. Puis :

```bash
kubectl get statefulset,pvc -n <namespace>
```

4. Définissez à présent `workload_type = "Deployment"` tout en conservant `stateful_pvc_enabled = true`, puis exécutez un plan — lisez l'erreur de validation, puis annulez la modification.
5. Vous savez que cela a fonctionné lorsqu'un StatefulSet doté d'un PVC lié (bound) existe et que la mauvaise configuration délibérée a été rejetée au moment du plan, et non à l'exécution (runtime).

**Vérifiez vos acquis**
<details>
<summary>Q1 : Un CMS historique requiert un système de fichiers partagé inscriptible sur six réplicas, avec un SLA strict et sans personnel opérationnel pour superviser un serveur de fichiers. Quelle option choisir ici, et pourquoi écarter l'option par défaut ?</summary>

A : Filestore (`create_filestore_nfs = true`) — un service géré qui ne nécessite ni correction ni réparation de VM. La VM NFS autogérée par défaut est beaucoup moins coûteuse mais constitue une unique instance zonale `e2-small` dont la récupération dépend de l'auto-réparation du MIG et d'instantanés quotidiens ; la contrainte « pas de personnel ops + SLA strict » l'exclut.
</details>

<details>
<summary>Q2 : Pourquoi l'environnement gen2 de Cloud Run est-il important pour la prise en charge de NFS sur cette plateforme ?</summary>

A : Les montages de volumes NFS et GCS Fuse nécessitent l'environnement d'exécution gen2 de Cloud Run (compatibilité complète avec le noyau Linux) ; gen1 ne les prend pas en charge. Le module intègre cette règle sous forme de validation au moment du plan : `enable_nfs = true` associé à `execution_environment = "gen1"` est rejeté avant tout déploiement.
</details>

<details>
<summary>Q3 : Une équipe doit exécuter un conteneur disposant d'un volume persistant par réplica et d'identités réseau stables. Faut-il choisir Cloud Run ou GKE, et quel type de charge de travail ?</summary>

A : GKE avec un StatefulSet — les PVC par réplica (`volumeClaimTemplates`) et les identités de pods stables sont des fonctionnalités propres aux StatefulSets. Les instances Cloud Run sont éphémères et sans état partagé (share-nothing) ; ses options de volumes (socket Cloud SQL, NFS, GCS Fuse) sont partagées et ne constituent pas un stockage par blocs propre à chaque instance.
</details>

**Au-delà des modules** — Éléments non implémentés ici : projets hôtes et de service VPC partagés (Shared VPC), VPC Network Peering entre VPC, Private Service Connect, Cloud DNS, équplicateurs de charge internes (internal load balancers), Spanner, Bigtable et BigQuery. Pour l'examen, sachez positionner chacun d'eux : Spanner pour une mise à l'échelle relationnelle globalement cohérente, Bigtable pour les séries temporelles larges à haut débit (wide-column), BigQuery pour l'analytique. Lisez « Choisir une option de stockage » (Choose a storage option) et « Comparer les services de base de données Google Cloud » (Compare Google Cloud database services) dans la documentation officielle.

Les points relatifs au calcul vont également au-delà des modules : Cloud Run functions (code mono-tâche piloté par des événements — aucun module ne les déploie), et les options de Compute Engine telles que les instances Spot (réduction tarifaire importante, préemptibles à tout moment — adaptées aux traitements par lots tolérants aux pannes) et les types de machines personnalisés (ratios vCPU/mémoire exacts). Les modules ne sélectionnent que parmi des types de machines prédéfinis (`gke_node_machine_type` pour les nœuds GKE Standard).

Le point **Google Cloud AI and machine learning solutions** (modèles et LLM Gemini, Agent Builder, Model Garden, AI Hypercomputer) n'est pas couvert par les modules socles. L'élément le plus proche sur la plateforme est le module d'application `DataAnalyst_CloudRun`, qui appelle un modèle Gemini via Vertex AI (`agent_model`, par défaut `gemini-2.5-flash` ; `vertex_region`) en utilisant l'attribution `roles/aiplatform.user` du compte de service de son service Cloud Run plutôt qu'une clé API — un exemple de *consommation* d'un modèle géré, et non de conception d'une plateforme de ML. Le lab optionnel [Gemini Enterprise](https://docs.radmodules.dev/docs/labs/Gemini_Enterprise) ajoute une application de recherche d'entreprise, un magasin de données et un agent sur Agent Runtime. Étudiez quand appeler un modèle Gemini directement, quand créer un agent avec Agent Builder, quand déployer un modèle ouvert ou tiers depuis Model Garden, et quand une charge de travail d'entraînement/service nécessite AI Hypercomputer (GPU/TPU).

**⚠️ Piège d'examen** — « NoSQL » n'a pas de réponse unique. Firestore (le seul moteur NoSQL déployable ici) convient aux données de type document nécessitant une synchronisation mobile/web ; Bigtable convient aux séries temporelles à l'échelle du pétaoctet ; Memorystore est un cache et non un système d'enregistrement (system of record) — en particulier avec la persistance `DISABLED`, qui est la valeur par défaut.

---

## 1.4 Création d'un plan de migration {#14-creating-a-migration-plan}

> ⏱ ~30 min de lecture + un court lab sur les jobs d'importation · 💰 aucun coût supplémentaire · ⚙️ Nécessite : le déploiement par défaut

**Pourquoi l'examen s'y intéresse** — Les scénarios de migration évaluent la capacité à séquencer les étapes (évaluer → planifier → migrer → optimiser), à choisir la stratégie appropriée par charge de travail (réhébergement, replatformage, refactorisation) et à maîtriser les mécanismes de transfert de données : en ligne vs hors ligne, fenêtres d'interruption (downtime), ordre de dépendance.

**Comment RAD l'implémente** — Les modules socles délèguent le déploiement d'une infrastructure de départ (greenfield) ; ils ne contiennent aucun outil de migration. Deux labs optionnels comblent en partie cette lacune (voir ci-dessous). Au sein des modules socles, la capacité la plus proche est le parcours d'importation de données dans App_CloudRun/App_GKE : `enable_backup_import` (par défaut `false`) avec `backup_source` (`gcs` ou `gdrive`), `backup_file` et `backup_format` exécute un job conteneurisé qui restaure un dump de base de données existant dans la nouvelle instance Cloud SQL — un exercice miniature de type « migrer les données, puis basculer ». Notez la contrainte réelle au moment du plan : `backup_format = "auto"` est rejeté lorsque `backup_source = "gdrive"`.

**Essayez par vous-même**

1. Exportez un petit dump PostgreSQL depuis un système existant et envoyez-le dans un bucket GCS.
2. Redéployez avec `enable_backup_import = true`, `backup_source = "gcs"` et le chemin `backup_file` ; observez le job d'importation dans **Console > Cloud Run > Jobs**.
3. Vérifiez l'activité sur l'instance cible :

```bash
gcloud sql operations list --instance=<instance-name> --limit=5
```

4. Vous savez que cela a fonctionné lorsque l'exécution du job d'importation réussit et que vos tables existent dans la base de données de l'application.

**Labs optionnels** — [Migration Center](https://docs.radmodules.dev/docs/labs/Migration_Center) couvre les aspects *évaluer* (assess) et *planifier* (plan) : il découvre des serveurs d'exemple, les regroupe et établit un rapport de coût. [Migrate to Containers on GKE](https://docs.radmodules.dev/docs/labs/Container_Migration) couvre l'aspect *migrer* par la modification de plateforme (replatforming) : il transforme une machine virtuelle Linux en image de conteneur et l'exécute sur GKE. Réalisez-les dans cet ordre et notez quelles charges de travail vous réhébergeriez, réarchitectureriez ou changeriez de plateforme. Les deux nécessitent votre propre projet.

**Vérifiez vos acquis**
<details>
<summary>Q1 : Une entreprise doit déplacer une archive sur site (on-premises) de 400 To vers GCS via une liaison à 100 Mbit/s en l'espace d'un mois. Quelle approche de transfert faut-il retenir ?</summary>

A : Transfer Appliance (matériel hors ligne). À 100 Mbit/s, le transfert de 400 To prendrait environ un an en ligne — ce qui dépasse largement la fenêtre impartie. Storage Transfer Service ou `gcloud storage` ne conviennent aux transferts en ligne que lorsque le produit de la bande passante par le temps couvre le volume.
</details>

<details>
<summary>Q2 : Dans le cadre d'une migration par phases, quelles charges de travail faut-il déplacer en premier ?</summary>

A : Réhébergez d'abord (lift-and-shift) les charges de travail sans état (stateless) et faiblement interdépendantes pour obtenir des résultats rapides ; refactorisez de manière stratégique les applications à forte valeur où les gains natifs Cloud justifient l'effort ; différez les systèmes historiques (legacy) fortement couplés jusqu'à ce que leurs dépendances soient cartographiées. L'examen valorise le principe « évaluer et cartographier les dépendances avant de déplacer quoi que ce soit ».
</details>

**Au-delà des modules** — Étudiez Migration Center (découverte, évaluation et TCO), Migrate to Virtual Machines, Database Migration Service (réplication continue dans Cloud SQL avec un temps d'indisponibilité minimal), ainsi que la sélection entre Storage Transfer Service et Transfer Appliance. Révisez également les prérequis réseau pour la migration — HA VPN et Cloud Interconnect —, qu'aucun module ne provisionne. L'objectif couvre également les tests de charges de travail et la planification des dépendances pendant la migration, ainsi que la détermination des implications en matière de licences logicielles (apporter sa propre licence [BYOL] ou paiement à l'utilisation [pay-as-you-go], nœuds à locataire unique [sole-tenant] pour les licences liées à des cœurs physiques) et de leur impact financier.

---

## 1.5 Envisager les améliorations futures de la solution {#15-envisioning-future-solution-improvements}

> ⏱ ~30 min de lecture · 💰 aucun coût supplémentaire · ⚙️ Nécessite : le déploiement par défaut

**Pourquoi l'examen s'y intéresse** — Les architectes conçoivent des solutions capables d'évoluer : ajout de nouvelles régions, intégration de nouveaux régimes de conformité, remplacement de composants sans refonte. L'examen vérifie si votre conception intègre des points de jonction — couches d'abstraction, couplage faible, définitions déclaratives — qui lui permettent d'évoluer.

**Comment RAD l'implémente** — Il ne s'agit pas d'une fonctionnalité déployable, mais le dépôt lui-même constitue un cas d'école. Deux modèles méritent d'être assimilés en tant d'arguments prêts pour l'examen. Premièrement, l'**architecture de modules en couches** (Platform → Foundation → Application) : remplacer Cloud Run par GKE représente un changement limité à une seule couche, car les deux moteurs socles consomment la même configuration partagée. Deuxièmement, le **modèle de découverte vs intégration** (discovery-vs-inline) : App_CloudRun et App_GKE recherchent par sonde les ressources gérées par Services_GCP (les sous-réseaux portant la description `managed-by=services-gcp`, les dépôts Artifact Registry étiquetés) et provisionnent des équivalents intégrés (inline) uniquement lorsque la couche plateforme est absente — le paramètre `require_services_gcp_module` (par défaut `true`) permettant d'imposer la présence de la plateforme. C'est la traduction en code fonctionnel du principe « concevoir pour des topologies de déploiement évolutives ».

**Essayez par vous-même**

1. Notez que la plateforme découvre les sous-réseaux partagés grâce au filtre de description `managed-by=services-gcp`.
2. Reproduisez la requête de découverte exécutée par le module :

```bash
gcloud compute networks subnets list \
  --filter="description~managed-by=services-gcp" \
  --format="table(name,network,region,description)"
```

3. Vous savez que cela a fonctionné lorsque les sous-réseaux créés par votre déploiement Services_GCP apparaissent — soit le signal qu'utiliserait un futur déploiement App_GKE pour s'y rattacher.

**Vérifiez vos acquis**
<details>
<summary>Q1 : Une équipe plateforme souhaite que les équipes applicatives déploient leurs services sur une infrastructure partagée lorsqu'elle existe, mais qu'elles effectuent un auto-provisionnement dans des bacs à sable (sandboxes) isolés lorsqu'elle est absente. Quel modèle architectural prend en charge ce comportement ?</summary>

A : La découverte avec repli intégré (discovery with inline fallback) — rechercher des ressources partagées étiquetées/taggées au moment du plan et provisionner des équivalents locaux uniquement en cas d'absence, exactement comme le fait App_CloudRun pour le VPC, SQL, NFS et Artifact Registry. Un indicateur de stratégie (`require_services_gcp_module`) transforme ce repli en une exigence obligatoire pour la production.
</details>

**Au-delà des modules** — Étudiez les mécanismes d'évolution que les modules ne montrent pas : le découplage événementiel avec Pub/Sub et Eventarc, la migration de monolithes selon le modèle de l'étrangleur (strangler-fig), le versionnement d'API derrière API Gateway/Apigee, ainsi que le suivi des notes de version de Google Cloud (« Nouveautés » / What's new) en tant qu'apport architectural continu. Le guide répertorie également une **approche de conception privilégiant le Cloud** (cloud-first design approach) — qui consiste à orienter par défaut les nouveaux développements vers des services gérés et natifs Cloud plutôt que de reproduire des schémas sur site — et l'examen de renouvellement ajoute l'**accompagnement et la promotion (enablement and advocacy)** (entraîner les équipes et les parties prenantes dans l'évolution de l'architecture).
