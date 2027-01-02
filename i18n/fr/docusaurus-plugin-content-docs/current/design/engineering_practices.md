---
title: "Pratiques d'ingénierie"
description: "Pratiques d'ingénierie appliquées dans les modules de la plateforme RAD : infrastructure as code, CI/CD, tests, gestion des versions et des releases."
---

<!-- translated-from: docs/design/engineering_practices.md @ e9ec0848 sha256:427212f9a917 -->

# Pratiques d'ingénierie {#engineering-practices}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/guides/Engineering_Practices.png" alt="Engineering Practices" style={{maxWidth: "100%", borderRadius: "8px"}} />

## Vue d'ensemble {#overview}

La plateforme fait bien plus que déployer des applications : elle intègre les disciplines
d'ingénierie sur lesquelles s'appuient les organisations technologiques de premier plan
pour exécuter des logiciels en production, en toute sécurité et à grande échelle.
Chaque solution que vous déployez s'appuie sur elles : le déploiement est automatisé, les
contrôles de sécurité sont intégrés, et la fiabilité comme les coûts peuvent être mesurés
et maîtrisés. Beaucoup de mesures sont actives dès le départ ; d'autres ont un coût ou
demandent une décision de votre part, et sont donc des options à activer. Vous n'avez ni à
écrire ni à maintenir le moindre mécanisme sous-jacent.

Ce document résume six disciplines que la plateforme applique en votre nom — l'ingénierie
plateforme (Platform Engineering), le GitOps et l'infrastructure as code, la CI/CD, le
DevSecOps, le Site Reliability Engineering (SRE) et le FinOps — ainsi que les variables
de configuration qui vous permettent de les adapter.

---

## 1. Ingénierie plateforme {#1-platform-engineering}

Une plateforme à la pointe de la simplicité (« paved road ») : les aspects complexes et
récurrents de l'exécution de charges de travail en production sont résolus une bonne fois
pour toutes et proposés en libre-service, ce qui permet aux équipes de livrer des
fonctionnalités au lieu d'assembler de l'infrastructure.

- **Un catalogue de solutions prêtes à l'emploi.** Chaque application prise en charge
  est disponible sous forme de déploiement clé en main — la plupart dans les deux
  environnements d'exécution (serverless et Kubernetes) —, si bien que le lancement
  d'une nouvelle charge de travail relève de la configuration plutôt que d'un projet
  d'ingénierie.
- **Des parcours types (golden paths).** Des modèles pré-durcis et fondés sur des choix
  technologiques clairs couvrent les architectures courantes — services web sans état,
  charges de travail avec état et services d'IA/inférence —, chacun étant configuré
  avec des valeurs par défaut prêtes pour la production.
- **Gouvernance centralisée, consommation décentralisée.** Les contrôles transverses
  (identité, chiffrement, politique en matière d'images) sont définis une seule fois
  au niveau de la plateforme et hérités automatiquement par chaque déploiement.
- **Cohérence par conception.** Chaque déploiement suit les mêmes règles de nommage,
  de structure et de modèle de configuration, de sorte que toute solution est lisible
  par n'importe quel opérateur et que les ressources s'identifient d'elles-mêmes
  dans la console, la facturation et les journaux d'audit.
- **Prêt pour le multi-région.** La même solution peut être déployée dans des régions
  supplémentaires pour assurer une redondance géographique ou réduire la latence,
  le tout piloté par un routage global.
- **Intégration guidée (onboarding).** Les nouvelles équipes démarrent à partir du
  catalogue et d'une implémentation de référence plutôt que d'une page blanche.

---

## 2. GitOps & Infrastructure as Code {#2-gitops--infrastructure-as-code}

L'infrastructure est décrite de manière déclarative et gérée comme du code
d'application : versionnée, examinée et reproductible.

- **Déclaratif et versionné.** Chaque déploiement est entièrement décrit par sa
  configuration ; l'état désiré réside dans le contrôle de version, et non dans la
  mémoire d'un opérateur.
- **État isolé par déploiement.** Chaque locataire (tenant) et application possède son
  propre état indépendant, éliminant ainsi les interférences entre déploiements et
  les conflits de verrouillage.
- **Correction des dérives (drift) lors du apply.** Chaque mise à jour élabore son plan
  par rapport à l'état déclaré, si bien que les modifications effectuées en dehors
  de la plateforme sont mises en évidence et réconciliées lors du déploiement suivant.
  RAD accélère le déploiement ; il ne surveille pas en continu un déploiement une fois
  qu'il est en cours d'exécution.
- **Reproductibilité.** Chaque déploiement est épinglé à une version source exacte, de
  sorte que tout état antérieur peut être reconstitué et réapprovisionné dans un autre
  projet ou une autre région.
- **Modifications examinées, avec une approbation adaptée au rayon d'impact.** Les
  modifications à fort impact — celles qui touchent aux socles partagés — nécessitent
  un examen supplémentaire avant d'être appliquées.

---

## 3. Intégration & Livraison Continues (CI/CD) {#3-continuous-integration--delivery-cicd}

D'une simple modification à un déploiement en cours d'exécution, de manière
automatisée et sûre.

- **Build et livraison gérés.** Les images de conteneurs sont construites, testées et
  déployées via des pipelines gérés — aucun serveur de build à provisionner ou à
  maintenir.
- **Approvisionnement flexible des images.** Déployez une image préconstruite,
  construisez à partir du code source ou mettez en miroir une image amont dans votre
  registre privé (`container_image_source`, `enable_image_mirroring`).
- **Livraison progressive.** Les releases peuvent transiter d'un environnement à
  l'autre (développement → staging → production) avec une promotion automatique en
  option et des jalons d'approbation humaine entre les étapes (`enable_cloud_deploy`, `cloud_deploy_stages`).
- **Validation avant provisionnement.** Les erreurs de configuration sont rejetées
  en amont, avant qu'aucune ressource ne soit créée, de sorte qu'aucun changement
  erroné ne parvient jamais à votre environnement.
- **Verrous de sécurité sur les actions destructrices.** Les suppressions et autres
  opérations à fort impact exigent une confirmation humaine explicite. Deux types
  de suppression sont programmés : un environnement de lab est supprimé lorsque
  sa session de formation se termine, et un projet géré par RAD dont la facturation a
  été désactivée par manque de crédits achetés est supprimé une fois sa période d'avertissement
  écoulée.
- **Étapes post-déploiement automatisées.** L'initialisation des bases de données, les
  migrations et les installations de plugins ou d'extensions s'exécutent automatiquement
  à chaque déploiement.
- **Visibilité sur les échecs.** Les pannes de pipeline sont signalées immédiatement
  via des canaux de notification configurables.

---

## 4. DevSecOps {#4-devsecops}

La sécurité est intégrée à chaque déploiement dès le premier apply, et non ajoutée
après coup.

- **La sécurité par la configuration.** Chaque règle de protection est un paramètre
  examiné et versionné, appliqué de manière cohérente à l'ensemble des déploiements.
- **Identité à moindre privilège.** Les applications s'exécutent sous des comptes
  de service créés pour cet usage et, sur Cloud Run, vous pouvez en donner un propre à une
  application. Des fournisseurs
  d'identité externes peuvent être fédérés sans recourir à des clés à longue durée
  de vie (dans un projet que vous apportez vous-même).
- **Accès Zero-Trust.** L'accès contextuel (Identity-Aware Access) peut protéger
  n'importe quelle application au moyen d'un simple commutateur (`enable_iap`), remplaçant
  les VPN par des vérifications d'identité à chaque requête.
- **Secrets gérés.** Les identifiants sont stockés dans un gestionnaire de secrets
  sécurisé, injectés à l'exécution, jamais codés en dur, et peuvent pivoter
  automatiquement selon un calendrier défini (`enable_auto_password_rotation`).
- **Périmètres de sécurité.** Des périmètres par locataire (`enable_vpc_sc`, `vpc_sc_dry_run`)
  isolent les données et les services, avec un déploiement initial sécurisé en
  mode simulation (dry-run). Offerts dans un projet que vous apportez vous-même,
  et non dans un projet géré par RAD.
- **Intégrité de la chaîne d'approvisionnement.** L'admission d'images signées (`enable_binary_authorization`),
  une fois activée, ne laisse s'exécuter que des images signées, et l'analyse des
  vulnérabilités (`enable_vulnerability_scanning`) est une option du registre partagé. Les
  fournisseurs Terraform qui réalisent un déploiement sont livrés avec des sommes de
  contrôle signées, vérifiées au téléchargement.
- **Chiffrement généralisé.** Des clés de chiffrement gérées par le client protègent
  les données au repos, et le protocole TLS termine chaque chemin d'entrée avec des
  certificats gérés et renouvelés automatiquement.
- **Protection réseau.** Un pare-feu d'applications web (WAF) géré avec protection
  contre les DDoS (`enable_cloud_armor`), une micro-segmentation par défaut avec refus
  explicite (`enable_network_segmentation`) et des restrictions sur les chemins d'administration
  (`admin_ip_ranges`) protègent chaque charge de travail.
- **Policy-as-code à l'échelle du parc.** Les règles de protection à l'échelle de
  l'organisation sont appliquées à partir d'une source de règles unique déployée sur
  chaque cluster, les violations étant signalées de manière centralisée — de sorte
  que les mêmes règles d'admission et de configuration s'appliquent partout, et non
  par déploiement (fonctionnalité de parc, disponible dans un projet que vous
  apportez vous-même).
- **Audit continu.** Un audit de sécurité intégré détecte les erreurs de
  configuration avant qu'elles ne se transforment en incident, et les résultats
  sont agrégés dans une vue unique.

---

## 5. Site Reliability Engineering (SRE) {#5-site-reliability-engineering-sre}

La fiabilité est définie, mesurée et conçue par ingénierie, et non laissée au hasard.

- **Objectifs de niveau de service (SLO).** Les cibles de fiabilité sont explicites,
  avec des points de départ recommandés en fonction de la criticité :

| Palier | Disponibilité | Latence (p99) | Budget d'erreur (30 j) |
|---|---|---|---|
| Production (critique) | 99,9 % | < 2 s | 43 min |
| Production (standard) | 99,5 % | < 5 s | 3,6 h |
| Hors production | 99,0 % | < 10 s | 7,2 h |

- **Politique de budget d'erreur.** Lorsqu'un budget est largement consommé, la
  livraison de fonctionnalités non critiques est suspendue au profit de travaux de
  fiabilité — ce qui rend le compromis entre fiabilité et vélocité explicite et fondé
  sur les données.
- **Des alertes adaptées à l'objectif.** Vous pouvez ajouter des alertes à chaque
  déploiement (`alert_policies`, `uptime_check_config`). Une fois vos propres objectifs
  fixés, les alertes sur le taux d'épuisement (burn-rate) de Cloud Monitoring sont une bonne
  étape suivante : une sur une courte fenêtre pour les incidents aigus, et une sur une
  fenêtre plus longue pour l'érosion graduelle. Les modules ne les créent pas à votre place.
- **Fiabilité codifiée.** Des budgets de perturbation (`enable_pod_disruption_budget`, `pdb_min_available`),
  des sondes de santé et des délais de déploiement déterministes (`deployment_timeout`)
  sont appliqués par défaut, de sorte que les décisions de fiabilité résident
  dans la configuration plutôt que dans la mémoire des opérateurs.
- **Réduction du travail opérationnel répétitif (toil).** Les corvées opérationnelles
  récurrentes — élagage des révisions, nettoyage des ressources obsolètes, attentes de
  disponibilité des dépendances — sont automatisées.
- **Livraison mesurée (DORA).** La plateforme améliore directement les quatre
  métriques de livraison standard de l'industrie :

| Météo / Métrique | Comment la plateforme aide |
|---|---|
| Fréquence de déploiement | Des déploiements guidés et reproductibles font des releases fréquentes une routine |
| Temps de cycle des modifications (Lead Time) | Des déploiements légers et standardisés permettent de boucler les changements en quelques minutes |
| Taux d'échec des changements | Des socles standardisés et une validation en amont réduisent les pannes |
| Temps moyen de restauration (MTTR) | Une restauration scriptée raccourcit le temps de récupération |

- **Réponse aux incidents.** Un runbook répertoriant les modèles de problèmes connus
  accélère le diagnostic.

---

## 6. FinOps {#6-finops}

Le coût est une préoccupation d'ingénierie de premier ordre — contrôlé par défaut et
visible par locataire.

- **Modèle économique avec mise à l'échelle à zéro (scale-to-zero).** Les charges de
  travail serverless ne coûtent rien lorsqu'elles sont inactives et sont facturées
  à la requête et à la seconde (`min_instance_count`) ; les charges de travail Kubernetes
  sont facturées pour les ressources réellement demandées et ajustées en continu
  (right-sizing).
- **Calcul Spot pour les travaux interruptibles.** Certains déploiements de référence
  GKE (tels que les démonstrations bancaires) s'exécutent sur de la capacité Spot,
  réduisant les coûts des nœuds d'environ 60 à 90 % en échange de la possibilité
  d'une préemption à court préavis — un compromis délibéré entre coût et durabilité.
- **Politiques de cycle de vie automatisées.** Les anciennes révisions, les images
  non étiquetées et les objets vieillissants sont supprimés automatiquement
  (`max_revisions_to_retain`, ainsi que les contrôles de rétention des images et de cycle de vie
  des buckets), évitant toute dérive des coûts de stockage.
- **Allocation des coûts par locataire.** Le nommage auto-identifiant des ressources
  alimente la facturation, permettant une refacturation par locataire (chargeback)
  et des plafonds de dépenses par client pour les scénarios SaaS.
- **Services configurables par palier.** Chaque service sous-jacent coûteux — bases
  de données, cache, stockage de fichiers, calcul — est dimensionné par le biais de la
  configuration, de sorte que vous payez pour le palier dont vous avez besoin.
- **Profils de coût/performance explicites.** Des profils documentés Low-Cost,
  Low-Latency et Balanced font du compromis un choix délibéré.
- **Délestage en périphérie (edge offload).** La mise en cache en périphérie mondiale
  (`enable_cdn`) déporte le trafic intensif en lecture hors des ressources de calcul,
  réduisant ainsi le calcul et le trafic sortant (egress).
- **Contrôle proactif des dépenses.** Des alertes de budget ainsi que des conseils
  sur les remises pour engagement d'utilisation (CUD) et utilisation soutenue
  permettent d'intercepter les surcoûts en amont et de capturer des économies sur
  les composants permanents.
- **Sensibilité aux transferts sortants transfrontaliers.** Lorsque des charges de
  travail s'étendent sur plusieurs clouds ou régions, le trafic transfrontalier emprunte
  des chemins publics et génère des frais de sortie des données (egress) des deux
  côtés ; une interconnexion privée ou un VPN garantit une latence prévisible et des
  coûts de sortie réduits pour les topologies multi-sites de production.

---

## Pratiques en un coup d'œil {#practices-at-a-glance}

| Discipline | Ce que la plateforme fait pour vous |
|---|---|
| Ingénierie plateforme | Catalogue en libre-service, parcours types, gouvernance centralisée, cohérence par conception |
| GitOps & IaC | Déploiements déclaratifs, versionnés et reproductibles avec correction des dérives lors des mises à jour |
| CI/CD | Build géré et livraison progressive, jalons de validation, approbation pour les actions destructrices |
| DevSecOps | Identité à moindre privilège, secrets gérés, périmètres (dans votre propre projet), intégrité de la chaîne d'approvisionnement, policy-as-code, chiffrement, WAF |
| SRE | SLOs et budgets d'erreur avec alertes sur le taux d'épuisement, résilience codifiée, réduction du toil, gains DORA |
| FinOps | Mise à échelle à zéro, calcul Spot, automatisation du cycle de vie, allocation des coûts par locataire, choix des paliers, délestage en périphérie, alertes de dépenses |

---

## En résumé {#in-summary}

Ces six disciplines font partie de la conception même de la plateforme ; ce n'est pas une
boîte à outils que vous devez assembler. Chaque solution que vous déployez est livrée via des
pipelines automatisés, avec des contrôles de sécurité, de fiabilité et de coût prêts à
l'emploi : beaucoup sont actifs dès le départ, les autres à un réglage près. La page
[Sécurité & confiance](security_and_trust.md) indique lesquels.
Vous héritez des pratiques d'ingénierie d'une équipe plateforme mature et les adaptez
par la configuration, plutôt que de les concevoir et de les maintenir vous-même.
