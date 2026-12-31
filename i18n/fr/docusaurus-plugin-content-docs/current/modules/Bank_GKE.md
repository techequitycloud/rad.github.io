---
title: "Bank of Anthos sur GKE"
description: "Référence de configuration pour déployer Bank of Anthos sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Bank_GKE.md @ ce7fdd13 sha256:16c4fd3fcf90 -->

# Bank of Anthos sur GKE {#bank-of-anthos-on-gke}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Bank_GKE.png" alt="Bank of Anthos sur GKE" style={{maxWidth: "100%", borderRadius: "8px"}} />

Bank of Anthos est l'application bancaire de référence open-source de Google Cloud — une démo de microservices polyglotte (services en Python et Java, deux bases de données PostgreSQL et un générateur de charge synthétique) qui simule une banque de détail avec des comptes, un grand livre de transactions et une interface web. Ce module est un déploiement **autonome** : il crée son propre VPC, son cluster GKE, son appartenance à une flotte (fleet), Cloud Service Mesh et sa surveillance, puis déploie les manifestes amont de Bank of Anthos sur le cluster. Il ne dépend d'aucun module socle partagé.

Le module est conçu pour **l'éducation et la démonstration** — explorer GKE Autopilot, un service mesh managé avec mTLS automatique, la gestion de flotte et Cloud Monitoring. Ce n'est pas un système bancaire de production.

Ce guide se concentre sur les services Google Cloud provisionnés par le module et sur la manière de les explorer et de les exploiter depuis la console et la ligne de commande.

---

## Ce que coûte Bank of Anthos sur RAD, et comment cela se compare {#what-bank-of-anthos-costs-on-rad-and-how-that-compares}

**Le module GKE Autopilot de Bank of Anthos sur RAD coûte environ 24 $ par mois dans un projet dont vous êtes propriétaire, sans frais de licence pour le logiciel lui-même.** Il n'y a aucuns frais de module RAD pour Bank of Anthos — vous payez uniquement pour les ressources Google Cloud qu'il utilise. Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si vous n'en avez besoin que occasionnellement — préparation d'une certification, démo, besoin saisonnier —, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que les 153 $ par mois nécessaires pour le faire tourner en continu se réduisent presque à néant. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois éléments :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une fois par déploiement | 0 crédit — gratuit dans un projet propriétaire comme dans un projet géré par RAD | 0 crédit — gratuit |
| Builds | Inclus dans le prix : aucuns frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés pour le temps de build à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ 24 $ par mois pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD affiche **51 crédits par jour**, soit environ 1 530 par mois (environ 153 $ au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console, et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant pour le projet géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google (free tier) couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet propriétaire. Il est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD n'est pas encore suffisant pour le mesurer, de sorte que la confirmation de déploiement ne l'affiche pas.

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 0,5 vCPU / 0,5 Gio | 18,04 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | 0 $ s'il s'agit de votre seul cluster Autopilot/zonal sur le compte de facturation, sinon environ 73 $ (partagé entre toutes les applications GKE du projet) |
| **Total** | **environ 24 $** |

### Comment cela se compare {#how-it-compares}

- **Bank of Anthos est une application de référence gratuite, pas un produit avec un concurrent commercial — la comparaison honnête consiste à faire tourner le même exemple vous-même.** Un cluster local Kubernetes-in-Docker ou Minikube est gratuit, mais vous devez alors configurer vous-même le service mesh, l'enregistrement dans la flotte et la surveillance, et vous devez tout supprimer et tout reconstruire vous-même à chaque fois.
- **Le faible coût de fonctionnement sur RAD achète ici le câblage managé, pas du calcul moins cher.** Cloud Service Mesh avec mTLS automatique, l'appartenance à une flotte et Cloud Monitoring sont déjà connectés, sur une véritable infrastructure Google Cloud, pour environ 24 $ par mois sans frais de module — utile pour un lab de certification ou une démo que vous souhaitez garder sous la main, plutôt que de reconstruire la procédure pas à pas à partir de zéro à chaque fois.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Bank of Anthos s'exécute dans **un projet géré par RAD**, vous disposez d'une option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer le projet entier et le restaurer dans un délai de 30 jours pour presque rien.** Cette approche convient bien mieux à un usage occasionnel — révision d'une certification, démo, besoin saisonnier — que de faire tourner Bank of Anthos en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le supprime pas immédiatement : il conserve le projet de manière récupérable pendant 30 jours et, comme la facture est déjà dissociée, rien n'est facturé pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas la base de données, une VM ou la ressource de calcul une par une — le projet entier s'arrête simplement et rien n'est facturé entre-temps.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis vous invite à exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — c'est une vérification, pas un rebuild, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet pour lequel RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil du palier (100 crédits pour le palier sandbox utilisé par la plupart des sessions d'étude et de démo conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes ne survivent pas.** Tout ce que Bank of Anthos écrit dans un bucket de sauvegarde à l'intérieur du projet est très probablement perdu dès que vous supprimez le projet, même si le projet lui-même est récupérable pendant 30 jours — la suppression douce (soft-delete) de Cloud Storage est explicitement désactivée sur ce bucket. Quiconque a personnalisé le déploiement et souhaite conserver ce travail doit copier une sauvegarde en dehors (sur Google Drive ou dans un bucket hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

C'est la solution de repli pour un projet dont vous êtes propriétaire, ou une fois la fenêtre de restauration de 30 jours dépassée : **supprimer le déploiement et le déployer à nouveau lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Il n'y a aucuns frais de module ici et les builds sont inclus, un redéploiement ne coûte donc rien. Supprimer entre les utilisations s'amortit presque toujours ; il y a très peu de frais à recouvrer.
- **Le cluster GKE lui-même est une infrastructure partagée.** Si une autre application utilise le même cluster Autopilot, la suppression de Bank of Anthos seule n'économise que son propre pod ; les frais de gestion du cluster ne baissent que lorsque plus rien d'autre dans le projet n'en a besoin.
- **Conservez vos données d'abord.** Tout ce que Bank of Anthos écrit dans un bucket de sauvegarde à l'intérieur du déploiement est supprimé avec lui — copiez la dernière sauvegarde en dehors (sur Google Drive ou dans un bucket que vous conservez) avant la suppression si vous souhaitez la garder.
- **RAD ne recrée pas un déploiement supprimé à votre place.** Vous saisissez à nouveau les paramètres lors du redéploiement.

### Sessions de lab et environnements managés (Managed Environments) {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient Bank of Anthos dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans la limite d'un quota fixé par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements managés (Managed Environments), pour les sociétés de conseil.** Un partenaire exécute Bank of Anthos pour un client à partir d'un portefeuille cloisonné (wallet) qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de mise en pause et de restauration. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Le module assemble un ensemble ciblé de services Google Cloud autour de la charge de travail Bank of Anthos :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot (ou Standard) | Cluster régional unique ; Autopilot est la valeur par défaut et provisionne/met à l'échelle les nœuds automatiquement |
| Réseau | VPC, sous-réseau, Cloud Router + Cloud NAT, règles de pare-feu | Un VPC dédié avec des plages secondaires natives VPC pour les pods et les services ; NAT pour le trafic sortant (egress) |
| Service mesh | Cloud Service Mesh (Istio géré par Google) | Activé via la flotte avec `MANAGEMENT_AUTOMATIC` ; injecte des sidecars Envoy et applique mTLS |
| Flotte (Fleet) | GKE Hub / Appartenance à la flotte (Fleet membership) | Le cluster est enregistré dans la flotte, ce qui est requis pour activer la fonction mesh |
| Ingress | Cloud Load Balancing (L4 externe) | Le frontend est exposé via le Service amont `frontend` de type LoadBalancer ; une IP statique globale est également réservée |
| Observabilité | Cloud Monitoring, Managed Service for Prometheus, Cloud Logging, Cloud Trace | Prometheus managé sur le cluster ; un service surveillé + un SLO d'utilisation du CPU par charge de travail |
| Application | Charges de travail Bank of Anthos `v0.6.12` | Neuf charges de travail — sept Deployments de microservices plus deux StatefulSets PostgreSQL — dans l'espace de noms `bank-of-anthos` |

**À savoir au préalable :**

- **Il s'agit d'un module autonome.** Il crée son propre VPC, son cluster GKE et l'infrastructure de support. Il n'y a pas de module de plateforme/socle séparé à déployer en premier — seulement un projet GCP avec la facturation activée.
- **Autopilot est la valeur par défaut.** `create_autopilot_cluster = true` fournit un cluster entièrement managé par Google. Définissez cette valeur sur `false` pour un cluster Standard, auquel cas le module provisionne un pool de nœuds Spot (`e2-standard-2`) avec 2 nœuds par zone dans chaque zone disponible de la région, ainsi qu'un compte de service de nœud dédié avec Workload Identity.
- **L'application est exposée en HTTP simple (L4).** Le Service Bank of Anthos `frontend` est de type `LoadBalancer`, il reçoit donc une IP externe classique desservant du HTTP. Le module réserve également une IP statique globale nommée `bank-of-anthos`, mais la démo ne provisionne pas de répartiteur de charge (load balancer) HTTPS, de certificat TLS géré ou de domaine personnalisé.
- **Le plan de contrôle du mesh est entièrement managé.** Avec `enable_cloud_service_mesh = true`, Google exécute le plan de contrôle Istio — aucun pod `istiod` ne s'exécute dans votre cluster. L'espace de noms `bank-of-anthos` porte le label `istio.io/rev=asm-managed`, ce qui déclenche l'injection automatique d'un sidecar Envoy pour que chaque pod exécute `2/2`.
- **L'apply attend que le mesh soit prêt.** Le provisionnement vérifie que l'appartenance à la flotte et le plan de contrôle du mesh atteignent `ACTIVE` avant de déployer l'application, ce qui fait que les premiers déploiements prennent un certain temps (environ 30 à 45 minutes).
- **Les entrées de Config Management sont présentes mais inactives.** `enable_config_management` et ses entrées associées existent pour assurer la compatibilité ascendante, mais ce module ne provisionne **actuellement** pas de ressources Anthos Config Management / Config Sync. Conservez la valeur par défaut.
- **Les manifestes de l'application sont récupérés depuis GitHub au moment de l'apply.** Le module télécharge l'archive de la version Bank of Anthos `v0.6.12` et applique ses manifestes Kubernetes avec `kubectl`. Un accès internet sortant depuis le runner de déploiement est requis.

---

## 2. Services Google Cloud et exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT` et `REGION` sont définis. Le nom du cluster est par défaut `gke-cluster` ; l'espace de noms de l'application est `bank-of-anthos`.

### A. GKE — le cluster et la charge de travail bancaire {#a-gke--the-cluster-and-the-banking-workload}

Le cluster exécute les neuf charges de travail Bank of Anthos — sept Deployments de microservices ainsi que les StatefulSets PostgreSQL `accounts-db` et `ledger-db` — dans l'espace de noms `bank-of-anthos`. Sur Autopilot, les nœuds sont provisionnés et mis à l'échelle automatiquement ; sur Standard, un pool de nœuds Spot de 2 nœuds est créé. Managed Prometheus, le pilote CSI GCS FUSE, la Gateway API, la gestion des coûts GKE et la posture de sécurité BASIC (avec analyse des vulnérabilités des charges de travail) sont tous activés sur le cluster.

- **Console :** Kubernetes Engine → Clusters (mode, version, modules complémentaires) ; Workloads (les neuf services) ; Security Posture (résultats des vulnérabilités et des erreurs de configuration).
- **CLI :**
  ```bash
  gcloud container clusters describe gke-cluster --region "$REGION" --project "$PROJECT" \
    --format="table(name,autopilot.enabled,currentMasterVersion,status)"
  kubectl get pods -n bank-of-anthos          # expect every pod 2/2 (app + Envoy sidecar)
  kubectl get statefulset,pvc -n bank-of-anthos
  kubectl get nodes -o wide
  ```

### B. Cloud Service Mesh {#b-cloud-service-mesh}

Cloud Service Mesh est activé en tant que fonctionnalité de flotte avec `MANAGEMENT_AUTOMATIC`. Google gère le plan de contrôle Istio ; des sidecars Envoy sont injectés dans chaque pod de l'espace de noms `bank-of-anthos`, chiffrant tout le trafic de pod à pod avec mTLS et émettant une télémétrie des signaux dorés (golden signals) sans aucune instrumentation applicative.

- **Console :** Kubernetes Engine → Service Mesh — graphique de topologie en direct, latence/trafic/erreurs par service, santé du plan de contrôle.
- **CLI :**
  ```bash
  gcloud container fleet mesh describe --project "$PROJECT"
  kubectl get namespace bank-of-anthos --show-labels        # istio.io/rev=asm-managed
  # Confirm each pod has an istio-proxy sidecar:
  kubectl get pods -n bank-of-anthos \
    -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{range .spec.containers[*]}{.name}{" "}{end}{"\n"}{end}'
  ```

### C. Flotte GKE (GKE Fleet) {#c-gke-fleet}

Le cluster est enregistré en tant que membre de la flotte immédiatement après sa création. L'appartenance à la flotte est le prérequis pour activer la fonctionnalité de mesh, et elle offre un emplacement unique pour afficher l'état de la fonctionnalité sur l'ensemble des clusters.

- **Console :** Kubernetes Engine → Fleets — état de l'appartenance et fonctionnalités activées.
- **CLI :**
  ```bash
  gcloud container fleet memberships list --project "$PROJECT"
  gcloud container fleet memberships describe gke-cluster --location global --project "$PROJECT"
  gcloud container fleet features list --project "$PROJECT"
  ```

### D. Réseau et répartition de charge (Networking & load balancing) {#d-networking--load-balancing}

Le module crée un VPC dédié (routage GLOBAL) avec un sous-réseau doté de plages secondaires natives VPC pour les pods et les services, une passerelle Cloud Router + Cloud NAT pour le trafic sortant, et un ensemble de règles de pare-feu (plages de vérification de santé du répartiteur de charge et de NFS, SSH tunnelisé via IAP, trafic de pod intra-VPC, HTTP/HTTPS). Une IP externe statique globale nommée `bank-of-anthos` est réservée. Le frontend de l'application est atteint via le Service amont `frontend` de type LoadBalancer.

- **Console :** VPC network → VPC networks / Firewall ; Network services → Cloud NAT et Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  gcloud compute networks subnets list --project "$PROJECT" \
    --format="table(name,region,ipCidrRange,secondaryIpRanges[].rangeName)"
  gcloud compute addresses list --global --project "$PROJECT"
  # External IP the application is actually served on:
  kubectl get svc frontend -n bank-of-anthos \
    -o jsonpath='{.status.loadBalancer.ingress[0].ip}'
  ```

### E. Cloud Monitoring, Prometheus, Logging et Trace {#e-cloud-monitoring-prometheus-logging--trace}

Managed Service for Prometheus s'exécute sur le cluster. Lorsque la surveillance est activée, le module enregistre chacun des neuf workloads en tant que service Cloud Monitoring et y associe un SLO d'utilisation des limites de CPU (CPU-limit-utilisation SLO). La sortie standard et d'erreur (stdout/stderr) des pods est envoyée vers Cloud Logging, et les sidecars du mesh exportent des traces distribuées vers Cloud Trace.

- **Console :** Monitoring → Dashboards (GKE) et Services → SLOs ; Logging → Logs Explorer ; Trace → Trace list.
- **CLI :**
  ```bash
  gcloud monitoring services list --project "$PROJECT"
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="bank-of-anthos"' \
    --project "$PROJECT" --limit 50
  ```

### F. Les charges de travail Bank of Anthos {#f-the-bank-of-anthos-workloads}

Neuf services répartis sur trois tiers : `frontend` (interface web Python) ; `userservice`, `contacts` et `accounts-db` (gestion des comptes plus PostgreSQL) ; `ledgerwriter`, `balancereader`, `transactionhistory` et `ledger-db` (transactions plus PostgreSQL) ; et `loadgenerator`, qui génère du trafic synthétique afin que la télémétrie et les SLO disposent de données. Les services communiquent via HTTP en utilisant le nom DNS Kubernetes ; un jeton JWT signé par RSA (stocké dans un Secret Kubernetes) authentifie les utilisateurs à travers les services.

- **CLI :**
  ```bash
  kubectl get all -n bank-of-anthos
  kubectl logs -n bank-of-anthos deploy/frontend --tail=50
  kubectl logs -n bank-of-anthos deploy/loadgenerator --tail=20
  ```

---

## 3. Comportement {#3-behaviour}

- **Provisionnement autonome.** Un apply réussi crée le VPC et le sous-réseau (avec les plages secondaires pour les pods/services), Cloud Router + NAT, les règles de pare-feu, le cluster GKE, l'appartenance à la flotte, la fonctionnalité Cloud Service Mesh, les services surveillés et les SLO, une IP statique globale réservée et les charges de travail Bank of Anthos.
- **Les composants de Bank of Anthos.** Avec `deploy_application = true`, le module déploie neuf microservices — `frontend`, `userservice`, `contacts`, `ledgerwriter`, `balancereader`, `transactionhistory`, `loadgenerator`, ainsi que les bases de données PostgreSQL `accounts-db` et `ledger-db` — dans l'espace de noms `bank-of-anthos`, accompagnés du Secret de signature/vérification JWT.
- **Ordonnancement centré sur le mesh.** L'apply active les API GKE Hub et mesh, octroie au compte de service GKE Hub les rôles dont il a besoin, enregistre l'appartenance à la flotte, active la fonctionnalité mesh, puis **attend** (via un polling) que l'appartenance et le plan de contrôle du mesh signalent `ACTIVE` avant de déployer l'application. C'est pourquoi les premiers déploiements prennent environ 30 à 45 minutes.
- **Déploiement de l'application.** Le module télécharge l'archive de la version Bank of Anthos `v0.6.12` depuis GitHub, crée l'espace de noms `bank-of-anthos` étiqueté avec la révision CSM correspondant au canal (`istio.io/rev=asm-managed` pour `REGULAR`, `-rapid`/`-stable` pour les autres canaux), applique le Secret JWT et les manifestes Kubernetes avec `kubectl`, et attend que tous les Deployments deviennent disponibles. Il crée également un compte de service Workload Identity local au projet (`bank-of-anthos@<project>.iam.gserviceaccount.com`), lui accorde `roles/cloudtrace.agent` et `roles/monitoring.metricWriter`, le lie au compte de service Kubernetes `bank-of-anthos`, et ré-annote ce dernier (KSA) — les manifestes amont v0.6.12 codent en dur un compte de service dans le propre projet CI de Google, ce qui provoque sinon un plantage des services Java au démarrage.
- **Injection par le mesh.** Comme l'espace de noms porte le label de révision `asm-managed`, un sidecar Envoy est injecté dans chaque pod lors de l'admission et exécute `2/2`. Tout le trafic au sein de l'espace de noms est chiffré par mTLS par défaut.
- **Mode d'exposition de l'application.** Le Service amont `frontend` est de type `LoadBalancer`, de sorte que Google Cloud lui attribue une adresse IP externe desservant du HTTP simple sur le port 80. L'adresse IP statique globale réservée et le module complémentaire Gateway API sont disponibles pour des schémas d'exposition avancés, mais ne sont pas câblés sur un répartiteur de charge HTTPS par ce module.
- **Surveillance et SLO.** Lorsque `enable_monitoring = true`, un service Cloud Monitoring et un SLO d'utilisation des limites de CPU (objectif de 95 %, période calendaire journalière, fenêtres de 5 minutes) sont créés par charge de travail, fournissant un cadre de SLO prêt à l'emploi à explorer.
- **Suivi manuel.** Le TLS/HTTPS, un domaine personnalisé, IAP devant le frontend, les politiques de gestion du trafic (VirtualService/DestinationRule) et toute configuration GitOps/Config Sync ne sont pas provisionnés par le module et doivent être configurés manuellement après le déploiement si vous le souhaitez.
- **Suppléments en mode Standard.** Avec `create_autopilot_cluster = false`, le module crée en outre un compte de service de nœud, un pool de nœuds Spot (`e2-standard-2`, 50 Go de pd-ssd) dimensionné à **2 nœuds par zone dans chaque zone disponible de la région** (8 nœuds dans une région à quatre zones telle que `us-central1`), ainsi que les attributions IAM et le pool Workload Identity qu'Autopilot fournirait autrement automatiquement.
- **Notes d'exécution.** L'archive de la version est retéléchargée à chaque apply, de sorte que les mises à jour récupèrent à nouveau les manifestes ; les bases de données de démonstration (`accounts-db`, `ledger-db`) conservent toutes les données de comptes et de transactions **uniquement à l'intérieur de leurs pods**. Les nouveaux comptes et paiements sont perdus chaque fois qu'un pod de base de données est recréé, ce qui inclut une mise à jour vers une autre version de Bank of Anthos ; les utilisateurs de démonstration sont alors recréés à neuf. Après une telle mise à jour, patientez environ deux minutes pour l'application : tant que les nouveaux pods ne sont pas prêts, la connexion peut échouer.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement.

### Groupe 1 — Projet et région (Project & Region) {#group-1--project--region}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(utilise le projet par défaut)_ | Projet GCP de destination où le cluster et l'application sont déployés. Le compte de service de provisionnement doit y détenir les rôles que le script de préparation de RAD accorde, ou Owner. |
| `region` | `us-central1` | Région pour le cluster, le VPC et toutes les ressources régionales. Assurez-vous que le quota est disponible. |
| `tenant_id` | `demo` | Identifiant de locataire (tenant) utilisé dans le nommage des ressources. Doit comporter entre 1 et 20 caractères, uniquement des lettres minuscules, des chiffres et des tirets — toute autre valeur échoue à la validation lors du plan. |

### Groupe 2 — Réseau (Network) {#group-2--network}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_network` | `true` | Crée un nouveau VPC et un nouveau sous-réseau. Définissez `false` pour utiliser un réseau existant identifié par `network_name`/`subnet_name`. |
| `network_name` | `vpc-network` | Nom du VPC (créé ou référencé). |
| `subnet_name` | `vpc-subnet` | Nom du sous-réseau (créé ou référencé). |
| `ip_cidr_ranges` | `["10.132.0.0/16", "192.168.1.0/24"]` | Blocs CIDR pour le sous-réseau. Utilisé uniquement lorsque `create_network = true` ; le premier correspond à la plage de nœuds principale. |

### Groupe 5 — Cluster {#group-5--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cluster` | `true` | Crée un nouveau cluster GKE. Définissez `false` pour déployer sur un cluster existant nommé par `gke_cluster`. |
| `create_autopilot_cluster` | `true` | `true` pour Autopilot (nœuds entièrement managés) ; `false` pour Standard (un pool de nœuds Spot de 2 nœuds est créé). |
| `gke_cluster` | `gke-cluster` | Nom du cluster (créé ou référencé). Également utilisé comme ID d'appartenance à la flotte. |
| `release_channel` | `REGULAR` | Cadence de mise à niveau : `RAPID`, `REGULAR`, `STABLE` ou `NONE`. |
| `pod_cidr_block` | `10.62.128.0/17` | Plage secondaire pour les IP des pods (native VPC). Ne doit pas chevaucher les plages de nœuds ou de services. |
| `service_cidr_block` | `10.64.128.0/20` | Plage secondaire pour les ClusterIP des services Kubernetes. Ne doit pas chevaucher les plages de nœuds ou de pods. |

> La plateforme expose également `pod_ip_range` (par défaut `pod-ip-range`) et `service_ip_range` (par défaut `service-ip-range`) — les noms d'alias pour les deux plages secondaires ci-dessus. Conservez leurs valeurs par défaut, sauf si vous vous raccordez à des plages nommées existantes sur un sous-réseau existant.

### Groupe 6 — Fonctionnalités (Features) {#group-6--features}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_monitoring` | `true` | Active Managed Prometheus et crée les services Cloud Monitoring et les SLO par charge de travail. |
| `enable_cloud_service_mesh` | `true` | Installe et configure Cloud Service Mesh (Istio managé) avec `MANAGEMENT_AUTOMATIC` — fournit mTLS et la télémétrie du mesh. Google sélectionne la version du mesh à partir de la version de `release_channel` du cluster ; il n'y a pas de paramètre de version. |
| `enable_config_management` | `false` | Réservé pour Anthos Config Management. Non câblé actuellement sur une ressource de ce module — conserver la valeur par défaut. |
| `config_sync_repo` | _(Dépôt d'exemples GCP ACM)_ | URL du dépôt Git Config Sync réservé (inactif — voir ci-dessus). |
| `config_sync_policy_dir` | _(racine multi-dépôt quickstart)_ | Répertoire de politiques Config Sync réservé au sein du dépôt (inactif — voir ci-dessus). |

### Groupe 7 — Application {#group-7--application}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Déploie les microservices Bank of Anthos `v0.6.12` sur le cluster. Définissez `false` pour provisionner uniquement le cluster et l'infrastructure. |

---

## 5. Sorties (Outputs) {#5-outputs}

| Sortie | Description |
|---|---|
| `deployment_id` | L'ID de déploiement utilisé pour rendre les noms de ressources uniques (la valeur que vous avez fournie, ou `null` lorsqu'il est généré automatiquement par la plateforme). |
| `project_id` | L'ID du projet de destination dans lequel le module a été déployé. |

> L'adresse externe de l'application n'est pas exposée en tant que sortie Terraform ; récupérez-la depuis le Service LoadBalancer `frontend` : `kubectl get svc frontend -n bank-of-anthos`.

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_cloud_service_mesh` | `true` | Élevé | Avec le mesh désactivé, aucun sidecar n'est injecté — les pods s'exécutent sur `1/1`, il n'y a pas de mTLS ni de télémétrie mesh, et l'attente de disponibilité du mesh qui contrôle le déploiement de l'app est ignorée. |
| `deployment_id` | défini une fois (ou laissé en auto) | Élevé | Le modifier après le premier déploiement renomme les ressources et force la recréation du VPC/cluster — ce qui équivaut pratiquement à un déploiement frais. |
| `pod_cidr_block` / `service_cidr_block` / `ip_cidr_ranges` | CIDR non chevauchants | Élevé | Des plages secondaires qui se chevauchent ou sont trop petites provoquent l'échec de la création du cluster ou l'épuisement des IP de pods/services à mesure que l'application monte en charge. |
| `region` | une région disposant de quota | Élevé | Un quota insuffisant en CPU/IP/SSD dans la région choisie provoque l'échec de la création du cluster ou du pool de nœuds au milieu d'un apply long. |
| `enable_config_management` | `false` | Moyen | Les entrées ne sont connectées à aucune ressource ; les activer suscite des attentes en matière de GitOps/Config Sync que le module ne fournit pas. |
| `create_autopilot_cluster` | `true` | Moyen | Le mode Standard utilise un pool Spot de 2 nœuds — moins cher mais préemptible ; les nœuds peuvent être récupérés, perturbant brièvement les charges de travail. Utilisez Autopilot pour un comportement plus stable. |
| Exposition de l'application (HTTP uniquement) | ajouter TLS/IAP manuellement | Moyen | Le frontend est servi en HTTP simple sur une IP publique. Pour tout usage allant au-delà d'une démo, protégez-le par HTTPS et/ou IAP après le déploiement. |
| `create_network = false` | correspondance avec le sous-réseau existant | Moyen | Le sous-réseau existant doit déjà posséder des plages secondaires dont les noms correspondent à `pod_ip_range`/`service_ip_range`, sinon la création du cluster échoue. |
| `release_channel` | `REGULAR` | Faible | `RAPID` subit des mises à niveau fréquentes (plus de changements) ; `NONE` laisse le cluster sur des mises à niveau manuelles et peut prendre du retard par rapport aux versions prises en charge. |
| `enable_monitoring` | `true` | Faible | Le désactiver supprime les services surveillés et les SLO par charge de travail, de sorte que la démonstration des SLO/observabilité n'a rien à afficher. |

---

Pour la procédure opérationnelle de bout en bout — déploiement, accès, opérations de jour 2 (day-2), observabilité, dépannage et suppression — consultez le **[guide de lab Bank of Anthos sur GKE](../labs/Bank_GKE.md)**.
