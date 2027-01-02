---
title: "Fonctionnalités de la plateforme"
description: "Fonctionnalités de la plateforme RAD sur Google Cloud : calcul, données, réseau, observabilité, résilience, multi-tenant, IA/LLM et portabilité."
---

<!-- translated-from: docs/design/platform_capabilities.md @ e9ec0848 sha256:1bfae0a1dc25 -->

# Fonctionnalités de la plateforme {#platform-capabilities}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/guides/Platform_Capabilities.png" alt="Platform Capabilities" style={{maxWidth: "100%", borderRadius: "8px"}} />

## Vue d'ensemble {#overview}

Ce document résume les **fonctionnalités techniques** que la plateforme RAD met à disposition pour exécuter des solutions industrielles sur Google Cloud : calcul élastique, données gérées, réseau sécurisé, observabilité complète, résilience, multi-tenant, charges de travail d'IA et portabilité.

Chaque fonctionnalité est fournie par des services Google Cloud gérés et configurée au moyen de simples variables de configuration — il n'y a aucune infrastructure à concevoir, rédiger ou maintenir. Pour consulter la valeur métier apportée par ces fonctionnalités, reportez-vous à la section [Excellence en ingénierie](engineering_excellence.md).

---

## 1. Calcul serverless et élastique {#1-serverless--elastic-compute}

- **Cloud Run (runtime par défaut).** Les applications web sans état (stateless) s'exécutent en mode serverless et passent à zéro lorsqu'elles sont inactives (`min_instance_count = 0`), avec une facturation à la requête et à la seconde. La concurrence, les plafonds d'instances et les ressources sont ajustables (`cpu_limit`, `memory_limit`, `max_instance_count`). Les services accèdent directement aux données privées via le VPC (faible latence, pas de frais de connecteur) et peuvent être protégés par un accès conscient de l'identité sans nécessiter d'équilibreur de charge.
- **GKE Autopilot (pour les charges de travail avec état et spécialisées).** Les charges de travail qui nécessitent des volumes persistants, des identités stables ou des contrôleurs personnalisés s'exécutent sur Autopilot, avec une facturation par pod pour les ressources effectivement demandées. Le dimensionnement automatique vertical des pods (Vertical Pod Autoscaling) peut ajuster les requêtes pour vous (`enable_vertical_pod_autoscaling`) ; les StatefulSets, CronJobs et jobs sont pris en charge.
- **Choix du runtime par déploiement.** La plupart des applications sont proposées à la fois dans une variante Cloud Run et une variante GKE à partir d'un cœur partagé (quelques-unes ne sont disponibles que sur un seul runtime). Le choix du runtime se fait donc généralement au moment du déploiement : les applications sans état utilisent Cloud Run par défaut, et les applications avec état utilisent Autopilot.
- **Jobs uniques (one-shot).** L'initialisation de bases de données, les migrations, les installations de plugins et d'extensions, le SQL personnalisé (`enable_custom_sql_scripts`) ainsi que la sauvegarde et la restauration s'exécutent sous forme de jobs facturés uniquement pendant leur exécution, déclenchés automatiquement à chaque déploiement.
- **Sourcing d'images flexible.** Déployez une image préconstruite, effectuez un build à partir du code source ou mettez en miroir une image amont dans le registre du projet (`container_image_source`, `enable_image_mirroring`) pour conserver le trafic à l'intérieur du projet et satisfaire la politique d'attestation d'images.

---

## 2. Données, bases de données et stockage {#2-data-databases--storage}

- **Bases de données relationnelles gérées.** Cloud SQL pour MySQL 8.0 et PostgreSQL, avec mise en réseau privée, paliers de machines configurables, haute disponibilité optionnelle et récupération à un instant précis (point-in-time recovery). AlloyDB (compatible PostgreSQL, optimisé pour l'analytique et la recherche vectorielle) est disponible, avec un pool de lecture optionnel pour l'évolutivité horizontale des lectures (`enable_alloydb_read_pool`). Les applications se connectent via un proxy sécurisé, un socket ou une IP privée (`enable_cloudsql_volume`), avec une authentification IAM optionnelle à la base de données.
- **Mise en cache.** Cache en mémoire géré (Memorystore Redis), en paliers standard ou haute disponibilité (`enable_redis`).
- **Stockage partagé et stockage d'objets.** Stockage de fichiers réseau géré pour un accès partagé à haut débit entre réplicas (`enable_nfs`) ; buckets de stockage d'objets avec politiques de cycle de vie et chiffrement géré par le client ; et montages de stockage d'objets pour les données volumineuses et à forte lecture intensive, telles que les médias et les poids de modèles.
- **Recherche et magasins vectoriels.** Elasticsearch pour la recherche en texte intégral et vectorielle, et `pgvector` sur Cloud SQL / AlloyDB pour la recherche par similarité (`postgres_extensions`).
- **Cycle de vie des données automatisé.** La création de bases de données par application et d'utilisateurs selon le principe du moindre privilège, l'installation de plugins et d'extensions, ainsi que l'initialisation ou la migration du schéma s'exécutent automatiquement lors du déploiement — aucune configuration manuelle de base de données n'est requise.
- **Rotation automatisée des identifiants.** Les mots de passe de bases de données peuvent être renouvelés selon un calendrier (`enable_auto_password_rotation`), la plateforme s'assurant que le nouveau secret s'est propagé avant le redémarrage des instances.

---

## 3. Réseau et connectivité {#3-networking--connectivity}

- **Réseau privé par défaut.** Un VPC personnalisé avec des sous-réseaux régionaux, un trafic sortant géré (Cloud NAT) et une connectivité de service privée maintient les bases de données et les caches hors de l'Internet public.
- **Entrées (ingress) et domaines modernes.** Domaines personnalisés avec certificats SSL gérés provisionnés automatiquement (`application_domains`) ; une adresse sans configuration est utilisée lorsqu'aucun domaine n'est déclaré. Le contenu pouvant être mis en cache peut être servi depuis la périphérie globale (`enable_cdn`).
- **Pare-feu d'applications web et protection contre les DDoS.** Un WAF global avec protection anti-DDoS gérée (`enable_cloud_armor`) applique les règles du Top 10 de l'OWASP ainsi qu'une limitation de débit adaptative, restreint les chemins d'administration aux réseaux connus (`admin_ip_ranges`) et achemine tout le trafic à travers le pare-feu.
- **Micro-segmentation.** Des politiques réseau restreignent le trafic de pod à pod au strict nécessaire (`enable_network_segmentation`), sur la base d'un refus par défaut (deny-by-default).
- **Service mesh.** Un mesh compatible Istio fournit un mTLS (mutual TLS) automatique entre les services, des politiques de trafic (nouvelles tentatives, délais d'attente, disjoncteurs) et une télémétrie de couche 7, le tout sans modifier le code de l'application. Il peut s'exécuter soit selon un modèle de proxy par charge de travail, soit selon un modèle à nœud partagé plus léger, ce qui permet de arbitrer entre une couverture complète des fonctionnalités de couche 7 et une réduction du coût en ressources par pod.
- **Topologie multi-cluster.** Deux à dix clusters dans un réseau partagé, avec un mesh multi-primaire et une découverte de services basée sur une flotte (fleet), soutiennent la haute disponibilité et l'évolutivité inter-régions.
- **Connectivité hybride.** Le peering avec un parc VMware existant et une topologie compatible VPN/Interconnect permettent une exploitation hybride pendant la migration.

---

## 4. Observabilité et opérations {#4-observability--operations}

- **Tableaux de bord par application** couvrant le taux de requêtes, la latence (p50/p95/p99), le taux d'erreur, le nombre d'instances et l'utilisation du processeur et de la mémoire. Ils sont créés dès que vous indiquez qui reçoit les alertes (`support_users`), ajoutez une règle d'alerte ou activez le contrôle de disponibilité.
- **Alertes** sur le taux d'erreur, les objectifs de latence, la saturation des ressources et les échecs de déploiement, avec des canaux de notification configurables.
- **Journalisation centralisée.** Chaque application, job et build transmet ses logs à Cloud Logging.
- **Journaux d'audit.** Journaux d'audit à l'échelle du projet pour les activités d'administration (Admin Activity), l'accès aux données (Data Access) et les événements système (System Event), avec une option d'exportation à long terme.
- **Résultats de sécurité.** Security Command Center regroupe les vulnérabilités, les erreurs de configuration et les menaces dans une vue unique.
- **Le traçage distribué et la télémétrie du mesh** sont produits automatiquement pour les services intégrés au mesh — aucune instrumentation manuelle n'est requise. Les traces utilisent l'en-tête standard W3C Trace Context (`traceparent`), ce qui permet de les relier entre les services et entre les différentes options de mesh sans instrumentation propriétaire.
- **Visibilité à l'échelle de la flotte.** Une vue unique à travers les clusters, avec une réconciliation continue de la configuration qui met en évidence les dérives.

---

## 5. Résilience, sauvegarde et reprise après sinistre {#5-resilience-backup--disaster-recovery}

- **Sauvegarde et restauration automatisées** de l'état des bases de données et des fichiers vers le stockage d'objets, avec des chemins d'importation pour intégrer des données provenant de l'extérieur du projet.
- **Durabilité des services gérés.** Récupération à un instant précis (PITR) et sauvegardes quotidiennes de Cloud SQL, instantanés de Filestore, versioning d'objets et secrets versionnés.
- **Sauvegarde des charges de travail** pour les applications Kubernetes.
- **Protection de la disponibilité.** Les budgets de perturbation des pods (pod disruption budgets) (`enable_pod_disruption_budget`, `pdb_min_available`) empêchent la suppression simultanée d'un trop grand nombre d'instances lors de la maintenance.
- **Retour arrière rapide.** Renvoyez le trafic vers une révision précédente (Cloud Run) ou restaurez la charge de travail (GKE) pour un rétablissement de l'application en moins d'une minute.
- **Restauration reproductible.** Chaque solution étant entièrement décrite par sa configuration, elle peut être reprovisionnée dans une autre région et restaurée à partir d'une sauvegarde.
- **HA multi-cluster** prenant en charge la reprise après sinistre en actif/actif et inter-régions.
- **Isolation des pannes entre emplacements.** Pour les clusters s'étendant sur plusieurs emplacements ou clouds, le trafic intra-cluster et le plan de contrôle Kubernetes local continuent de fonctionner même en cas de perte de connectivité avec le plan de contrôle central ; seules les fonctionnalités dépendant du centre (tests de santé inter-clusters, accès à l'API centrale, mises à jour du mesh géré) se dégradent jusqu'au rétablissement de la connexion.

---

## 6. Multi-tenant et activation SaaS {#6-multi-tenancy--saas-enablement}

- **Nommage des ressources conscient du tenant** : chaque ressource s'auto-identifie dans la console, la facturation et les journaux d'audit, ce qui permet l'imputation des coûts par tenant (chargeback) et élimine les conflits entre tenants.
- **Isolation par déploiement.** Chaque déploiement de tenant est indépendant, avec son propre cycle de vie et sa propre cadence de mise à niveau — aucun état partagé entre les tenants.
- **Périmètres de sécurité par tenant** (`enable_vpc_sc`, `vpc_sc_dry_run` ; lors du déploiement dans votre propre projet) : les bases de données, le stockage et les secrets de chaque tenant sont isolés et protégés par des identités, des secrets et des buckets propres à chaque tenant. Les plages de réseau sont dérivées automatiquement pour éviter les collisions.
- **Cycle de vie du tenant.** Provisionnez l'infrastructure avec ou sans l'application (`deploy_application`), supprimez proprement un tenant et déplacez ses données entre des déploiements, des projets ou des régions.
- **Un catalogue sous forme de marketplace.** La bibliothèque de solutions prêtes à l'emploi peut être proposée aux tenants sous forme de déploiements clés en main.

---

## 7. Charges de travail d'IA et de LLM {#7-ai--llm-workloads}

- **Solutions d'IA préconstruites.** L'inférence de modèles auto-hébergée (Ollama), la création de workflows LLM visuels (Flowise), la génération augmentée par récupération (RAGFlow) et l'automatisation par l'IA (N8N AI, Activepieces) se déploient avec la même expérience que n'importe quelle autre solution.
- **Magasins vectoriels.** Elasticsearch et `pgvector` sur Cloud SQL / AlloyDB fournissent une recherche par similarité pour les embeddings.
- **Runtime adapté à l'IA.** Le passage à zéro (scale-to-zero) convient au trafic d'inférence en pic ; Autopilot convient aux charges de travail continues ; les poids des modèles sont stockés une seule fois sur le stockage partagé et montés en lecture seule sur les réplicas pour éviter les téléchargements répétés ; les délais d'attente de déploiement et les politiques de cycle de vie du registre sont optimisés pour les images de plusieurs gigaoctets (`deployment_timeout`).
- **Posture héritée.** Les charges de travail d'IA bénéficient automatiquement des contrôles de sécurité et de coût de la plateforme : secrets gérés pour les clés API des fournisseurs, accès conscient de l'identité, périmètres de service (lors du déploiement dans votre propre projet), attestation d'images et modèle économique du passage à zéro.

---

## 8. Portabilité et préparation multicloud {#8-portability--multicloud-readiness}

- **Construit sur des standards ouverts.** Conteneurs standard, API Kubernetes standard (Deployment, StatefulSet, Gateway API, politique réseau) et protocoles SQL et Redis standard — sans constructions propriétaires spécifiques à un cloud.
- **Applications open source** et source d'images paramétrée (`container_image_source`, `container_image`) pour éviter l'enfermement propriétaire (vendor lock-in).
- **Kubernetes comme couche de portabilité.** Les variantes GKE utilisent des primitives portables qui s'exécutent sur n'importe quel cluster conforme ; le mesh multi-cluster et le modèle de flotte s'étendent à Kubernetes hybride et sur site.
- **Identité fédérée.** Fédère des fournisseurs d'identité externes (par ex. AWS, Azure AD, Okta) vers Google Cloud.
- **Clusters non-GCP rattachés.** Les clusters Kubernetes existants sur d'autres clouds (tels qu'Azure AKS et AWS EKS) peuvent être enregistrés en tant que membres de flotte de premier ordre et gérés depuis un plan de contrôle Google Cloud unique, l'accès au cluster étant géré par l'intermédiaire d'une passerelle de connexion gérée (connect gateway) plutôt que par l'exposition de l'endpoint public du cluster tiers.
- **Une approche honnête.** Aujourd'hui, la plateforme cible Google Cloud. Le terme « multicloud » désigne ici une *préparation architecturale* — charges de travail portables, standards ouverts, modèle d'automatisation neutre vis-à-vis des fournisseurs et capacité à gérer des clusters non-GCP rattachés —, et non un parcours clé en main pour déployer de nouvelles piles applicatives sur AWS ou Azure, ce qui nécessiterait un support de plateforme supplémentaire.

---

## 9. Livraison et promotion progressive {#9-delivery--progressive-promotion}

- **Build et livraison gérés à la demande** — aucun serveur de build à provisionner ou à maintenir.
- **Promotion multi-étape** (`enable_cloud_deploy`, `cloud_deploy_stages`) : fait progresser une version à travers des environnements tels que développement → staging → production, avec une promotion automatique optionnelle et des portes d'approbation humaine entre les étapes.
- **Validation cohérente** exécutée à chaque modification avant le moindre provisionnement.

---

## Aperçu des fonctionnalités {#capabilities-at-a-glance}

| Domaine | Ce que fournit la plateforme |
|---|---|
| Calcul | Cloud Run serverless (passage à zéro) et GKE Autopilot, choisis par déploiement |
| Données et stockage | SQL géré, AlloyDB, Redis, stockage de fichiers et d'objets, recherche vectorielle — configurés automatiquement |
| Réseau | VPC privé, domaines gérés + SSL, CDN, WAF/DDoS, micro-segmentation, service mesh, multi-cluster |
| Observabilité | Tableaux de bord, alertes, journaux centralisés et d'audit, résultats de sécurité, traçage, visibilité de la flotte |
| Résilience | Sauvegardes + PITR, sauvegarde de charges de travail, budgets de perturbation, retour arrière rapide, reprovisionnement n'importe où, HA multi-cluster |
| Multi-tenant | Nommage conscient du tenant, isolation par tenant, périmètres (dans votre propre projet), cycle de vie complet du tenant |
| IA | Solutions d'IA préconstruites, magasins vectoriels, runtime adapté à l'IA, posture de sécurité/coût héritée |
| Portabilité | Standards ouverts, Kubernetes portable, clusters non-GCP rattachés, identité fédérée, préparation multicloud architecturale |
| Livraison | Build géré, promotion multi-étape avec portes d'approbation |

---

## Votre propre projet vs un projet géré par RAD {#your-own-project-vs-a-rad-managed-project}

Tout ce qui précède est disponible lorsque vous déployez dans un projet Google Cloud que vous fournissez vous-même. Lorsque RAD crée le projet pour vous (un projet géré par RAD), celui-ci se trouve au sein de la propre organisation de RAD. Par conséquent, les options qui sortiraient de votre projet pour atteindre cette organisation sont retirées du formulaire : périmètres VPC Service Controls, Workload Identity Federation, Security Command Center et ses notifications, ainsi que les fonctionnalités de flotte (service mesh, Config Sync, Policy Controller, clusters multiples). AlloyDB n'est pas non plus disponible dans ce cas, et les projets gérés par RAD sont limités à un ensemble de régions à faible coût. Utilisez Cloud SQL pour PostgreSQL à la place d'AlloyDB.

---

## Vous le configurez {#you-configure-it}

Ces fonctionnalités sont fournies et ajustées entièrement par le biais de variables de configuration — il n'y a pas de code d'infrastructure à rédiger. Parmi les contrôles représentatifs, citons `min_instance_count` / `max_instance_count`, `cpu_limit` / `memory_limit`, `enable_redis`, `enable_nfs`, `enable_cloudsql_volume`, `enable_auto_password_rotation`, `enable_cdn`, `enable_cloud_armor`, `enable_network_segmentation`, `enable_vpc_sc` (lors du déploiement dans votre propre projet), `enable_pod_disruption_budget`, `enable_cloud_deploy` et `application_domains`.

---

## En résumé {#in-summary}

La plateforme regroupe toute la pile technique nécessaire à une solution de production — calcul élastique, données gérées et résilientes, réseau sécurisé, observabilité approfondie, isolation multi-tenant, runtimes prêts pour l'IA et socles portables — sous forme de services Google Cloud gérés que vous activez et dimensionnez par la configuration. La fonctionnalité est présente dès le premier déploiement ; vous choisissez la part que vous souhaitez utiliser.
